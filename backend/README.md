# Rea Vaya Next API

NestJS 12 (ES modules, Vitest) with PostgreSQL through Prisma 7.10.1. The plan is in [../docs/API.md](../docs/API.md) and [../docs/DATABASE.md](../docs/DATABASE.md).

## Commands

| Command | What it does |
|---|---|
| `npm run start:dev` | API at `http://localhost:3000/api/v1`, Swagger at `/docs` |
| `npx prisma migrate deploy` | Apply migrations (safe on any database) |
| `npx prisma migrate dev --name <change>` | Create a new migration (development branch only) |
| `npx prisma generate` | Regenerate the client into `src/generated/prisma` |
| `npx prisma db seed` | Demo data; needs `SEED_PASSWORD` in `.env` |
| `npm test` | Unit tests |
| `npm run test:e2e` | Boots the app; needs no database |

## A database without installing PostgreSQL

Neon is the plan (see the root README). For offline work, Prisma can run a local Postgres for you:

```powershell
npx prisma dev -n rea-vaya-next --detach   # prints a postgres://... address
npx prisma dev ls                          # shows it again
```

Put that address in `DATABASE_URL`, then `npx prisma migrate deploy` and `npx prisma db seed`. Stop it with `npx prisma dev stop rea-vaya-next`.

## Layout

| Path | Contents |
|---|---|
| `prisma/schema.prisma` | The 28 models from DATABASE.md |
| `prisma/migrations/` | First migration, ending with the ledger rules (append only, double entry, one open trip per card) |
| `prisma/data/` | Stations and routes T1, T2, T3 from OpenStreetMap; regenerate with `prisma/scripts/osm-to-json.mjs` |
| `prisma/seed.ts` | Demo user, cards, R42.15 opening balance and one R19.50 trip, written through the same code the app uses |
| `src/fares/` | Fare bands and peak rules |
| `src/ledger/` | Double-entry posting |
| `src/cards/mock-operator.ts` | The pretend operator. The only code that touches `mock_operator_*` |
| `src/trips/` | Tap in and tap out |
| `src/network/` | `GET /stations`, `/routes`, `/routes/:code`, `/fares` |

The domain code is plain functions that take a Prisma client or transaction, because the seed runs under `tsx`, which can't do Nest's dependency injection.

C3 isn't mapped in OpenStreetMap yet and C2 has only two stops there, so the seed starts with the three trunk routes. Library Gardens, Westgate and Constitution Hill are the interchanges.
