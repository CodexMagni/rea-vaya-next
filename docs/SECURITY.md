# Security and privacy

No real money is at risk, but people may reuse a real email and password, so treat accounts seriously.

## Keep real data out

1. No real card numbers, phone numbers or bank details anywhere: code, seed data, screenshots, tests or logs.
2. Card linking accepts only `DEMO-` references.
3. The app never asks for bank card details, a CVV, a PIN or a bank login.
4. Collect only a name, an email and a password. Version 1 doesn't need a phone number.
5. Every simulated screen carries the Demo label.

**Do this first:** the HTML mockup contains real personal details, as noted in the [README](../README.md#before-you-push-to-github). Clean it before your first public commit.

## Sign-in

| Item | Rule |
|---|---|
| Passwords | At least 10 characters, hashed with Argon2id |
| Confirmation codes | 6 digits, stored hashed, valid 10 minutes, 5 attempts |
| Access token | 15 minutes, kept in memory |
| Refresh token | 30 days, random, replaced on each use, kept in SecureStore |
| In the database | Only a hash of the refresh token |
| Reused refresh token | End all of that user's sessions, because it may be stolen |
| Wrong email or wrong password | The same message for both |
| Password reset | Ends all sessions |
| App lock | Optional fingerprint or face unlock on the phone |

If two requests refresh at once, the second looks like a stolen token. Make the app send one refresh and have other requests wait for it.

### Codes without an SMS service

With `OTP_DELIVERY=console`, codes appear in the API terminal. On a hosted demo they appear in Render's logs, so only you can confirm new accounts. That's a useful limit for a hobby project.

Never return the code in an API response, not even in development. That kind of shortcut tends to get shipped.

## Access

- Every query for personal data includes the signed-in user's ID.
- Other people's records return `404`.
- Admin endpoints check the role on the server.
- The mobile app has no database access and no secrets. Anything starting with `EXPO_PUBLIC_` can be read by anyone with the APK.

## Rate limits

| Endpoint | Limit |
|---|---|
| Login | 5 a minute per email and IP address |
| Register, forgot password | 5 an hour per IP address |
| Resend code | 1 a minute |
| Start a reload | 10 a minute per user |
| Everything else | 100 a minute |

Keep the counts in memory. With one API instance there's no need for Redis. On Render, set Nest's `trust proxy` option, or every visitor will appear to share one address.

## Payment checks

The full list is in [PAYMENT_INTEGRATION.md](PAYMENT_INTEGRATION.md). In short: check signatures on the raw body, refuse old messages, process each event once, compare amounts, and never trust the app to say it paid.

At startup, the API must refuse to run if:

- a required secret is missing or shorter than 32 characters;
- the simulator is on while either provider isn't `mock`.

## Logs

Never log passwords, codes, tokens, full request bodies or connection strings. The one exception is the confirmation code when `OTP_DELIVERY=console`.

Record these in `audit_logs`: sign-in, password change, card linked, card blocked, refunds, rejected payment notifications and admin actions.

## On the phone

| Data | Where |
|---|---|
| Refresh token | SecureStore |
| Saved balance, trips, stations | SQLite |
| Payment details | Nowhere |

Clear both on logout. Always show when saved data was last updated, and never allow a reload while offline.

## Privacy (POPIA)

South Africa's privacy law, POPIA, has an exemption for purely personal activity. Once other people sign up, don't rely on it. This isn't legal advice, but these habits cover the basics:

- Say what you collect and why, on one short screen.
- Let people delete their account in the app.
- On deletion, remove the profile, sessions, saved methods, favourites and notifications. Replace the email with a random value so the ledger stays complete but no longer points to a person.
- Neon and Render host outside South Africa, so say so.

## Before sharing the app

- [ ] No secrets or personal data in the repository or its history
- [ ] GitHub secret scanning and Dependabot turned on (free)
- [ ] `npm audit` reviewed
- [ ] User A can't open User B's card, trip or reload (automated test)
- [ ] Every payment test passes
- [ ] Demo labels visible on the card, checkout, live buses and receipts
