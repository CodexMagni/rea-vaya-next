// Seeds the demo data described in docs/DATABASE.md, "Seed data".
// Safe to run more than once: network data is upserted, and the demo user is
// only created if it doesn't exist yet.
//
//   SEED_PASSWORD=... npx prisma db seed

import 'dotenv/config';
import argon2 from 'argon2';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPrismaClient } from '../src/common/prisma.js';
import { applyMovement } from '../src/cards/mock-operator.js';
import { FARE_BANDS_2026, FARES_VALID_FROM, FARES_VALID_TO } from '../src/fares/fares.js';
import { fromCents } from '../src/common/money.js';
import { openingBalance, tapIn, tapOut } from '../src/trips/trips.js';

interface StationJson { code: string; name: string; lat: number; lng: number; source: string }
interface RouteJson {
  code: string;
  name: string;
  kind: 'TRUNK' | 'COMPLEMENTARY' | 'FEEDER';
  peakHeadwayMin: number | null;
  offPeakHeadwayMin: number | null;
  stations: { code: string; distanceKm: number }[];
  geometry: unknown;
}

const dataDir = join(import.meta.dirname, 'data');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as T;

const DEMO_EMAIL = 'thandi@example.com';
const sast = (iso: string) => new Date(`${iso}+02:00`);

const prisma = createPrismaClient();

async function seedReferenceData() {
  for (const name of ['COMMUTER', 'ADMIN', 'FINANCE', 'OPERATOR', 'SUPPORT'] as const) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
  }

  for (const band of FARE_BANDS_2026) {
    const data = {
      minKm: band.minKm.toFixed(2),
      maxKm: band.maxKm === null ? null : band.maxKm.toFixed(2),
      peakFare: fromCents(band.peak),
      offPeakFare: fromCents(band.offPeak),
      validFrom: new Date(FARES_VALID_FROM),
      validTo: new Date(FARES_VALID_TO),
    };
    await prisma.fareBand.upsert({
      where: { validFrom_minKm: { validFrom: data.validFrom, minKm: data.minKm } },
      update: data,
      create: data,
    });
  }

  const stations = readJson<StationJson[]>('stations.json');
  for (const s of stations) {
    const data = { name: s.name, lat: s.lat, lng: s.lng, source: s.source };
    await prisma.station.upsert({ where: { code: s.code }, update: data, create: { code: s.code, ...data } });
  }
  const stationIds = new Map((await prisma.station.findMany()).map((s) => [s.code, s.id]));

  const routes = readJson<RouteJson[]>('routes.json');
  for (const r of routes) {
    const data = {
      name: r.name,
      kind: r.kind,
      peakHeadway: r.peakHeadwayMin,
      offPeakHeadway: r.offPeakHeadwayMin,
      geometry: r.geometry as object,
    };
    const route = await prisma.route.upsert({ where: { code: r.code }, update: data, create: { code: r.code, ...data } });
    await prisma.$transaction([
      prisma.routeStation.deleteMany({ where: { routeId: route.id } }),
      prisma.routeStation.createMany({
        data: r.stations.map((s, i) => {
          const stationId = stationIds.get(s.code);
          if (!stationId) throw new Error(`Route ${r.code} uses unknown station ${s.code}`);
          return { routeId: route.id, stationId, sequence: i + 1, distanceFromStartKm: s.distanceKm.toFixed(2) };
        }),
      }),
    ]);
  }
  console.log(`Network: ${stations.length} stations, ${routes.length} routes, ${FARE_BANDS_2026.length} fare bands`);
}

async function seedOperator() {
  // The operator's side of all three demo cards. 0002 and 0003 are spare cards to link.
  const accounts = [
    { ref: 'DEMO-ACC-0001', cards: ['DEMO-CARD-0001'], opening: 0 }, // funded below through the ledger
    { ref: 'DEMO-ACC-0002', cards: ['DEMO-CARD-0002'], opening: 10000 },
    { ref: 'DEMO-ACC-0003', cards: ['DEMO-CARD-0003'], opening: 1200 }, // too low to travel
    // More spare cards, so every test account has something to link.
    { ref: 'DEMO-ACC-0004', cards: ['DEMO-CARD-0004'], opening: 5000 },
    { ref: 'DEMO-ACC-0005', cards: ['DEMO-CARD-0005'], opening: 2500 },
    { ref: 'DEMO-ACC-0006', cards: ['DEMO-CARD-0006'], opening: 7500 },
    { ref: 'DEMO-ACC-0007', cards: ['DEMO-CARD-0007'], opening: 15000 },
    { ref: 'DEMO-ACC-0008', cards: ['DEMO-CARD-0008'], opening: 3000 },
    { ref: 'DEMO-ACC-0009', cards: ['DEMO-CARD-0009'], opening: 0 },
  ];
  for (const a of accounts) {
    await prisma.mockOperatorAccount.upsert({ where: { ref: a.ref }, update: {}, create: { ref: a.ref, cards: a.cards } });
    if (a.opening > 0) {
      await prisma.$transaction((tx) => applyMovement(tx, a.ref, a.opening, `opening:${a.ref}`));
    }
  }
}

async function seedDemoUser() {
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (existing) {
    await grantDemoRoles(existing.id);
    console.log(`Demo user ${DEMO_EMAIL} already exists; leaving it as it is.`);
    return;
  }
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 10) {
    throw new Error('Set SEED_PASSWORD (at least 10 characters) to create the demo user.');
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const station = async (code: string) => (await prisma.station.findUniqueOrThrow({ where: { code } })).id;
  const origin = await station('THOKOZA_PARK');
  const destination = await station('WESTGATE');
  const roles = await prisma.role.findMany({ where: { name: { in: ['COMMUTER', 'ADMIN'] } } });

  // All or nothing, so a dropped connection never leaves a half-made user.
  // The long timeout allows for a hosted database far away.
  const account = await prisma.$transaction(
    async (tx) => {
      const user = await tx.user.create({
        data: {
          email: DEMO_EMAIL,
          passwordHash,
          emailVerifiedAt: new Date(),
          profile: { create: { displayName: 'Thandi Demo' } },
          // The demo user is also an admin, so it can switch the simulated operator offline.
          roles: { create: roles.map((r) => ({ roleId: r.id })) },
        },
      });
      const account = await tx.transportAccount.create({ data: { userId: user.id, providerRef: 'DEMO-ACC-0001' } });
      const card = await tx.transportCard.create({
        data: { userId: user.id, accountId: account.id, providerRef: 'DEMO-CARD-0001', last4: '0001', nickname: 'Work card' },
      });
      // R42.15 opening balance, then one R19.50 peak trip, leaving the mockup's R22.65.
      await openingBalance(tx, account.id, 4215, sast('2026-10-01T09:00:00'));
      await tapIn(tx, { cardId: card.id, stationId: origin, at: sast('2026-10-28T07:59:52'), deviceRef: 'DEMO-VAL-0101' });
      await tapOut(tx, { cardId: card.id, stationId: destination, at: sast('2026-10-28T08:56:45'), deviceRef: 'DEMO-VAL-0207' });
      return account;
    },
    { timeout: 60_000, maxWait: 20_000 },
  );

  const after = await prisma.transportAccount.findUniqueOrThrow({ where: { id: account.id } });
  console.log(`Demo user ${DEMO_EMAIL} created. Card DEMO-CARD-0001 balance: R${after.lastKnownBalance.toFixed(2)}`);
}

/** The demo user is also an admin, so it can switch the simulated operator offline. */
async function grantDemoRoles(userId: string) {
  for (const name of ['COMMUTER', 'ADMIN'] as const) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name } });
    await prisma.userRole.upsert({ where: { userId_roleId: { userId, roleId: role.id } }, update: {}, create: { userId, roleId: role.id } });
  }
}

async function main() {
  await seedReferenceData();
  await seedOperator();
  await seedDemoUser();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
