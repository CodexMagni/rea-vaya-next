# Payments

There's no real gateway, so the API includes a fake one. It behaves like a separate company: it has its own checkout page and reports results through signed notifications. The rest of the code can't tell the difference, which makes it good practice for the real thing.

## Two separate jobs

A reload has two halves that can fail separately:

1. **Payment.** The gateway takes the money.
2. **Credit.** The transport operator adds it to the card.

Each half has its own interface and its own simulator.

```ts
// backend/src/payments/payment-provider.ts
export interface PaymentProvider {
  readonly name: 'MOCK' | 'PAYFAST' | 'OZOW';

  createCheckout(input: {
    topupId: string;
    amount: string; // "50.00"
    currency: 'ZAR';
    returnUrl: string;
  }): Promise<{ gatewayRef: string; checkoutUrl: string }>;

  // Throws if the signature is wrong or the message is too old.
  readWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<{
    eventId: string;
    gatewayRef: string;
    status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
    amount: string;
    currency: string;
  }>;

  refund(gatewayRef: string, idempotencyKey: string): Promise<void>;
}

// backend/src/cards/transport-provider.ts
export interface TransportProvider {
  findCard(reference: string): Promise<{ accountRef: string; last4: string } | null>;
  getBalance(accountRef: string): Promise<{ amount: string; asOf: Date }>;

  // Calling either of these twice with the same key must change the balance once.
  credit(accountRef: string, amount: string, idempotencyKey: string): Promise<{ creditRef: string }>;
  debit(accountRef: string, amount: string, idempotencyKey: string): Promise<{ debitRef: string }>;
}
```

## The flow

```mermaid
sequenceDiagram
  participant App
  participant API
  participant Gateway as Mock gateway
  participant Operator as Mock operator

  App->>API: POST /topups (Idempotency-Key)
  API->>Gateway: Create checkout
  API-->>App: checkoutUrl
  App->>Gateway: Opens checkout page
  App->>Gateway: Taps Approve
  Gateway->>API: Signed notification
  API->>API: Check signature, amount, duplicates
  API->>API: Record payment, status PAID_CREDIT_PENDING
  API-->>Gateway: 200 OK
  API->>Operator: Credit card (same key on every retry)
  Operator-->>API: Confirmed
  API->>API: Record credit, status COMPLETED
  App->>API: GET /topups/:id
  API-->>App: COMPLETED and new balance
```

**The main rule:** coming back from the checkout page proves nothing. Only a valid signed notification means paid, and only the operator's confirmation means the card has the money.

## Statuses

```mermaid
stateDiagram-v2
  [*] --> AWAITING_PAYMENT
  AWAITING_PAYMENT --> PAID_CREDIT_PENDING: payment confirmed
  AWAITING_PAYMENT --> FAILED: declined
  AWAITING_PAYMENT --> CANCELLED: user cancelled
  AWAITING_PAYMENT --> EXPIRED: 30 minutes passed
  EXPIRED --> PAID_CREDIT_PENDING: late payment confirmed
  PAID_CREDIT_PENDING --> COMPLETED: operator confirmed
  PAID_CREDIT_PENDING --> REFUNDED: could not be credited
```

| Status | What the app says |
|---|---|
| `AWAITING_PAYMENT` | Waiting for payment |
| `PAID_CREDIT_PENDING` | Payment received. Adding it to your card |
| `COMPLETED` | R50.00 added. Ready to travel |
| `FAILED` | Payment declined. You haven't been charged |
| `CANCELLED` | Reload cancelled |
| `EXPIRED` | This reload timed out. Start a new one |
| `REFUNDED` | We couldn't add this to your card, so we refunded it |

A payment can arrive after a reload expires. Accept it, because the money was taken.

## Handling a notification

Do these in order:

1. **Check the signature** on the raw body, before reading anything else. If it's wrong, return `401` and stop.
2. Start a database transaction.
3. **Save the event** in `webhook_events`. If that event already exists, return `200` and stop.
4. Find the payment by `gatewayRef` and lock its reload row (`SELECT ... FOR UPDATE`).
5. **Compare the amount and currency** with what we asked for. If they differ, change nothing, write an audit log entry and return `200`.
6. Check that the current status allows the change. If not, keep the event and change nothing else.
7. Update the statuses. For a successful payment, write the "payment received" ledger entries.
8. Commit and return `200`.
9. **After** the commit, credit the card.

If steps 2 to 8 throw an error, everything rolls back, including the saved event. The gateway gets a `500` and can safely try again.

Never call the operator inside the database transaction. If the operator is slow, the transaction holds its locks the whole time.

### Signature

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE_SECONDS = 300;

export function sign(rawBody: string, timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export function isValidSignature(
  rawBody: string,
  timestamp: string,
  signature: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const age = Math.abs(nowSeconds - Number(timestamp));
  if (!Number.isFinite(age) || age > MAX_AGE_SECONDS) return false;

  const expected = Buffer.from(sign(rawBody, timestamp, secret), 'hex');
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
```

The mock gateway sends `x-mock-timestamp` and `x-mock-signature` headers. Sign each retry again with a new timestamp, but keep the same `eventId`.

## Adding money to the card

Use the reload's ID as the operator's idempotency key on every attempt. If the first attempt worked but the reply got lost, trying again won't add the money twice.

| Attempt | Wait |
|---|---|
| 1 | Immediately |
| 2 | 30 seconds |
| 3 | 2 minutes |
| 4 | 10 minutes |
| 5 | 1 hour |

After five failures, first check whether the operator already has a movement with that key. If it does, mark the reload completed. If it doesn't, refund it.

A scheduled job picks up retries every 30 seconds. Free hosting sleeps when idle and stops the job, so also run it when the API starts and whenever someone opens a pending reload.

## The mock checkout page

A small web page served by the API at `/mock-gateway/checkout/:ref`. Use the app's dark colours, with a banner that says **"Demo checkout. No real money."**

It must not copy the look, logo or name of PayFast, Ozow or any bank, and must never ask for card details or a bank login.

| Button | What it tests |
|---|---|
| Approve | Normal success |
| Decline | Failed payment |
| Cancel | User changes their mind |
| Approve, notify twice | Duplicate protection |
| Approve, notify in 30 seconds | App shows pending, then updates |
| Approve with the wrong amount | Amount check |
| Approve with a bad signature | Signature check |
| Close without paying | Expiry |

Open it with `expo-web-browser` and return to the app through `reavayanext://reload/<id>`. Set `"scheme": "reavayanext"` in `app.json`.

When the app returns, check `GET /topups/:id` every 2 seconds for 30 seconds, then every 10 seconds while the screen is open.

## Payment methods on the Reload screen

The mockup lists PayFast, Ozow, PayShap, Capitec Pay, Visa / Mastercard and vouchers. Keep the rows so the design holds up, but:

- Put them under **Simulated payment methods**.
- Send all of them to the same mock checkout.
- Keep the letter tiles from the mockup. Don't add company logos.

If you ever publish the app more widely, switch to neutral names such as "Instant EFT (demo)".

## Tests to pass

| Test | Expected result |
|---|---|
| Approve R50 | Balance up R50, four ledger rows, `COMPLETED` |
| Decline | Balance unchanged, no ledger rows |
| Same notification twice | Balance up once |
| Two copies at the same moment | Balance up once |
| Wrong amount | Nothing changes, audit entry written |
| Bad signature | `401`, nothing saved |
| Notification over 5 minutes old | `401` |
| Operator offline, then back | `PAID_CREDIT_PENDING`, then `COMPLETED`, credited once |
| Operator credits but the reply is lost | Credited once after the retry |
| Five failed attempts | `REFUNDED`, and `RELOAD_SUSPENSE` is zero |
| Payment arrives after expiry | `COMPLETED` |
| Pay pressed twice quickly | One reload |
| R9.99, R2,000.01, R10.001, text | `400` |
| Return to the app without paying | Still `AWAITING_PAYMENT` |

## Optional: PayFast sandbox

PayFast has a [sandbox](https://sandbox.payfast.co.za) with test money. Guides for it describe signing up with just an email address, so you may not need a merchant account to try it. It's a good stage 6 project once the mock flow passes every test.

To add it:

1. Write a `PayFastProvider` that implements `PaymentProvider`. Nothing else should need changing.
2. Follow PayFast's own [developer documentation](https://developers.payfast.co.za) for signatures. They work differently from the mock.
3. Give it a public address for notifications. The free Render API works; `localhost` doesn't.
4. Use sandbox credentials only, and make the API refuse to start with a live PayFast address.

Going live would be a different project. It needs a merchant account, and above all permission from Rea Vaya to add money to real cards.
