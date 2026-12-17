# Deployment

You can build and enjoy the whole project on your own computer. Host it only when you want to use the app away from home or share it.

## Free setup

| Part | Where | Watch out for |
|---|---|---|
| Database | Neon | 1 GB and 100 compute hours a month per project |
| API | Render free web service | Sleeps after 15 minutes, about a minute to wake, 750 hours a month |
| Android app | APK built locally or on Expo | 15 Android cloud builds a month |
| CI | GitHub Actions | Free for public repositories |

Don't use Render's free PostgreSQL. It expires after 30 days.

Don't add a service that pings the API to keep it awake. It uses up free hours and can keep the database awake too. Show "Waking the demo server. This can take a minute" instead.

## Database

1. In Neon, create a **production** branch and a **development** branch.
2. Use the development address on your computer and the production one on Render.
3. Use Neon's direct address (without `-pooler` in its name) for migrations.

## API on Render

1. Push the repository to GitHub.
2. In Render, create a **Web Service** from it and choose the **Free** plan.
3. Use these settings:

   | Setting | Value |
   |---|---|
   | Root directory | `backend` |
   | Build command | `npm ci --include=dev && npx prisma generate && npm run build` |
   | Start command | `npx prisma migrate deploy && npm run start:prod` |
   | Health check path | `/api/v1/health` |
   | `NODE_VERSION` | `22` |

4. Add the backend variables from `.env.example`, with **new** secrets. Set `PUBLIC_API_URL` to your `https://...onrender.com` address.
5. Don't set `PORT`. Render does that.

Migrations run in the start command because it needs no extra service. That's fine with one instance.

Seed it once from your computer by temporarily pointing `DATABASE_URL` at the production branch, running `npx prisma db seed`, then switching back.

**Never use `prisma migrate dev` or `migrate reset` on the production branch.** Both can erase data.

## Android app

Set `EXPO_PUBLIC_API_URL` to the Render address first. A release build needs `https`, so `localhost` won't work.

### Option A: your own computer

```powershell
cd mobile
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleRelease
```

The APK lands in `android/app/build/outputs/apk/release/`. There's no monthly limit. Expo's template signs it with a debug key, which is fine for sharing with friends but not for a store.

### Option B: Expo's cloud

Useful if Android Studio is too heavy for your computer.

Add this to `mobile/eas.json`:

```json
{
  "build": {
    "development": { "developmentClient": true, "distribution": "internal" },
    "preview": {
      "distribution": "internal",
      "android": { "buildType": "apk" },
      "env": { "EXPO_PUBLIC_API_URL": "https://YOUR-API.onrender.com/api/v1" }
    }
  }
}
```

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

You get a link and QR code to install it. Use the `development` profile for day-to-day work and rebuild only when you add a native package, so 15 builds a month is plenty.

## App stores

Not planned. Both stores charge for developer accounts, and an app using the Rea Vaya name without permission could be rejected or taken down. To publish something one day, choose your own name, icon and branding first.

## Continuous integration

`.github/workflows/ci.yml`:

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  backend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: test
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s
          --health-retries 10
    env:
      DATABASE_URL: postgresql://postgres:postgres@localhost:5432/test
      JWT_ACCESS_SECRET: ci-only-secret-ci-only-secret-ci-only
      MOCK_GATEWAY_SECRET: ci-only-gateway-ci-only-gateway-ci-only
      PAYMENT_PROVIDER: mock
      TRANSPORT_PROVIDER: mock
      SIMULATOR_ENABLED: 'true'
      OTP_DELIVERY: console
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - run: npx prisma generate
      - run: npx prisma migrate deploy
      - run: npm run build
      - run: npm test
      - run: npm run test:e2e

  mobile:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: mobile
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: mobile/package-lock.json
      - run: npm ci
      - run: npx tsc --noEmit
      - run: npx expo export --platform android
```

Run the payment tests against real PostgreSQL, as above. The duplicate protection depends on database locks and unique rules, which a fake database won't check.

## Troubleshooting

| Problem | Fix |
|---|---|
| Phone can't reach the API | Run `adb reverse tcp:3000 tcp:3000` again |
| "Incompatible with Expo Go" or a missing native module | Use the development app from `npx expo run:android` |
| Map says "API key required" | You're on CARTO. Switch to the OpenFreeMap address |
| Map is blank | Open the style address in a browser. OpenFreeMap has no uptime guarantee |
| "NativeWind only supports Tailwind CSS v3" | `npm install -D tailwindcss@3.4.19` |
| Styles missing | `npx expo start --clear` |
| Prisma versions don't match | Set `prisma`, `@prisma/client` and `@prisma/adapter-pg` to 7.10.1 |
| Prisma rejects `url` in `schema.prisma` | Version 7 wants it in `prisma.config.ts` |
| First request is very slow | Render and Neon are waking up |
| `mobile` shows as a single entry on GitHub | It has its own Git repository. Delete `mobile/.git`, run `git rm --cached mobile`, then add it again |
