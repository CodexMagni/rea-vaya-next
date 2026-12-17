import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { AppError } from '../common/app-error.js';
import { decimalToCents, money } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import { PrismaService } from '../common/prisma.service.js';
import { notify, page, pageArgs } from '../common/records.js';
import { bandFor, bandLabel, MIN_BALANCE_TO_TRAVEL_CENTS } from '../fares/fares.js';
import type { Prisma } from '../generated/prisma/client.js';
import { loadFareBands, loadPlannerRoutes } from '../planner/network-data.js';
import { planOne } from '../planner/planner.js';
import { closeMissingTapOut, MISSING_TAP_OUT_AFTER_MS } from './trips.js';

const tripInclude = {
  origin: true,
  destination: true,
  card: { select: { id: true, last4: true, nickname: true } },
} satisfies Prisma.TripInclude;
type TripRow = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

export function tripView(t: TripRow) {
  return {
    id: t.id,
    status: t.status,
    from: { id: t.origin.id, name: t.origin.name },
    to: t.destination ? { id: t.destination.id, name: t.destination.name } : null,
    startedAt: t.startedAt.toISOString(),
    endedAt: t.endedAt?.toISOString() ?? null,
    farePeriod: t.farePeriod,
    distanceKm: t.distanceKm === null ? null : Number(t.distanceKm),
    fare: t.fare === null ? null : money(decimalToCents(t.fare)),
    card: t.card,
    simulated: t.simulated,
  };
}

export interface TripFilters {
  from?: Date;
  to?: Date;
  cardId?: string;
  period?: 'PEAK' | 'OFF_PEAK';
  sort?: 'newest' | 'oldest';
}

/**
 * After a fare: tell the commuter, and warn once when the balance drops below R30.
 * Runs inside the same transaction as the fare.
 */
export async function afterFare(db: Db, userId: string, trip: { id: string; fare: Prisma.Decimal | null; status: string }, balanceCents: number, originName: string, destinationName: string | null) {
  const fareCents = trip.fare ? decimalToCents(trip.fare) : 0;
  const fareText = (fareCents / 100).toFixed(2);
  if (trip.status === 'MISSING_TAP_OUT') {
    await notify(db, userId, 'TRIP_MISSING_TAP_OUT', 'No tap-out recorded', `Your trip from ${originName} was closed after 3 hours and charged R${fareText}, the highest fare.`, { tripId: trip.id });
  } else {
    await notify(db, userId, 'TRIP_COMPLETED', 'Trip completed', `${originName} to ${destinationName}, R${fareText}.`, { tripId: trip.id });
  }
  const before = balanceCents + fareCents;
  if (balanceCents < MIN_BALANCE_TO_TRAVEL_CENTS && before >= MIN_BALANCE_TO_TRAVEL_CENTS) {
    await notify(db, userId, 'LOW_BALANCE', 'Reload to travel', `Your balance is R${(balanceCents / 100).toFixed(2)}. You need at least R30.00 to tap in.`, { tripId: trip.id });
  }
}

@Injectable()
export class TripsService {
  private readonly logger = new Logger('Trips');

  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, f: TripFilters, limit: number, cursor?: string) {
    const where: Prisma.TripWhereInput = {
      account: { userId },
      ...(f.cardId ? { cardId: f.cardId } : {}),
      ...(f.period ? { farePeriod: f.period } : {}),
      ...(f.from || f.to ? { startedAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    };
    const dir = f.sort === 'oldest' ? 'asc' : 'desc';
    const rows = await this.prisma.trip.findMany({ where, include: tripInclude, orderBy: [{ startedAt: dir }, { id: dir }], ...pageArgs(limit, cursor) });
    const p = page(rows, limit);
    return { items: p.items.map(tripView), nextCursor: p.nextCursor, simulated: true };
  }

  async last(userId: string) {
    const trip = await this.prisma.trip.findFirst({ where: { account: { userId } }, include: tripInclude, orderBy: { startedAt: 'desc' } });
    if (!trip) throw new AppError('NOT_FOUND', 'No trips yet');
    return tripView(trip);
  }

  /** The receipt, with the fields in docs/REQUIREMENTS.md, "Receipt fields". */
  async receipt(userId: string, id: string) {
    const trip = await this.prisma.trip.findFirst({
      where: { id, account: { userId } },
      include: { ...tripInclude, account: true, events: { orderBy: { occurredAt: 'asc' } }, transactions: true },
    });
    if (!trip) throw new AppError('NOT_FOUND', 'Trip not found');

    const fareTx = trip.transactions.find((t) => t.type === 'FARE');
    const tapIn = trip.events.find((e) => e.type === 'TAP_IN');
    const tapOut = trip.events.find((e) => e.type === 'TAP_OUT');
    const bands = await loadFareBands(this.prisma, trip.startedAt);
    const km = trip.distanceKm === null ? null : Number(trip.distanceKm);
    const band =
      trip.status === 'MISSING_TAP_OUT' ? 'Highest fare (no tap-out)' : km === null ? null : bandLabel(bandFor(km, bands));
    const journey = trip.destinationId ? planOne(await loadPlannerRoutes(this.prisma), trip.originId, trip.destinationId, 'PEAK', 'DISTANCE') : null;

    return {
      ...tripView(trip),
      reference: `RV-${trip.id.slice(0, 8).toUpperCase()}`,
      action: trip.status === 'IN_PROGRESS' ? 'Tap in' : 'Trip (tap in and tap out)',
      transactionTime: fareTx?.occurredAt.toISOString() ?? null,
      merchant: 'Rea Vaya Next (demo operator)',
      tapInDevice: tapIn?.deviceRef ?? null,
      tapOutDevice: tapOut?.deviceRef ?? null,
      fareBand: band,
      currency: 'ZAR',
      cardType: 'Demo transport card',
      accountLast4: trip.account.providerRef.slice(-4),
      legs: journey?.legs.map((l) => ({ route: l.route, from: l.from.name, to: l.to.name, stops: l.stops })) ?? [],
      path: journey?.path ?? [],
    };
  }

  /** Spending by week or month, newest first. */
  async summary(userId: string, by: 'week' | 'month') {
    const since = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000);
    const trips = await this.prisma.trip.findMany({
      where: { account: { userId }, startedAt: { gte: since }, fare: { not: null } },
      select: { startedAt: true, fare: true, farePeriod: true },
    });
    const groups = new Map<string, { trips: number; cents: number; peakTrips: number }>();
    for (const t of trips) {
      const local = new Date(t.startedAt.getTime() + 2 * 60 * 60 * 1000);
      let key: string;
      if (by === 'month') key = local.toISOString().slice(0, 7);
      else {
        const monday = new Date(local);
        monday.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
        key = monday.toISOString().slice(0, 10);
      }
      const g = groups.get(key) ?? { trips: 0, cents: 0, peakTrips: 0 };
      g.trips += 1;
      g.cents += decimalToCents(t.fare!);
      if (t.farePeriod === 'PEAK') g.peakTrips += 1;
      groups.set(key, g);
    }
    return {
      by,
      items: [...groups.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([period, g]) => ({ period, trips: g.trips, peakTrips: g.peakTrips, spent: money(g.cents) })),
      simulated: true,
    };
  }

  /** Closes trips with no tap-out after 3 hours. */
  @Interval(60_000)
  async closeStaleTrips() {
    if (process.env.NODE_ENV === 'test') return;
    await this.closeStaleTripsNow().catch((e) => this.logger.error(`Closing stale trips failed: ${(e as Error).message}`));
  }

  async closeStaleTripsNow(now = new Date()) {
    const stale = await this.prisma.trip.findMany({
      where: { status: 'IN_PROGRESS', startedAt: { lt: new Date(now.getTime() - MISSING_TAP_OUT_AFTER_MS) } },
      select: { id: true },
      take: 50,
    });
    for (const { id } of stale) {
      await this.prisma.$transaction(async (tx) => {
        const trip = await tx.trip.findUniqueOrThrow({ where: { id }, include: { account: true, origin: true } });
        const closed = await closeMissingTapOut(tx, id, await loadFareBands(tx, trip.startedAt));
        if (!closed) return;
        const account = await tx.transportAccount.findUniqueOrThrow({ where: { id: trip.accountId } });
        await afterFare(tx, account.userId, closed, decimalToCents(account.lastKnownBalance), trip.origin.name, null);
      });
    }
    return stale.length;
  }
}

export { MISSING_TAP_OUT_AFTER_MS };
