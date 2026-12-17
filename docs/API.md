# API

REST, JSON, served under `/api/v1`. Swagger at `/docs` is the live reference, and this file is the plan to build from.

## Conventions

| Topic | Rule |
|---|---|
| Sign-in | `Authorization: Bearer <access token>` on everything not marked Public |
| Money | Text with two decimals plus currency: `{ "amount": "22.65", "currency": "ZAR" }` |
| Time | ISO 8601 in UTC: `"2026-10-28T05:59:52Z"` |
| IDs | UUID |
| Lists | `?limit=20&cursor=...`, returning `{ "items": [], "nextCursor": null }` |
| Ownership | Asking for someone else's record returns `404`, never `403`, so IDs can't be probed |
| Simulated data | Responses include `"simulated": true` |

### Errors

Every error has the same shape. The app uses `code` to choose what to say, and never shows `message` to the user.

```json
{
  "code": "BALANCE_TOO_LOW",
  "message": "At least R30.00 is needed to tap in",
  "fields": {},
  "requestId": "b0c7..."
}
```

| Status | Codes |
|---|---|
| 400 | `VALIDATION_FAILED` (see `fields`) |
| 401 | `NOT_SIGNED_IN`, `WRONG_CREDENTIALS`, `SESSION_EXPIRED`, `INVALID_SIGNATURE` (webhooks) |
| 403 | `EMAIL_NOT_CONFIRMED` |
| 404 | `NOT_FOUND`, `SIMULATOR_DISABLED` |
| 409 | `CARD_ALREADY_LINKED`, `TRIP_ALREADY_OPEN`, `NO_OPEN_TRIP`, `IDEMPOTENCY_KEY_REUSED` |
| 422 | `BALANCE_TOO_LOW`, `CARD_BLOCKED`, `SAME_STATION`, `NO_ROUTE_FOUND`, `CODE_INVALID` (wrong or expired email code) |
| 429 | `TOO_MANY_REQUESTS` |
| 500 | `INTERNAL_ERROR` |
| 503 | `OPERATOR_OFFLINE` |

## Swagger and validation setup

In `backend/src/main.ts`:

```ts
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody is needed to check webhook signatures.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.use(helmet());
  app.setGlobalPrefix('api/v1', { exclude: ['mock-gateway/*path'] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const config = new DocumentBuilder()
    .setTitle('Rea Vaya Next (unofficial demo)')
    .setVersion('1')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));

  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
void bootstrap();
```

If your Nest project uses ES modules, add `.js` to the end of local imports.

## Endpoints

### Auth

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Public. Create an account and issue a code |
| POST | `/auth/verify-otp` | Public. Confirm the code and return tokens |
| POST | `/auth/resend-otp` | Public. New code, at most one a minute |
| POST | `/auth/login` | Public. Return tokens |
| POST | `/auth/refresh` | Public. Swap a refresh token for new tokens |
| POST | `/auth/forgot-password` | Public. Always answers the same, whether or not the email exists |
| POST | `/auth/reset-password` | Public. Code plus new password; ends all sessions |
| POST | `/auth/logout` | End this session |
| POST | `/auth/logout-all` | End every session |

In development the code appears in the API terminal. It's never included in the response.

```json
// POST /auth/login
{ "email": "thandi@example.com", "password": "...", "deviceName": "Pixel 8" }

// 200
{ "accessToken": "...", "refreshToken": "...", "expiresInSeconds": 900 }
```

### Profile

| Method | Path | Purpose |
|---|---|---|
| GET | `/users/me` | Name, email, theme |
| PATCH | `/users/me` | Change name or theme |
| DELETE | `/users/me` | Delete the account (see SECURITY.md) |

### Home

| Method | Path | Purpose |
|---|---|---|
| GET | `/dashboard` | Cards, balances, latest trip, unread count and current alert in one request |

One request keeps Home quick when the free API is waking up, and gives offline mode one thing to save.

### Cards and accounts

| Method | Path | Purpose |
|---|---|---|
| GET | `/cards` | My cards |
| POST | `/cards/link` | Link a demo card: `{ "reference": "DEMO-CARD-0002" }` |
| GET | `/cards/:id` | One card |
| PATCH | `/cards/:id` | Rename |
| POST | `/cards/:id/report-lost` | Block it |
| GET | `/cards/:id/operations` | Payments, tap-ins and tap-outs |
| GET | `/accounts` | My accounts and balances |
| POST | `/accounts/:id/refresh` | Ask the operator for the current balance |

Only references starting with `DEMO-` are accepted. If someone types a real 16-digit card number, reject it without storing or logging it.

A balance always has its time attached:

```json
{
  "id": "6f0a...",
  "last4": "0001",
  "nickname": "Work card",
  "status": "ACTIVE",
  "balance": { "amount": "22.65", "currency": "ZAR", "asOf": "2026-10-28T06:56:45Z" },
  "canTravel": false,
  "simulated": true
}
```

### Reload

| Method | Path | Purpose |
|---|---|---|
| GET | `/payment-methods` | Methods to show on the Reload screen |
| POST | `/topups` | Start a reload |
| GET | `/topups` | Reload history |
| GET | `/topups/:id` | Current status |
| POST | `/webhooks/mock` | Public, but signed. Called by the mock gateway |

```json
// POST /topups
// Idempotency-Key: 2f1c8a52-...
{ "accountId": "a91e...", "amount": "50.00", "method": "Instant EFT (demo)" }

// 201
{
  "id": "0d77...",
  "status": "AWAITING_PAYMENT",
  "amount": "50.00",
  "currency": "ZAR",
  "checkoutUrl": "http://localhost:3000/mock-gateway/checkout/mg_83hf...",
  "expiresAt": "2026-10-28T06:30:00Z"
}
```

The app creates one `Idempotency-Key` when the Reload screen opens and reuses it on retries. The same key with the same details returns the existing reload. The same key with different details returns `409`.

The flow and statuses are in [PAYMENT_INTEGRATION.md](PAYMENT_INTEGRATION.md).

### Trips

| Method | Path | Purpose |
|---|---|---|
| GET | `/trips` | Filters: `from`, `to`, `cardId`, `period`, `sort=newest\|oldest` |
| GET | `/trips/last` | Show last trip |
| GET | `/trips/:id` | Full receipt |
| GET | `/trips/summary` | Spending by week or month (later) |

### Network and planner

| Method | Path | Purpose |
|---|---|---|
| GET | `/stations` | Public. All stations. `?near=lat,lng` sorts by distance |
| GET | `/routes` | Public. All routes |
| GET | `/routes/:code` | Public. Stations in order, plus the line to draw |
| GET | `/fares` | Public. Current fare bands |
| POST | `/journeys/plan` | Public. Up to three options |
| GET | `/buses/live` | Public. Simulated positions (later) |

`/stations` and `/routes` rarely change. Return an `ETag` so the app can keep its saved copy.

```json
// POST /journeys/plan
{ "originId": "...", "destinationId": "...", "departAt": "2026-10-28T05:59:00Z" }

// 200 (example values)
{
  "options": [
    {
      "label": "FASTEST",
      "estimatedMinutes": 41,
      "distanceKm": 17.2,
      "fare": { "amount": "19.50", "currency": "ZAR", "period": "PEAK" },
      "legs": [
        { "route": "T1", "from": "...", "to": "...", "stops": 9, "estimatedMinutes": 30 },
        { "route": "C3", "from": "...", "to": "...", "stops": 3, "estimatedMinutes": 11 }
      ]
    }
  ]
}
```

### Notifications and extras

| Method | Path | Purpose |
|---|---|---|
| GET | `/notifications` | Newest first |
| POST | `/notifications/read-all` | Mark as read |
| GET, POST | `/favourites` | Saved journeys (later) |
| DELETE | `/favourites/:id` | Remove one (later) |
| GET | `/service-alerts` | Public. Current alerts (later) |
| PUT | `/accounts/:id/auto-reload` | `{ enabled, threshold, amount }` (later) |
| POST | `/support-tickets` | Contact us |

The app checks for new notifications when it opens and while a reload is in progress, then shows a local notification. Being notified while the app is closed would need push messaging, which also has a free option (Firebase), but version 1 doesn't need it.

### Simulator

These exist only when `SIMULATOR_ENABLED=true`. They need a signed-in user and only affect that user's own cards, except where noted.

| Method | Path | Purpose |
|---|---|---|
| POST | `/simulator/tap-in` | `{ cardId, stationId, at? }` |
| POST | `/simulator/tap-out` | `{ cardId, stationId, at? }` |
| POST | `/simulator/commute` | Tap in and out in one go |
| PUT | `/simulator/operator` | `{ "online": false }`. Affects everyone, so admin only |

`at` lets you test peak and off-peak without waiting. Limit it to the last 30 days, and never the future.

### Health

`GET /health` is public and returns `200` when the API is up. Don't query the database in it, or every check will wake Neon and use up free hours.
