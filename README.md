# Rea Vaya Next

A hobby app that reimagines the Rea Vaya commuter app: reload your card from anywhere, plan a journey, and see every trip and receipt in one place.

> **Unofficial fan project.** Not connected to Rea Vaya, the City of Johannesburg or O-CITY. All balances, payments and trips are simulated. No real money moves, and nothing here works at a station gate.

## How it stays free

Two things need contracts I don't have: a payment gateway and the Rea Vaya ticketing system. Both are replaced by simulators that behave like the real thing, including the awkward parts such as declined payments, duplicate notifications and an operator that goes offline.

| Need | What we use | Cost and limits |
|---|---|---|
| Payments | Our own mock gateway | Free |
| Card balances and taps | Our own mock operator | Free |
| Database | Neon free plan, or local PostgreSQL | 1 GB and 100 compute hours a month per project; sleeps after 5 idle minutes |
| Map tiles | OpenFreeMap | No key or sign-up; no uptime guarantee |
| Route and station data | OpenStreetMap | Free with attribution |
| One-time codes | Printed in the API console | Free; no SMS or email service |
| Notifications | In-app list and local notifications | Free; no push server |
| PDF receipts | Made on the phone | Free |
| Android builds | Your own computer, or Expo's cloud | Unlimited locally; 15 Android cloud builds a month |
| API hosting (optional) | Render free plan | Sleeps after 15 idle minutes, then takes about a minute to wake |
| Code and CI | GitHub and GitHub Actions | Free for public repositories |

Limits were checked on 17 December 2026. Nothing in this setup should ask for a bank card.

**The one exception is iPhone.** The code supports iOS, but building it locally needs a Mac, and installing a cloud build on an iPhone needs a paid Apple Developer account. This project targets Android first.

## Tech stack

| Part | Choice |
|---|---|
| Mobile | Expo SDK 58, React Native, TypeScript, Expo Router |
| Styling | NativeWind 4.2.7 with Tailwind CSS 3.4.19 |
| Motion | Reanimated, Gesture Handler |
| Server data / local state | TanStack Query / Zustand |
| Offline storage | Expo SQLite; tokens in Expo SecureStore |
| Maps | mapcn-rn on MapLibre |
| API | NestJS 12, REST |
| Database | PostgreSQL with Prisma 7.10.1 |

## Run this repository

The apps already exist in `backend/` and `mobile/`. From a fresh clone (PowerShell):

```powershell
# 1. API and database
cd backend
npm ci
copy ..\.env.example .env        # keep the backend section; add new secrets of 32+ characters
npx prisma dev -n rea-vaya-next --detach   # local PostgreSQL; or paste a Neon URL into DATABASE_URL
npx prisma migrate deploy
npx prisma db seed                # needs SEED_PASSWORD in .env
npm run start:dev                 # http://localhost:3000/api/v1, docs at http://localhost:3000/docs

# 2. App (second terminal, phone plugged in)
cd mobile
npm ci
adb reverse tcp:3000 tcp:3000
npx expo run:android
```

Sign in as `thandi@example.com` with your `SEED_PASSWORD`, or create an account: the 6-digit email code is printed in the API's console (`OTP_DELIVERY=console`). Spare demo cards to link: `DEMO-CARD-0002` to `DEMO-CARD-0009`.

Tests: `npm test` (unit) and `npm run test:e2e` in `backend/`. Set `DATABASE_TESTS=true` to also run the database tests (every case in PAYMENT_INTEGRATION.md, ownership, sign-in, trips) against a migrated, seeded database.

### What's built

| Stage | In the app |
|---|---|
| 1 | Network data from OpenStreetMap (T1, T2, T3), 2026/27 fares, map with route lines, every screen |
| 2 | Accounts with email codes, sign-in that survives restarts, link demo cards, rename, report lost, card activity |
| 3 | Reloads through the mock checkout, signed webhooks, double-entry ledger, credit retries and refunds, live progress screen |
| 4 | Tap simulator (tap in, tap out, simulate a commute, operator offline switch for admins), trip history with filters and monthly spend, receipts with a map and PDF, journey planner with changes |
| 5 | Offline copies of the main screens, phone notifications, light theme, app lock, vibration, reduced-motion support, CI, API docs at `/docs`, `eas.json` and `render.yaml` for sharing |

## Quick start (Windows PowerShell)

How the project was created from nothing. You don't need this to run the repository.

You need Node.js 22.18 or newer, Git, and Android Studio. Windows commands are shown; they work the same on macOS and Linux unless noted.

### 1. Create the repository

```powershell
mkdir rea-vaya-next
cd rea-vaya-next
git init
```

Run `git init` **before** creating the apps. Otherwise `create-expo-app` makes a second Git repository inside `mobile/`, and your mobile code won't be tracked properly.

Copy this README, `.env.example`, `.gitignore` and the `docs` folder into it.

### 2. Create the API

```powershell
npx @nestjs/cli@12 new backend --package-manager npm --skip-git
cd backend
npm install @nestjs/config @nestjs/swagger @nestjs/jwt @nestjs/throttler @nestjs/schedule
npm install class-validator class-transformer argon2 helmet
npm install @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 dotenv
npm install -D prisma@7.10.1 tsx
```

Pin Prisma exactly as shown. On 17 December 2026, a plain `npm install prisma` fetched an 8.0 release candidate while `@prisma/client` was still on 7.10.1, and the two must match.

### 3. Set up the database

1. Create a free project at [neon.com](https://neon.com) and copy its connection string.
2. Create `backend/.env` from the **backend** section of `.env.example` and paste the string into `DATABASE_URL`.
3. Follow [docs/DATABASE.md](docs/DATABASE.md) to add the schema, then run the first migration.

```powershell
npm run start:dev
```

The API runs at `http://localhost:3000/api/v1`, with Swagger at `http://localhost:3000/docs` once you have added the setup in [docs/API.md](docs/API.md).

### 4. Create the mobile app

From the repository root:

```powershell
npx create-expo-app@latest mobile --template tabs
cd mobile
npx expo install expo-dev-client expo-secure-store expo-sqlite expo-notifications expo-local-authentication expo-location expo-haptics expo-linear-gradient expo-print expo-sharing react-native-gesture-handler react-native-svg
npm install nativewind@4.2.7 zustand @tanstack/react-query lucide-react-native @expo-google-fonts/inter
npm install -D tailwindcss@3.4.19
```

Use Tailwind 3, not 4. The stable NativeWind release doesn't support Tailwind 4.

Add the styling files from [docs/DESIGN.md](docs/DESIGN.md#setup), then the map:

```powershell
npx mapcn-rn init
```

Choose **MapLibre** as the renderer and **Custom** as the provider, and use this style address:

```text
https://tiles.openfreemap.org/styles/dark
```

Don't choose CARTO. The mapcn-rn page says it needs no key, but CARTO now puts an "API key required" watermark on maps without one. The key is free if you ever want their style.

### 5. Run it on your phone

Turn on USB debugging, plug the phone in, then:

```powershell
adb reverse tcp:3000 tcp:3000
npx expo run:android
```

`adb reverse` lets the phone reach the API on your computer through `localhost`. Run it again if you unplug the phone.

**Expo Go won't work**, because the map uses native code. `expo run:android` builds your own development app instead. After the first build, `npx expo start` is enough unless you add another native package.

## Documentation

| File | What it covers |
|---|---|
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | Features, simulation rules, build order, definition of done |
| [DESIGN.md](docs/DESIGN.md) | Colours, type, components and each screen, taken from the HTML mockup |
| [DATABASE.md](docs/DATABASE.md) | Prisma schema, ledger rules, seed data |
| [API.md](docs/API.md) | Every endpoint, with errors and examples |
| [PAYMENT_INTEGRATION.md](docs/PAYMENT_INTEGRATION.md) | The mock gateway and the reload flow |
| [SECURITY.md](docs/SECURITY.md) | Sign-in, access rules, privacy |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Free hosting, CI and sharing an APK |

## Before you push to GitHub

The original HTML mockup contains a real name, phone number, card number and transaction ID. Replace them with the demo values in [DATABASE.md](docs/DATABASE.md#seed-data) before the mockup goes into a public repository. Leave the app screenshots out too. Deleting a file later doesn't remove it from Git history.

## Credits

Map data © OpenStreetMap contributors. Map style by OpenFreeMap © OpenMapTiles.
