import { AppError } from '../common/app-error.js';
import { decimalToCents, fromCents } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import * as operator from '../cards/mock-operator.js';
import { fareCents, farePeriod, maxFareCents, MIN_BALANCE_TO_TRAVEL_CENTS, type FareBandCents, FARE_BANDS_2026 } from '../fares/fares.js';
import { EVENTS, postTransaction } from '../ledger/ledger.js';
import { rideDistanceKm, type RouteStops } from '../network/distance.js';
import { loadPlannerRoutes } from '../planner/network-data.js';
import { planOne } from '../planner/planner.js';

/** Trips with no tap-out are closed after this long (our own rule, REQUIREMENTS.md). */
export const MISSING_TAP_OUT_AFTER_MS = 3 * 60 * 60 * 1000;

// Tap in and tap out (docs/REQUIREMENTS.md, "Taps"). Each function expects to
// run inside one database transaction, so a trip, its fare, the operator's
// balance and the ledger change together or not at all.

export interface TapInput {
  cardId: string;
  stationId: string;
  at: Date;
  deviceRef: string;
}

export async function tapIn(db: Db, input: TapInput) {
  const card = await db.transportCard.findUniqueOrThrow({ where: { id: input.cardId }, include: { account: true } });
  if (card.status !== 'ACTIVE') throw new AppError('CARD_BLOCKED', 'This card is blocked');

  const open = await db.trip.findFirst({ where: { cardId: card.id, status: 'IN_PROGRESS' } });
  if (open) throw new AppError('TRIP_ALREADY_OPEN', 'This card is already on a trip');

  const { cents } = await operator.getBalance(db, card.account.providerRef);
  if (cents < MIN_BALANCE_TO_TRAVEL_CENTS) {
    throw new AppError('BALANCE_TOO_LOW', `At least ${fromCents(MIN_BALANCE_TO_TRAVEL_CENTS)} is needed to tap in`);
  }

  return db.trip.create({
    data: {
      accountId: card.accountId,
      cardId: card.id,
      originId: input.stationId,
      startedAt: input.at,
      farePeriod: farePeriod(input.at),
      events: { create: { type: 'TAP_IN', stationId: input.stationId, deviceRef: input.deviceRef, occurredAt: input.at } },
    },
  });
}

export async function loadRouteStops(db: Db): Promise<RouteStops[]> {
  const routes = await db.route.findMany({
    where: { active: true },
    include: { stations: { include: { station: true }, orderBy: { sequence: 'asc' } } },
  });
  return routes.map((r) => ({
    code: r.code,
    stations: r.stations.map((rs) => ({ code: rs.station.code, distanceKm: Number(rs.distanceFromStartKm) })),
  }));
}

export async function tapOut(db: Db, input: TapInput, bands: readonly FareBandCents[] = FARE_BANDS_2026) {
  const trip = await db.trip.findFirst({
    where: { cardId: input.cardId, status: 'IN_PROGRESS' },
    include: { origin: true, account: true },
  });
  if (!trip) throw new AppError('NO_OPEN_TRIP', 'This card has no open trip');
  if (trip.originId === input.stationId) throw new AppError('SAME_STATION', 'Tap out at a different station');

  const destination = await db.station.findUniqueOrThrow({ where: { id: input.stationId } });
  // Changing buses without tapping out stays one trip and one fare, over the shortest distance.
  const direct = rideDistanceKm(await loadRouteStops(db), trip.origin.code, destination.code);
  const km = direct?.km ?? planOne(await loadPlannerRoutes(db), trip.originId, destination.id, 'PEAK', 'DISTANCE')?.distanceKm;
  if (km === undefined) throw new AppError('NO_ROUTE_FOUND', 'No route joins these stations');
  const ride = { km };

  const fare = fareCents(ride.km, trip.startedAt, bands);
  const reference = `trip:${trip.id}:fare`;

  await operator.applyMovement(db, trip.account.providerRef, -fare, reference);
  await postTransaction(db, {
    type: 'FARE',
    reference,
    accountId: trip.accountId,
    tripId: trip.id,
    occurredAt: input.at,
    lines: EVENTS.fareCharged(fare),
  });

  const balance = await operator.getBalance(db, trip.account.providerRef);
  await db.transportAccount.update({
    where: { id: trip.accountId },
    data: { lastKnownBalance: balance.amount, balanceAsOf: input.at },
  });

  return db.trip.update({
    where: { id: trip.id },
    data: {
      status: 'COMPLETED',
      destinationId: destination.id,
      distanceKm: ride.km.toFixed(2),
      fare: fromCents(fare),
      endedAt: input.at,
      events: { create: { type: 'TAP_OUT', stationId: destination.id, deviceRef: input.deviceRef, occurredAt: input.at } },
    },
  });
}

/** Opening demo balance: recorded in the operator and the ledger together. */
export async function openingBalance(db: Db, accountId: string, cents: number, occurredAt?: Date) {
  const account = await db.transportAccount.findUniqueOrThrow({ where: { id: accountId } });
  const reference = `opening:${account.providerRef}`;
  await operator.applyMovement(db, account.providerRef, cents, reference);
  await postTransaction(db, { type: 'ADJUSTMENT', reference, accountId, occurredAt, lines: EVENTS.openingBalance(cents) });
  const balance = await operator.getBalance(db, account.providerRef);
  await db.transportAccount.update({
    where: { id: accountId },
    data: { lastKnownBalance: balance.amount, balanceAsOf: balance.asOf },
  });
  return decimalToCents(balance.amount);
}

/**
 * No tap-out within 3 hours: close the trip and charge the highest fare for its period.
 * Our own rule, chosen to make the case visible in the app.
 */
export async function closeMissingTapOut(db: Db, tripId: string, bands: readonly FareBandCents[] = FARE_BANDS_2026) {
  const trip = await db.trip.findUnique({ where: { id: tripId }, include: { account: true } });
  if (!trip || trip.status !== 'IN_PROGRESS') return null;
  const period = trip.farePeriod ?? farePeriod(trip.startedAt);
  const fare = maxFareCents(period, bands);
  const reference = `trip:${trip.id}:fare`;
  const closedAt = new Date(trip.startedAt.getTime() + MISSING_TAP_OUT_AFTER_MS);

  await operator.applyMovement(db, trip.account.providerRef, -fare, reference);
  await postTransaction(db, { type: 'FARE', reference, accountId: trip.accountId, tripId: trip.id, occurredAt: closedAt, lines: EVENTS.fareCharged(fare) });
  const balance = await operator.getBalance(db, trip.account.providerRef);
  await db.transportAccount.update({ where: { id: trip.accountId }, data: { lastKnownBalance: balance.amount, balanceAsOf: closedAt } });
  return db.trip.update({
    where: { id: trip.id },
    data: { status: 'MISSING_TAP_OUT', farePeriod: period, fare: fromCents(fare), endedAt: closedAt },
  });
}
