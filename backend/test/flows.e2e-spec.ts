// End-to-end tests against real PostgreSQL. The duplicate protection depends on
// database locks and unique rules, which a fake database wouldn't check
// (docs/DEPLOYMENT.md). They need a migrated and seeded database:
//
//   DATABASE_TESTS=true npm run test:e2e
//
// CI runs them against the postgres service.

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';

const enabled = process.env.DATABASE_TESTS === 'true';
process.env.JWT_ACCESS_SECRET ??= 'test-only-secret-test-only-secret-1234';
process.env.MOCK_GATEWAY_SECRET ??= 'test-only-gateway-test-only-gateway-12';
process.env.SIMULATOR_ENABLED = 'true';

const { AppModule } = await import('../src/app.module.js');
const { configureApp } = await import('../src/app.setup.js');
const { PrismaService } = await import('../src/common/prisma.service.js');
const { CreditService } = await import('../src/payments/credit.service.js');
const { TripsService } = await import('../src/trips/trips.service.js');
const { sign } = await import('../src/payments/signature.js');
const { hashPassword } = await import('../src/auth/secrets.js');
const operator = await import('../src/cards/mock-operator.js');

type Prisma = InstanceType<typeof PrismaService>;

describe.runIf(enabled)('flows against PostgreSQL (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: Prisma;
  let credit: InstanceType<typeof CreditService>;
  const http = () => request(app.getHttpServer());
  const PASSWORD = 'correct-horse-battery';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    credit = app.get(CreditService);
  });

  afterAll(async () => {
    operator.operatorState.online = true;
    operator.operatorState.loseNextReply = false;
    await app?.close();
  });

  afterEach(() => {
    operator.operatorState.online = true;
    operator.operatorState.loseNextReply = false;
  });

  // ---------------------------------------------------------------- helpers

  /** A confirmed user with one linked demo card holding `cents`. */
  async function newUser(cents = 10_000) {
    const email = `test-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { email, passwordHash: await hashPassword(PASSWORD), emailVerifiedAt: new Date(), profile: { create: { displayName: 'Test User' } } },
    });
    const login = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD, deviceName: 'Vitest' }).expect(200);
    const token: string = login.body.accessToken;

    // A fresh operator account and card for this user.
    let ref = '';
    for (;;) {
      ref = String(randomInt(1000, 10000));
      if (!(await prisma.mockOperatorAccount.findUnique({ where: { ref: `DEMO-ACC-T${ref}` } })) && !(await prisma.mockOperatorAccount.findFirst({ where: { cards: { has: `DEMO-CARD-${ref}` } } }))) break;
    }
    await prisma.mockOperatorAccount.create({ data: { ref: `DEMO-ACC-T${ref}`, cards: [`DEMO-CARD-${ref}`] } });
    if (cents) await prisma.$transaction((tx) => operator.applyMovement(tx, `DEMO-ACC-T${ref}`, cents, `opening:test:${ref}`));
    const card = await http().post('/api/v1/cards/link').set('Authorization', `Bearer ${token}`).send({ reference: `DEMO-CARD-${ref}` }).expect(201);
    return { id: user.id, email, token, refreshToken: login.body.refreshToken as string, card: card.body, accountId: card.body.accountId as string, accountRef: `DEMO-ACC-T${ref}` };
  }

  type User = Awaited<ReturnType<typeof newUser>>;
  const auth = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  const operatorBalance = async (u: User) => (await operator.getBalance(prisma, u.accountRef)).cents;

  async function startTopup(u: User, amount = '50.00', key = randomUUID()) {
    const res = await http().post('/api/v1/topups').set(auth(u)).set('Idempotency-Key', key).send({ accountId: u.accountId, amount, method: 'Ozow Instant EFT' });
    return res;
  }

  async function gatewayRefOf(topupId: string) {
    return (await prisma.payment.findUniqueOrThrow({ where: { topupId } })).gatewayRef;
  }

  /** Sends a signed notification as the mock gateway would. */
  function webhook(body: Record<string, string>, opts: { secret?: string; timestamp?: number } = {}) {
    const raw = JSON.stringify(body);
    const ts = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
    return http()
      .post('/api/v1/webhooks/mock')
      .set('content-type', 'application/json')
      .set('x-mock-timestamp', ts)
      .set('x-mock-signature', sign(raw, ts, opts.secret ?? process.env.MOCK_GATEWAY_SECRET!))
      .send(raw);
  }

  const paid = (ref: string, amount = '50.00') => ({ eventId: `evt_${ref}_succeeded`, gatewayRef: ref, status: 'SUCCEEDED', amount, currency: 'ZAR' });

  async function waitForStatus(u: User, topupId: string, want: string) {
    for (let i = 0; i < 40; i++) {
      const res = await http().get(`/api/v1/topups/${topupId}`).set(auth(u)).expect(200);
      if (res.body.status === want) return res.body;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Reload ${topupId} never reached ${want}`);
  }

  const ledgerRows = (topupId: string) => prisma.ledgerEntry.count({ where: { transaction: { topupId } } });

  async function suspense(topupId: string) {
    const rows = await prisma.ledgerEntry.findMany({ where: { account: 'RELOAD_SUSPENSE', transaction: { topupId } } });
    return rows.reduce((sum, r) => sum + (r.side === 'CREDIT' ? 1 : -1) * Math.round(Number(r.amount) * 100), 0);
  }

  // ---------------------------------------------------------------- sign-in

  describe('sign-in', () => {
    it('gives the same answer for a wrong email and a wrong password', async () => {
      const u = await newUser(0);
      const a = await http().post('/api/v1/auth/login').send({ email: u.email, password: 'wrong-password-123' }).expect(401);
      const b = await http().post('/api/v1/auth/login').send({ email: `nobody-${randomUUID()}@example.com`, password: 'wrong-password-123' }).expect(401);
      expect(a.body.code).toBe('WRONG_CREDENTIALS');
      expect(b.body.code).toBe(a.body.code);
      expect(b.body.message).toBe(a.body.message);
    });

    it('rotates refresh tokens, and a reused one ends every session', async () => {
      const u = await newUser(0);
      const first = await http().post('/api/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(200);
      expect(first.body.refreshToken).not.toBe(u.refreshToken);
      // The old token again: treated as stolen.
      await http().post('/api/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(401);
      await http().post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
      await http().get('/api/v1/users/me').set('Authorization', `Bearer ${first.body.accessToken}`).expect(401);
    });

    it('logging out ends the session at once', async () => {
      const u = await newUser(0);
      await http().get('/api/v1/users/me').set(auth(u)).expect(200);
      await http().post('/api/v1/auth/logout').set(auth(u)).expect(204);
      const res = await http().get('/api/v1/users/me').set(auth(u)).expect(401);
      expect(res.body.code).toBe('SESSION_EXPIRED');
    });

    it('never returns the confirmation code', async () => {
      const res = await http().post('/api/v1/auth/register').send({ displayName: 'New', email: `new-${randomUUID()}@example.com`, password: PASSWORD }).expect(202);
      expect(res.body).toEqual({ status: 'CODE_SENT' });
    });

    it('needs a token everywhere except public routes', async () => {
      await http().get('/api/v1/cards').expect(401);
      await http().get('/api/v1/stations').expect(200);
    });
  });

  // ---------------------------------------------------------------- cards

  describe('cards', () => {
    it('refuses a real-looking card number', async () => {
      const u = await newUser(0);
      const res = await http().post('/api/v1/cards/link').set(auth(u)).send({ reference: '4111 1111 1111 1111' }).expect(400);
      expect(res.body.fields.reference[0]).toMatch(/real card/);
    });

    it('a linked card brings its balance into the ledger', async () => {
      const u = await newUser(4_200);
      expect(u.card.balance.amount).toBe('42.00');
      expect(u.card.canTravel).toBe(true);
      const again = await http().post('/api/v1/cards/link').set(auth(u)).send({ reference: u.card.reference }).expect(409);
      expect(again.body.code).toBe('CARD_ALREADY_LINKED');
    });

    it("user A can't open user B's card, trip or reload", async () => {
      const a = await newUser();
      const b = await newUser();
      const topup = await startTopup(b);
      const stations = await prisma.station.findMany({ take: 2, where: { code: { in: ['THOKOZA_PARK', 'WESTGATE'] } } });
      const trip = await http().post('/api/v1/simulator/commute').set(auth(b)).send({ cardId: b.card.id, originId: stations[0].id, destinationId: stations[1].id }).expect(200);

      for (const path of [`/api/v1/cards/${b.card.id}`, `/api/v1/trips/${trip.body.tripId}`, `/api/v1/topups/${topup.body.id}`, `/api/v1/cards/${b.card.id}/operations`]) {
        const res = await http().get(path).set(auth(a)).expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
      await http().patch(`/api/v1/cards/${b.card.id}`).set(auth(a)).send({ nickname: 'mine now' }).expect(404);
      await http().post(`/api/v1/simulator/tap-in`).set(auth(a)).send({ cardId: b.card.id, stationId: stations[0].id }).expect(404);
    });
  });

  // ---------------------------------------------------------------- payments (docs/PAYMENT_INTEGRATION.md, "Tests to pass")

  describe('reloads', () => {
    it('Approve R50: balance up R50, four ledger rows, COMPLETED', async () => {
      const u = await newUser(1_000);
      const t = await startTopup(u);
      expect(t.status).toBe(201);
      expect(t.body.status).toBe('AWAITING_PAYMENT');
      expect(t.body.checkoutUrl).toMatch(/\/mock-gateway\/checkout\/mg_/);
      await webhook(paid(await gatewayRefOf(t.body.id))).expect(200);
      const done = await waitForStatus(u, t.body.id, 'COMPLETED');
      expect(done.account.balance.amount).toBe('60.00');
      expect(await operatorBalance(u)).toBe(6_000);
      expect(await ledgerRows(t.body.id)).toBe(4);
      expect(await suspense(t.body.id)).toBe(0);
    });

    it('Decline: balance unchanged, no ledger rows', async () => {
      const u = await newUser(1_000);
      const t = await startTopup(u);
      const ref = await gatewayRefOf(t.body.id);
      await webhook({ ...paid(ref), eventId: `evt_${ref}_failed`, status: 'FAILED' }).expect(200);
      expect((await waitForStatus(u, t.body.id, 'FAILED')).account.balance.amount).toBe('10.00');
      expect(await ledgerRows(t.body.id)).toBe(0);
    });

    it('Same notification twice: balance up once', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      const body = paid(await gatewayRefOf(t.body.id));
      await webhook(body).expect(200);
      const second = await webhook(body).expect(200);
      expect(second.body.result).toBe('DUPLICATE');
      await waitForStatus(u, t.body.id, 'COMPLETED');
      expect(await operatorBalance(u)).toBe(5_000);
    });

    it('Two copies at the same moment: balance up once', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      const body = paid(await gatewayRefOf(t.body.id));
      const results = await Promise.all([webhook(body), webhook(body), webhook(body)]);
      expect(results.every((r) => r.status === 200)).toBe(true);
      await waitForStatus(u, t.body.id, 'COMPLETED');
      expect(await operatorBalance(u)).toBe(5_000);
      expect(await prisma.webhookEvent.count({ where: { eventId: body.eventId } })).toBe(1);
    });

    it('Wrong amount: nothing changes, audit entry written', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      const res = await webhook(paid(await gatewayRefOf(t.body.id), '51.00')).expect(200);
      expect(res.body.result).toBe('AMOUNT_MISMATCH');
      expect((await http().get(`/api/v1/topups/${t.body.id}`).set(auth(u))).body.status).toBe('AWAITING_PAYMENT');
      expect(await ledgerRows(t.body.id)).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: 'payment.amount_mismatch', entityId: t.body.id } })).toBe(1);
    });

    it('Bad signature: 401, nothing saved', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      const body = paid(await gatewayRefOf(t.body.id));
      const res = await webhook(body, { secret: 'not-the-real-secret-not-the-real-secret' }).expect(401);
      expect(res.body.code).toBe('INVALID_SIGNATURE');
      expect(await prisma.webhookEvent.count({ where: { eventId: body.eventId } })).toBe(0);
    });

    it('Notification over 5 minutes old: 401', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      await webhook(paid(await gatewayRefOf(t.body.id)), { timestamp: Math.floor(Date.now() / 1000) - 301 }).expect(401);
    });

    it('Operator offline, then back: PAID_CREDIT_PENDING, then COMPLETED, credited once', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      operator.operatorState.online = false;
      await webhook(paid(await gatewayRefOf(t.body.id))).expect(200);
      await new Promise((r) => setTimeout(r, 200));
      const pending = await http().get(`/api/v1/topups/${t.body.id}`).set(auth(u)).expect(200);
      expect(pending.body.status).toBe('PAID_CREDIT_PENDING');
      expect(await operatorBalance(u)).toBe(0);

      operator.operatorState.online = true;
      expect(await credit.attempt(t.body.id)).toBe('COMPLETED');
      expect(await credit.attempt(t.body.id)).toBe('COMPLETED');
      expect(await operatorBalance(u)).toBe(5_000);
    });

    it('Operator credits but the reply is lost: credited once after the retry', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      operator.operatorState.online = false; // hold the automatic attempt
      await webhook(paid(await gatewayRefOf(t.body.id))).expect(200);
      await new Promise((r) => setTimeout(r, 200));
      operator.operatorState.online = true;
      operator.operatorState.loseNextReply = true;
      expect(await credit.attempt(t.body.id)).toBe('PAID_CREDIT_PENDING');
      expect(await operatorBalance(u)).toBe(5_000); // applied, but we didn't hear back
      expect(await credit.attempt(t.body.id)).toBe('COMPLETED');
      expect(await operatorBalance(u)).toBe(5_000);
      expect(await ledgerRows(t.body.id)).toBe(4);
    });

    it('Five failed attempts: REFUNDED, and RELOAD_SUSPENSE is zero', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      operator.operatorState.online = false;
      await webhook(paid(await gatewayRefOf(t.body.id))).expect(200);
      await new Promise((r) => setTimeout(r, 200));
      let status: string | undefined;
      for (let i = 0; i < 5; i++) status = await credit.attempt(t.body.id);
      expect(status).toBe('REFUNDED');
      expect(await operatorBalance(u)).toBe(0);
      expect(await suspense(t.body.id)).toBe(0);
      const notes = await prisma.notification.findMany({ where: { userId: u.id, type: 'RELOAD_REFUNDED' } });
      expect(notes).toHaveLength(1);
    });

    it('Payment arrives after expiry: COMPLETED', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      await prisma.topup.update({ where: { id: t.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await http().get(`/api/v1/topups/${t.body.id}`).set(auth(u))).body.status).toBe('EXPIRED');
      await webhook(paid(await gatewayRefOf(t.body.id))).expect(200);
      await waitForStatus(u, t.body.id, 'COMPLETED');
      expect(await operatorBalance(u)).toBe(5_000);
    });

    it('Pay pressed twice quickly: one reload', async () => {
      const u = await newUser(0);
      const key = randomUUID();
      const [a, b] = await Promise.all([startTopup(u, '50.00', key), startTopup(u, '50.00', key)]);
      expect(a.body.id).toBe(b.body.id);
      expect(await prisma.topup.count({ where: { userId: u.id } })).toBe(1);
      // Same key, different details.
      const c = await startTopup(u, '60.00', key);
      expect(c.status).toBe(409);
      expect(c.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it.each(['9.99', '2000.01', '10.001', 'text', '1e3', ''])('Amount %j: 400', async (amount) => {
      const u = await newUser(0);
      const res = await startTopup(u, amount);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('Return to the app without paying: still AWAITING_PAYMENT', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      expect((await http().get(`/api/v1/topups/${t.body.id}`).set(auth(u))).body.status).toBe('AWAITING_PAYMENT');
    });

    it('the checkout page carries the demo banner and no card fields', async () => {
      const u = await newUser(0);
      const t = await startTopup(u);
      const page = await http().get(new URL(t.body.checkoutUrl).pathname).expect(200);
      expect(page.text).toContain('Demo checkout. No real money.');
      expect(page.text).not.toMatch(/cvv|card number|<input/i);
    });
  });

  // ---------------------------------------------------------------- trips

  describe('trips and the simulator', () => {
    const station = async (code: string) => (await prisma.station.findUniqueOrThrow({ where: { code } })).id;

    it('refuses a tap-in below R30', async () => {
      const u = await newUser(2_999);
      const res = await http().post('/api/v1/simulator/tap-in').set(auth(u)).send({ cardId: u.card.id, stationId: await station('THOKOZA_PARK') }).expect(422);
      expect(res.body.code).toBe('BALANCE_TOO_LOW');
    });

    it('a peak commute charges R19.50 and writes a receipt', async () => {
      const u = await newUser(5_000);
      const at = new Date();
      at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 4) % 7 || 7)); // a recent Wednesday
      at.setUTCHours(5, 0, 0, 0); // 07:00 in Johannesburg
      const res = await http()
        .post('/api/v1/simulator/commute')
        .set(auth(u))
        .send({ cardId: u.card.id, originId: await station('THOKOZA_PARK'), destinationId: await station('WESTGATE'), at: at.toISOString() })
        .expect(200);
      expect(res.body.fare.amount).toBe('19.50');
      expect(res.body.farePeriod).toBe('PEAK');
      expect(res.body.balance.amount).toBe('30.50');

      const receipt = await http().get(`/api/v1/trips/${res.body.tripId}`).set(auth(u)).expect(200);
      expect(receipt.body.fareBand).toBe('RV >15KM <=25KM');
      expect(receipt.body.tapInDevice).toMatch(/^DEMO-VAL-\d{4}$/);
      expect(receipt.body.path.length).toBeGreaterThan(2);
    });

    it('a journey with a change is one trip and one fare', async () => {
      const u = await newUser(5_000);
      const res = await http()
        .post('/api/v1/simulator/commute')
        .set(auth(u))
        .send({ cardId: u.card.id, originId: await station('ELLIS_PARK_EAST_STATION'), destinationId: await station('WITS_STADIUM') })
        .expect(200);
      expect(await prisma.trip.count({ where: { cardId: u.card.id } })).toBe(1);
      expect(Number(res.body.distanceKm)).toBeGreaterThan(5);
    });

    it('warns once when the balance drops below R30', async () => {
      const u = await newUser(4_000);
      await http().post('/api/v1/simulator/commute').set(auth(u)).send({ cardId: u.card.id, originId: await station('THOKOZA_PARK'), destinationId: await station('WESTGATE') }).expect(200);
      expect(await prisma.notification.count({ where: { userId: u.id, type: 'LOW_BALANCE' } })).toBe(1);
    });

    it('no tap-out within 3 hours: closed and charged the highest fare', async () => {
      const u = await newUser(5_000);
      const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
      await http().post('/api/v1/simulator/tap-in').set(auth(u)).send({ cardId: u.card.id, stationId: await station('THOKOZA_PARK'), at: fourHoursAgo.toISOString() }).expect(201);
      await app.get(TripsService).closeStaleTripsNow();
      const trip = await prisma.trip.findFirstOrThrow({ where: { cardId: u.card.id } });
      expect(trip.status).toBe('MISSING_TAP_OUT');
      expect(['28.50', '26.50']).toContain(Number(trip.fare).toFixed(2));
    });

    it('refuses a tap time in the future or over 30 days ago', async () => {
      const u = await newUser(5_000);
      for (const at of [new Date(Date.now() + 3_600_000), new Date(Date.now() - 31 * 24 * 3_600_000)]) {
        await http().post('/api/v1/simulator/tap-in').set(auth(u)).send({ cardId: u.card.id, stationId: await station('THOKOZA_PARK'), at: at.toISOString() }).expect(400);
      }
    });

    it('only an admin can switch the operator offline', async () => {
      const u = await newUser(0);
      await http().put('/api/v1/simulator/operator').set(auth(u)).send({ online: false }).expect(404);
      expect(operator.operatorState.online).toBe(true);
    });

    it('plans a journey with fares', async () => {
      const res = await http()
        .post('/api/v1/journeys/plan')
        .send({ originId: await station('ELLIS_PARK_EAST_STATION'), destinationId: await station('WITS_STADIUM') })
        .expect(200);
      expect(res.body.options.length).toBeGreaterThanOrEqual(1);
      expect(res.body.options[0].legs.length).toBeGreaterThanOrEqual(2);
      expect(res.body.options[0].fare.amount).toMatch(/^\d+\.\d{2}$/);
    });
  });

  // ---------------------------------------------------------------- the check from DATABASE.md

  it('every account agrees with the operator (reconciliation returns no rows)', async () => {
    await credit.runDue();
    const rows = await prisma.$queryRaw<unknown[]>`
      SELECT ta.id
      FROM transport_accounts ta
      JOIN mock_operator_accounts moa ON moa.ref = ta.provider_ref
      LEFT JOIN transactions t ON t.account_id = ta.id
      LEFT JOIN wallet_ledger wl ON wl.transaction_id = t.id AND wl.account = 'COMMUTER_BALANCE'
      GROUP BY ta.id, moa.balance
      HAVING moa.balance <> COALESCE(SUM(CASE wl.side WHEN 'CREDIT' THEN wl.amount ELSE -wl.amount END), 0)`;
    expect(rows).toEqual([]);
  });
});
