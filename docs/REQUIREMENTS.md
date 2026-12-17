# Requirements

What the app does, how the simulation behaves, and the order to build it in.

## Goal

Build a polished commuter app that covers what the current Rea Vaya app does and adds the thing it lacks: reloading a card without going to a station. It's a hobby project, so every outside service is either free or simulated.

## What's real and what's simulated

| Real | Simulated |
|---|---|
| Sign-up, login and sessions | Payment gateway |
| Database, ledger and receipts | Transport card balances |
| Journey planning over route data | Tap in and tap out |
| Published 2026/27 fares | Bus positions and arrival times |
| Map and location | Low-balance and reload alerts (created by our own API) |

The app shows a small **Demo** label on the transport card, the checkout page, live bus markers and every receipt. Simulated data must never look official.

## Who uses it

Version 1 has one role: the commuter. The database already has roles for admin, finance, operator and support, but their web dashboard comes later. Until then, `npx prisma studio` is a free way to view and edit data.

## Features

**Must** means version 1. **Later** means after version 1 works from start to finish.

### Carried over from the current app

| Feature | Details | Priority |
|---|---|---|
| Balance | Shown on Home, card and account screens, with the time it was last updated | Must |
| My cards | Link a demo card, rename it, hide or show the number, see its status | Must |
| Card operations | Payment, tap-in and tap-out entries for one card | Must |
| Change account | Move a card to another account owned by the same person | Later |
| Accounts | List accounts and balances | Must |
| Trip history | Grouped by date, with filter and sort | Must |
| Trip statistics | Spending by week and month | Later |
| Trip receipt | All the fields listed below | Must |
| Show last trip | One tap from Home | Must |
| Route map | Stations, route lines, zoom, current location | Must |
| Journey planning | From, to, and the best options | Must |
| Card QR code | Labelled "Demo, not valid for travel" | Must |
| Contact us, settings, log out | In the Account tab | Must |

The current app also has a **Store** menu item. It's left out because its contents weren't in the reference screenshots.

### New

| Feature | Details | Priority |
|---|---|---|
| Reload anywhere | R20, R50, R100, R200, R500 or a custom amount from R10 to R2,000 | Must |
| Reload tracking | Pending, paid, completed, failed, cancelled, refunded | Must |
| Low-balance alert | Sent when the balance falls below R30 | Must |
| Offline mode | Last known balance, recent trips and stations, each with its update time | Must |
| PDF receipts | Made on the phone and opened in the share sheet | Must |
| Fare estimate | Shown before travelling | Must |
| Light theme | Dark is the default | Must |
| Favourite routes | Save a from-and-to pair | Later |
| Auto-reload | Simulated top-up below a chosen balance | Later |
| Service alerts | Created in the database, shown in the app | Later |
| Simulated live buses | Markers moving along route lines | Later |
| Travel budget | Monthly limit with progress | Later |

### Receipt fields

Reference, action, status, travel time, transaction time, from, to, merchant, device number, fare band and period, amount, currency, card (last four digits), card type, account (last four digits), and a map of the journey.

### Not planned

- Real payments or real card balances.
- Reading, scanning or connecting to real Rea Vaya cards.
- A QR code or NFC pass that claims to work at a station.
- Publishing under the Rea Vaya name or logo.

## Simulation rules

### Fares

These are the [published fares](https://reavaya.org.za/fares/) for 1 July 2026 to 30 June 2027. Store them in `fare_bands` so next year's change is a data update, not a code change.

| Distance | Peak | Off-peak |
|---|---:|---:|
| Up to 5 km | R11.50 | R10.00 |
| Over 5 to 10 km | R14.50 | R13.00 |
| Over 10 to 15 km | R17.00 | R15.00 |
| Over 15 to 25 km | R19.50 | R17.50 |
| Over 25 to 35 km | R21.50 | R19.50 |
| Over 35 to 45 km | R22.50 | R20.50 |
| Over 45 km | R28.50 | R26.50 |

Off-peak is often described as 10% off, but the published amounts don't work out to exactly 10%. Use the table and never calculate the discount.

**Minimum balance.** Rea Vaya asks for at least R30 on the card to travel. The simulator refuses a tap-in below R30. Since the highest fare is R28.50, this also means a trip can never push the balance below zero.

The mockup's R22.65 balance is under this minimum, so Home should show "Reload to travel" in that state.

### Peak times

| Day | Off-peak | Peak |
|---|---|---|
| Monday to Friday | 08:30 to 14:49 | All other operating hours |
| Saturday and Sunday | None | All day |

The weekday window comes from the [operating routes page](https://reavaya.org.za/rea-vaya-operating-routes/), which looks out of date in places. The weekend rule is an **assumption**: no published rule was found, but the Saturday trips in the reference screenshots cost R17.00, an amount that only appears in the peak column. Keep both rules in configuration.

The tap-in time decides the period.

```ts
type Period = 'PEAK' | 'OFF_PEAK';

// Cents, so the arithmetic is exact. Rea Vaya 2026/27 fares.
const BANDS = [
  { maxKm: 5, peak: 1150, offPeak: 1000 },
  { maxKm: 10, peak: 1450, offPeak: 1300 },
  { maxKm: 15, peak: 1700, offPeak: 1500 },
  { maxKm: 25, peak: 1950, offPeak: 1750 },
  { maxKm: 35, peak: 2150, offPeak: 1950 },
  { maxKm: 45, peak: 2250, offPeak: 2050 },
  { maxKm: Infinity, peak: 2850, offPeak: 2650 },
];

// South Africa is UTC+2 all year, with no daylight saving.
export function farePeriod(tapIn: Date): Period {
  const local = new Date(tapIn.getTime() + 2 * 60 * 60 * 1000);
  const day = local.getUTCDay();
  if (day === 0 || day === 6) return 'PEAK'; // assumption, see above
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minutes >= 8 * 60 + 30 && minutes < 14 * 60 + 50 ? 'OFF_PEAK' : 'PEAK';
}

export function fareCents(km: number, tapIn: Date): number {
  const band = BANDS.find((b) => km <= b.maxKm)!;
  return farePeriod(tapIn) === 'PEAK' ? band.peak : band.offPeak;
}
```

Start with the constant above, then load the bands from the database once seeding works.

### Taps

1. **Tap in** opens a trip. It's refused if the card is blocked, already on a trip, or below R30.
2. **Tap out** works out the distance, charges the fare, writes the ledger entries and creates the receipt.
3. **No tap out within 3 hours** closes the trip as `MISSING_TAP_OUT` and charges the highest fare for that period. This is our own rule, chosen to make the case visible in the app.
4. Changing buses without tapping out stays one trip and one fare.

Trigger taps from a hidden **Simulator** screen in Account, or from Swagger. A "Simulate my commute" button that taps in and out in one go makes demos much easier.

### Live buses

Work out each bus position from the clock: the route's line, its frequency and an average speed. Nothing needs storing. Arrival times come from the same calculation and always carry the Demo label.

## Route and station data

Use the route codes and frequencies below, then fill in stations from OpenStreetMap. The frequencies are from the operating routes page, in minutes.

| Route | Peak | Off-peak | Route | Peak | Off-peak |
|---|---:|---:|---|---:|---:|
| T1 | 3 | 15 | C1 | 5 | 15 |
| T2 | 10 | None | C2 | 10 | 15 |
| T3 | 3 | 15 | C3 | 10 | 20 |
| | | | C4 | 8 | 20 |
| | | | C5 | 15 | 30 |
| | | | C6 | 10 | 30 |

Feeder routes F1 to F12 can wait. Start with T1 and C3 so the planner has one interchange to solve, then add more.

A T4 route to Alexandra and Sandton is mentioned in 2026 city notices but isn't on the operating routes page. Check it before adding it.

**Getting stations for free**

1. Open [overpass-turbo.eu](https://overpass-turbo.eu) and run:

   ```text
   [out:json][timeout:60];
   relation["route"="bus"]["network"="Rea Vaya"](-26.45,27.70,-25.95,28.25);
   (._;>;);
   out body;
   ```

2. Export the result to `backend/prisma/data/`.
3. Turn it into two files: `stations.json` (code, name, lat, lng) and `routes.json` (code, name, ordered station codes, line geometry).
4. Compare the names with Rea Vaya's own map, then set `verified` to true.
5. Show "© OpenStreetMap contributors" on the map.

If the query returns nothing, remove the `network` filter and search for "Rea Vaya" in the results, because volunteers don't always tag routes the same way.

**Don't copy positions or routes from the mockup's map.** It's a drawing. It also shows Rosebank and recommends T1 + C3 from Helpmekaar & Minerva, and neither has been checked against a real route.

## Journey planner

Run a shortest-path search (Dijkstra) in the API, where each node is a *station on a route*.

| Step | Cost in minutes |
|---|---|
| Ride to the next station | Distance ÷ 25 km/h × 60 |
| Board a bus | Half the route's frequency for that period |
| Change routes at a station | Boarding cost plus 3 |

Return up to three options: fastest, fewest changes, and lowest fare if it differs. Work out the fare from the total distance. The 25 km/h speed is an estimate, so label all times "est."

## Build order

Finish each stage before starting the next. Every stage ends with something you can show.

### Stage 1: Foundation
- [ ] Repository, API and mobile app running on your phone
- [ ] Database schema, ledger rules and seed data in place
- [ ] Colours, fonts, buttons and cards from DESIGN.md
- [ ] All five tabs and the Reload screen using fixed sample data

**Show:** the mockup running as a real Android app.

### Stage 2: Accounts and cards
- [ ] Register, confirm code, log in, stay logged in, log out
- [ ] Link a demo card and see its balance
- [ ] Home, My cards, card details and Accounts using the API
- [ ] Loading, empty and error states

**Show:** sign up on the phone and link a card.

### Stage 3: Reload
- [ ] Mock gateway and checkout page
- [ ] Signed notifications, duplicate protection and ledger entries
- [ ] Reload progress screen, animated balance and receipt
- [ ] Every test in PAYMENT_INTEGRATION.md passing

**Show:** a successful reload, a declined one, and one that recovers after the operator goes offline.

### Stage 4: Trips and map
- [ ] Tap simulator and fares
- [ ] Trip history, filters, receipts and PDF
- [ ] Station map, route lines and journey planner

**Show:** plan a trip, simulate it and share the receipt.

### Stage 5: Polish
- [ ] Offline mode and low-balance alerts
- [ ] Light theme, haptics, animations and accessibility pass
- [ ] CI, hosted API and a shareable APK

**Show:** hand your phone to a friend without explaining anything.

Then pick from the **Later** features.

## Definition of done

A feature is finished when:

1. It works against the API and the data survives a restart.
2. It has loading, empty, error and offline states.
3. Input is checked on the server, not only in the app.
4. One user can't see or change another user's data.
5. The risky parts have tests, especially anything involving money.
6. It matches DESIGN.md in both dark and light themes.
7. Simulated data carries the Demo label.
