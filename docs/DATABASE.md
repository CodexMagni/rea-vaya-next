# Database

PostgreSQL, accessed through Prisma 7.10.1. Only the API talks to it. The mobile app never does.

## How it fits together

```mermaid
erDiagram
  users ||--o{ transport_accounts : owns
  users ||--o{ sessions : "signs in with"
  transport_accounts ||--o{ transport_cards : "pays for"
  transport_accounts ||--o{ topups : receives
  topups ||--|| payments : "paid by"
  topups ||--o{ transactions : records
  transactions ||--|{ wallet_ledger : "made of"
  transport_cards ||--o{ trips : "used for"
  trips ||--o{ trip_events : "tap in and out"
  trips ||--o{ transactions : charges
  routes ||--o{ route_stations : "stops at"
  stations ||--o{ route_stations : "served by"
```

Two ideas matter most:

**The operator owns the balance.** In the real world it would live in Rea Vaya's system, so here it lives in `mock_operator_accounts`. Our `transport_accounts.last_known_balance` is only a copy, with the time we last checked. Only the mock operator code may touch the `mock_operator_*` tables.

**The ledger is history, not a balance.** It records what our app did with money. Comparing it with the operator's balance is how you catch bugs.

## Setup

### Prisma 7 works differently from older tutorials

- The connection address goes in `prisma.config.ts`, not in `schema.prisma`.
- The client is generated into your own source folder.
- The client needs a database adapter.
- `migrate dev` no longer runs the seed or `generate` for you, so run them yourself.

### 1. `backend/prisma.config.ts`

```ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
```

### 2. `backend/prisma/schema.prisma`

Paste in the [full schema](#full-schema) below.

### 3. First migration

```powershell
npx prisma migrate dev --name initial_setup --create-only
```

`--create-only` writes the SQL without running it. Open the new `migration.sql`, paste the [ledger rules](#ledger-rules) at the end, then apply it:

```powershell
npx prisma migrate dev
npx prisma generate
npx prisma db seed
```

### 4. `backend/src/common/prisma.service.ts`

```ts
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

If your Nest project uses ES modules, add `.js` to the end of the generated client import.

### Local PostgreSQL instead of Neon

Use this if you want to work offline. Install PostgreSQL, create a database called `rea_vaya_next`, and use the local address from `.env.example`. Nothing else changes.

## Money rules

1. Store money as `NUMERIC(12,2)`. In code, use Prisma's `Decimal` or whole cents, never ordinary decimals.
2. Send money through the API as text, such as `"22.65"`.
3. Change money inside a database transaction.
4. Never edit or delete a ledger row. Add a reversing transaction instead.
5. Store times in UTC. Show them in `Africa/Johannesburg`.

## Ledger

Every event has matching debits and credits, so each transaction adds up to zero.

| Ledger account | Meaning |
|---|---|
| `GATEWAY_CLEARING` | Money the gateway is holding for us |
| `RELOAD_SUSPENSE` | Paid, but not yet on the card |
| `COMMUTER_BALANCE` | Money on the commuter's card |
| `FARE_REVENUE` | Fares charged |

| Event | Debit | Credit |
|---|---|---|
| Payment received | `GATEWAY_CLEARING` | `RELOAD_SUSPENSE` |
| Reload added to card | `RELOAD_SUSPENSE` | `COMMUTER_BALANCE` |
| Fare charged | `COMMUTER_BALANCE` | `FARE_REVENUE` |
| Refund of a reload that never reached the card | `RELOAD_SUSPENSE` | `GATEWAY_CLEARING` |
| Opening demo balance | `GATEWAY_CLEARING` | `COMMUTER_BALANCE` |

`RELOAD_SUSPENSE` is the useful one. If it isn't zero, someone has paid and is still waiting for their money.

Give every transaction a predictable `reference`, such as `topup:<id>:paid`, `topup:<id>:credited` or `trip:<id>:fare`. The column is unique, so the same event can't be recorded twice even if your code runs twice.

### Ledger rules

Prisma can't express these, so they go at the end of the first migration. They've been run against PostgreSQL 16 with both valid and invalid data.

```sql
-- Amounts are always positive. The side column carries the direction.
ALTER TABLE wallet_ledger ADD CONSTRAINT ledger_amount_positive CHECK (amount > 0);
ALTER TABLE topups ADD CONSTRAINT topup_amount_range CHECK (amount BETWEEN 10 AND 2000);
ALTER TABLE mock_operator_accounts ADD CONSTRAINT operator_balance_not_negative CHECK (balance >= 0);

-- A card can only be on one open trip at a time.
CREATE UNIQUE INDEX one_open_trip_per_card ON trips (card_id) WHERE status = 'IN_PROGRESS';

-- Append only: block edits and deletes.
CREATE FUNCTION forbid_ledger_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append only; write a reversing transaction instead', TG_TABLE_NAME;
END $$;

CREATE TRIGGER wallet_ledger_append_only
  BEFORE UPDATE OR DELETE ON wallet_ledger
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_change();

CREATE TRIGGER transactions_append_only
  BEFORE UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_change();

-- Double entry: debits must equal credits when the database transaction commits.
CREATE FUNCTION check_ledger_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  diff numeric;
BEGIN
  SELECT COALESCE(SUM(CASE side WHEN 'DEBIT' THEN amount ELSE -amount END), 0)
    INTO diff FROM wallet_ledger WHERE transaction_id = NEW.transaction_id;
  IF diff <> 0 THEN
    RAISE EXCEPTION 'Transaction % is unbalanced by %', NEW.transaction_id, diff;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER wallet_ledger_balanced
  AFTER INSERT ON wallet_ledger
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_ledger_balanced();
```

### Check that everything agrees

Run this after testing. It should return no rows.

```sql
SELECT ta.id,
       moa.balance AS operator_balance,
       COALESCE(SUM(CASE wl.side WHEN 'CREDIT' THEN wl.amount ELSE -wl.amount END), 0) AS ledger_balance
FROM transport_accounts ta
JOIN mock_operator_accounts moa ON moa.ref = ta.provider_ref
LEFT JOIN transactions t ON t.account_id = ta.id
LEFT JOIN wallet_ledger wl ON wl.transaction_id = t.id AND wl.account = 'COMMUTER_BALANCE'
GROUP BY ta.id, moa.balance
HAVING moa.balance <> COALESCE(SUM(CASE wl.side WHEN 'CREDIT' THEN wl.amount ELSE -wl.amount END), 0);
```

It can briefly show a row while a reload is being added. A row that stays is a bug.

## Seed data

`prisma/seed.ts` should create:

| Item | Value |
|---|---|
| Roles | All five |
| Demo user | Thandi Demo, `thandi@example.com`. Set the password from a `SEED_PASSWORD` variable |
| Account | `DEMO-ACC-0001`, opening balance R42.15 |
| Card | `DEMO-CARD-0001`, shown as •••• 0001 |
| Spare cards to link | `DEMO-CARD-0002` (R100.00) and `DEMO-CARD-0003` (R12.00, too low to travel) |
| Fares | The seven bands in REQUIREMENTS.md |
| Routes and stations | From `prisma/data/` |
| Trips | One R19.50 peak trip, which leaves the mockup's R22.65 balance |

Create the opening balance and the trip through the same services the app uses, so the ledger matches from the start.

Use made-up references like these everywhere. Don't seed a real card number, phone number or name.

The mockup has no accurate station coordinates, so use the ones you export from OpenStreetMap.

## Full schema

28 models. It passes Prisma 7.10.1's schema validation.

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

// ---------- People ----------

enum RoleName {
  COMMUTER
  ADMIN
  FINANCE
  OPERATOR
  SUPPORT
}

model User {
  id              String    @id @default(uuid()) @db.Uuid
  email           String    @unique
  phone           String?   @unique
  passwordHash    String    @map("password_hash")
  emailVerifiedAt DateTime? @map("email_verified_at") @db.Timestamptz(3)
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt       DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  profile        UserProfile?
  roles          UserRole[]
  sessions       Session[]
  otpCodes       OtpCode[]
  accounts       TransportAccount[]
  cards          TransportCard[]
  paymentMethods PaymentMethod[]
  topups         Topup[]
  notifications  Notification[]
  favourites     FavouriteRoute[]
  autoReload     AutoReloadRule[]
  supportTickets SupportTicket[]

  @@map("users")
}

model UserProfile {
  userId      String @id @map("user_id") @db.Uuid
  displayName String @map("display_name")
  theme       String @default("dark")
  user        User   @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("user_profiles")
}

model Role {
  id    Int        @id @default(autoincrement())
  name  RoleName   @unique
  users UserRole[]

  @@map("roles")
}

model UserRole {
  userId String @map("user_id") @db.Uuid
  roleId Int    @map("role_id")
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  role   Role   @relation(fields: [roleId], references: [id])

  @@id([userId, roleId])
  @@map("user_roles")
}

// One row per signed-in device. Only a hash of the refresh token is stored.
model Session {
  id               String    @id @default(uuid()) @db.Uuid
  userId           String    @map("user_id") @db.Uuid
  refreshTokenHash String    @unique @map("refresh_token_hash")
  deviceName       String?   @map("device_name")
  expiresAt        DateTime  @map("expires_at") @db.Timestamptz(3)
  revokedAt        DateTime? @map("revoked_at") @db.Timestamptz(3)
  createdAt        DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  user             User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("sessions")
}

enum OtpPurpose {
  VERIFY_EMAIL
  RESET_PASSWORD
}

model OtpCode {
  id         String     @id @default(uuid()) @db.Uuid
  userId     String     @map("user_id") @db.Uuid
  purpose    OtpPurpose
  codeHash   String     @map("code_hash")
  attempts   Int        @default(0)
  expiresAt  DateTime   @map("expires_at") @db.Timestamptz(3)
  consumedAt DateTime?  @map("consumed_at") @db.Timestamptz(3)
  user       User       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, purpose])
  @@map("otp_codes")
}

// ---------- Cards and accounts ----------

enum CardStatus {
  ACTIVE
  BLOCKED
  LOST
}

// lastKnownBalance is a cache of what the transport provider last reported.
model TransportAccount {
  id               String    @id @default(uuid()) @db.Uuid
  userId           String    @map("user_id") @db.Uuid
  providerRef      String    @unique @map("provider_ref")
  currency         String    @default("ZAR") @db.Char(3)
  lastKnownBalance Decimal   @default(0) @map("last_known_balance") @db.Decimal(12, 2)
  balanceAsOf      DateTime? @map("balance_as_of") @db.Timestamptz(3)
  createdAt        DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)

  user       User            @relation(fields: [userId], references: [id])
  cards      TransportCard[]
  topups     Topup[]
  trips      Trip[]
  autoReload AutoReloadRule?

  @@index([userId])
  @@map("transport_accounts")
}

model TransportCard {
  id          String     @id @default(uuid()) @db.Uuid
  userId      String     @map("user_id") @db.Uuid
  accountId   String     @map("account_id") @db.Uuid
  providerRef String     @unique @map("provider_ref")
  last4       String     @db.Char(4)
  nickname    String?
  status      CardStatus @default(ACTIVE)
  linkedAt    DateTime   @default(now()) @map("linked_at") @db.Timestamptz(3)

  user    User             @relation(fields: [userId], references: [id])
  account TransportAccount @relation(fields: [accountId], references: [id])
  trips   Trip[]

  @@index([userId])
  @@map("transport_cards")
}

// ---------- Reloads and payments ----------

enum PaymentProviderName {
  MOCK
  PAYFAST
  OZOW
}

enum TopupStatus {
  AWAITING_PAYMENT
  PAID_CREDIT_PENDING
  COMPLETED
  FAILED
  CANCELLED
  EXPIRED
  REFUNDED
}

enum PaymentStatus {
  PENDING
  SUCCEEDED
  FAILED
  CANCELLED
  REFUNDED
}

// Opaque token plus a display label. Never a card number.
model PaymentMethod {
  id        String              @id @default(uuid()) @db.Uuid
  userId    String              @map("user_id") @db.Uuid
  provider  PaymentProviderName
  token     String
  label     String
  isDefault Boolean             @default(false) @map("is_default")
  user      User                @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, token])
  @@map("payment_methods")
}

model Topup {
  id             String      @id @default(uuid()) @db.Uuid
  userId         String      @map("user_id") @db.Uuid
  accountId      String      @map("account_id") @db.Uuid
  idempotencyKey String      @map("idempotency_key")
  amount         Decimal     @db.Decimal(12, 2)
  currency       String      @default("ZAR") @db.Char(3)
  status         TopupStatus @default(AWAITING_PAYMENT)
  methodLabel    String      @map("method_label")
  creditRef      String?     @unique @map("credit_ref")
  creditAttempts Int         @default(0) @map("credit_attempts")
  failureReason  String?     @map("failure_reason")
  expiresAt      DateTime    @map("expires_at") @db.Timestamptz(3)
  createdAt      DateTime    @default(now()) @map("created_at") @db.Timestamptz(3)
  completedAt    DateTime?   @map("completed_at") @db.Timestamptz(3)

  user         User             @relation(fields: [userId], references: [id])
  account      TransportAccount @relation(fields: [accountId], references: [id])
  payment      Payment?
  transactions Transaction[]

  @@unique([userId, idempotencyKey])
  @@index([userId, createdAt(sort: Desc)])
  @@index([status])
  @@map("topups")
}

model Payment {
  id         String              @id @default(uuid()) @db.Uuid
  topupId    String              @unique @map("topup_id") @db.Uuid
  provider   PaymentProviderName
  gatewayRef String              @map("gateway_ref")
  amount     Decimal             @db.Decimal(12, 2)
  currency   String              @default("ZAR") @db.Char(3)
  status     PaymentStatus       @default(PENDING)
  createdAt  DateTime            @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime            @updatedAt @map("updated_at") @db.Timestamptz(3)

  topup Topup @relation(fields: [topupId], references: [id])

  @@unique([provider, gatewayRef])
  @@map("payments")
}

// Every webhook that passes signature checks. The unique key stops replays.
model WebhookEvent {
  id          String              @id @default(uuid()) @db.Uuid
  provider    PaymentProviderName
  eventId     String              @map("event_id")
  payload     Json
  receivedAt  DateTime            @default(now()) @map("received_at") @db.Timestamptz(3)
  processedAt DateTime?           @map("processed_at") @db.Timestamptz(3)
  result      String?

  @@unique([provider, eventId])
  @@map("webhook_events")
}

// ---------- Ledger (double entry, append only) ----------

enum TransactionType {
  PAYMENT_RECEIVED
  RELOAD_CREDITED
  FARE
  REFUND
  ADJUSTMENT
}

enum LedgerAccount {
  GATEWAY_CLEARING
  RELOAD_SUSPENSE
  COMMUTER_BALANCE
  FARE_REVENUE
}

enum EntrySide {
  DEBIT
  CREDIT
}

model Transaction {
  id         String          @id @default(uuid()) @db.Uuid
  type       TransactionType
  reference  String          @unique
  accountId  String?         @map("account_id") @db.Uuid
  topupId    String?         @map("topup_id") @db.Uuid
  tripId     String?         @map("trip_id") @db.Uuid
  occurredAt DateTime        @default(now()) @map("occurred_at") @db.Timestamptz(3)

  topup   Topup?        @relation(fields: [topupId], references: [id])
  trip    Trip?         @relation(fields: [tripId], references: [id])
  entries LedgerEntry[]

  @@index([accountId, occurredAt(sort: Desc)])
  @@map("transactions")
}

model LedgerEntry {
  id            BigInt        @id @default(autoincrement())
  transactionId String        @map("transaction_id") @db.Uuid
  account       LedgerAccount
  side          EntrySide
  amount        Decimal       @db.Decimal(12, 2)
  currency      String        @default("ZAR") @db.Char(3)
  createdAt     DateTime      @default(now()) @map("created_at") @db.Timestamptz(3)

  transaction Transaction @relation(fields: [transactionId], references: [id])

  @@index([transactionId])
  @@map("wallet_ledger")
}

// ---------- Network and trips ----------

enum RouteKind {
  TRUNK
  COMPLEMENTARY
  FEEDER
}

enum TripStatus {
  IN_PROGRESS
  COMPLETED
  MISSING_TAP_OUT
}

enum TapType {
  TAP_IN
  TAP_OUT
}

enum FarePeriod {
  PEAK
  OFF_PEAK
}

model Station {
  id       String  @id @default(uuid()) @db.Uuid
  code     String  @unique
  name     String
  lat      Float
  lng      Float
  source   String
  verified Boolean @default(false)

  routes    RouteStation[]
  tapEvents TripEvent[]
  tripsFrom Trip[]           @relation("TripOrigin")
  tripsTo   Trip[]           @relation("TripDestination")
  favFrom   FavouriteRoute[] @relation("FavOrigin")
  favTo     FavouriteRoute[] @relation("FavDestination")

  @@map("stations")
}

model Route {
  id             String    @id @default(uuid()) @db.Uuid
  code           String    @unique
  name           String
  kind           RouteKind
  peakHeadway    Int?      @map("peak_headway_min")
  offPeakHeadway Int?      @map("off_peak_headway_min")
  geometry       Json?
  active         Boolean   @default(true)

  stations RouteStation[]

  @@map("routes")
}

model RouteStation {
  routeId             String  @map("route_id") @db.Uuid
  stationId           String  @map("station_id") @db.Uuid
  sequence            Int
  distanceFromStartKm Decimal @map("distance_from_start_km") @db.Decimal(6, 2)

  route   Route   @relation(fields: [routeId], references: [id], onDelete: Cascade)
  station Station @relation(fields: [stationId], references: [id])

  @@id([routeId, sequence])
  @@index([stationId])
  @@map("route_stations")
}

model FareBand {
  id          Int      @id @default(autoincrement())
  minKm       Decimal  @map("min_km") @db.Decimal(5, 2)
  maxKm       Decimal? @map("max_km") @db.Decimal(5, 2)
  peakFare    Decimal  @map("peak_fare") @db.Decimal(12, 2)
  offPeakFare Decimal  @map("off_peak_fare") @db.Decimal(12, 2)
  validFrom   DateTime @map("valid_from") @db.Date
  validTo     DateTime @map("valid_to") @db.Date

  @@unique([validFrom, minKm])
  @@map("fare_bands")
}

model Trip {
  id            String      @id @default(uuid()) @db.Uuid
  accountId     String      @map("account_id") @db.Uuid
  cardId        String      @map("card_id") @db.Uuid
  originId      String      @map("origin_id") @db.Uuid
  destinationId String?     @map("destination_id") @db.Uuid
  status        TripStatus  @default(IN_PROGRESS)
  farePeriod    FarePeriod? @map("fare_period")
  distanceKm    Decimal?    @map("distance_km") @db.Decimal(6, 2)
  fare          Decimal?    @db.Decimal(12, 2)
  startedAt     DateTime    @map("started_at") @db.Timestamptz(3)
  endedAt       DateTime?   @map("ended_at") @db.Timestamptz(3)
  simulated     Boolean     @default(true)

  account      TransportAccount @relation(fields: [accountId], references: [id])
  card         TransportCard    @relation(fields: [cardId], references: [id])
  origin       Station          @relation("TripOrigin", fields: [originId], references: [id])
  destination  Station?         @relation("TripDestination", fields: [destinationId], references: [id])
  events       TripEvent[]
  transactions Transaction[]

  @@index([accountId, startedAt(sort: Desc)])
  @@map("trips")
}

model TripEvent {
  id         String   @id @default(uuid()) @db.Uuid
  tripId     String   @map("trip_id") @db.Uuid
  stationId  String   @map("station_id") @db.Uuid
  type       TapType
  deviceRef  String   @map("device_ref")
  occurredAt DateTime @map("occurred_at") @db.Timestamptz(3)

  trip    Trip    @relation(fields: [tripId], references: [id], onDelete: Cascade)
  station Station @relation(fields: [stationId], references: [id])

  @@unique([tripId, type])
  @@map("trip_events")
}

// ---------- Commuter extras ----------

model FavouriteRoute {
  id            String  @id @default(uuid()) @db.Uuid
  userId        String  @map("user_id") @db.Uuid
  originId      String  @map("origin_id") @db.Uuid
  destinationId String  @map("destination_id") @db.Uuid
  label         String?

  user        User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  origin      Station @relation("FavOrigin", fields: [originId], references: [id])
  destination Station @relation("FavDestination", fields: [destinationId], references: [id])

  @@unique([userId, originId, destinationId])
  @@map("favourite_routes")
}

model AutoReloadRule {
  accountId String  @id @map("account_id") @db.Uuid
  userId    String  @map("user_id") @db.Uuid
  enabled   Boolean @default(false)
  threshold Decimal @default(30) @db.Decimal(12, 2)
  amount    Decimal @default(50) @db.Decimal(12, 2)

  account TransportAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)
  user    User             @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("auto_reload_rules")
}

model Notification {
  id        String    @id @default(uuid()) @db.Uuid
  userId    String    @map("user_id") @db.Uuid
  type      String
  title     String
  body      String
  data      Json?
  readAt    DateTime? @map("read_at") @db.Timestamptz(3)
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt(sort: Desc)])
  @@map("notifications")
}

model ServiceAlert {
  id         String    @id @default(uuid()) @db.Uuid
  routeCodes String[]  @map("route_codes")
  title      String
  body       String
  startsAt   DateTime  @map("starts_at") @db.Timestamptz(3)
  endsAt     DateTime? @map("ends_at") @db.Timestamptz(3)

  @@map("service_alerts")
}

model SupportTicket {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  subject   String
  body      String
  status    String   @default("OPEN")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  user      User     @relation(fields: [userId], references: [id])

  @@map("support_tickets")
}

model AuditLog {
  id        BigInt   @id @default(autoincrement())
  actorId   String?  @map("actor_id") @db.Uuid
  action    String
  entity    String
  entityId  String?  @map("entity_id")
  metadata  Json?
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  @@index([entity, entityId])
  @@map("audit_logs")
}

// ---------- Mock transport provider (pretends to be the operator) ----------
// Only MockTransportProvider may read or write these two tables.

model MockOperatorAccount {
  ref     String   @id
  balance Decimal  @default(0) @db.Decimal(12, 2)
  cards   String[]

  movements MockOperatorMovement[]

  @@map("mock_operator_accounts")
}

model MockOperatorMovement {
  id             String   @id @default(uuid()) @db.Uuid
  accountRef     String   @map("account_ref")
  idempotencyKey String   @unique @map("idempotency_key")
  delta          Decimal  @db.Decimal(12, 2)
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  account MockOperatorAccount @relation(fields: [accountRef], references: [ref])

  @@map("mock_operator_movements")
}
```

### Differences from the original plan

| Change | Reason |
|---|---|
| Added `sessions` and `otp_codes` | Needed for logout on all devices and confirmation codes |
| Added `webhook_events` | Stops a repeated payment notification from being processed twice |
| Added `fare_bands` | Fares change every July |
| Added `auto_reload_rules` | Stores the Auto-reload setting |
| Added `mock_operator_accounts` and `mock_operator_movements` | Stand in for the Rea Vaya system |
