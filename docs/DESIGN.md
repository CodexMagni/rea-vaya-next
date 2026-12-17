# Design

The HTML mockup is the source of truth. This file turns it into React Native rules and lists the few places where the app should differ.

The earlier project plan had a second palette (`#17191D`, `#568BE0`, `#F07853` and others). **Ignore it.** The mockup's colours below are the ones to use.

## Colours

| Name | Dark (from the mockup) | Light (new) | Used for |
|---|---|---|---|
| `bgDeep` | `#121214` | `#F4F4F5` | Screen background |
| `surface` | `#1C1C21` | `#FFFFFF` | Cards, tab bar, sheets |
| `surfaceHover` | `#26262D` | `#E4E4E7` | Pressed state, unselected chips |
| `reaBlue` | `#3B82F6` | `#2563EB` | Selection, links, active tab |
| `reaBlueDark` | `#2563EB` | `#1D4ED8` | Blue buttons with white text |
| `reaOrange` | `#F97316` | `#F97316` | Reload and Pay buttons |
| Orange text | `#F97316` | `#C2410C` | QR label, "Next" in the title |
| Main text | `#F4F4F5` | `#18181B` | Headings and values |
| Quiet text | `#A1A1AA` | `#52525B` | Labels and dates |
| Success | `#34D399` | `#047857` | Completed, off-peak |
| Warning | `#FBBF24` | `#B45309` | Pending, peak |
| Error | `#F87171` | `#B91C1C` | Failed, log out |
| Hairline | White at 5% | Black at 8% | Card borders |

**Transport card gradient:** `#3B82F6` to `#1D4ED8`, top left to bottom right, with a soft white circle top right and a soft orange circle bottom left. It's the same in both themes.

Blue means selection and navigation. Orange means money going onto the card. Keep it that way so Reload always stands out.

## Type

Inter, through `@expo-google-fonts/inter`.

| Use | Size | Weight |
|---|---:|---|
| Balance | 30 | ExtraBold |
| Screen title | 20 | Bold |
| Home title | 18 | Bold |
| Card heading, button | 14 | Bold |
| Body | 14 | Regular |
| Label, date, tab name | 12 | Medium |
| Card number | 14 | SemiBold, monospace, wide spacing |

On Android, each Inter weight is its own font. Use the classes set up below (`font-bold`, `font-extrabold`) and they'll pick the right file.

## Shape and spacing

| Item | Value |
|---|---|
| Screen side padding | 20 |
| Gap between sections | 20 |
| Padding inside cards | 16, or 20 on the transport card |
| Large cards | Radius 24 (`rounded-3xl`) |
| Buttons, rows, icon tiles | Radius 16 (`rounded-2xl`) |
| Amount chips | Radius 12 (`rounded-xl`) |
| Icon tile | 48 × 48 |
| Smallest touch area | 48 × 48 |

Leave out the mockup's phone frame, fake status bar and notch. Use the real safe area instead.

## Changes from the mockup

The look stays the same. These changes fix things that would be hard to read, misleading or broken in a real app.

### Readability

| Mockup | App | Why |
|---|---|---|
| White text on orange buttons | `#121214` text on the same orange | White scores 2.8:1, below the 4.5:1 accessibility minimum. Dark text scores 6.7:1 |
| White text on `reaBlue` buttons | White on `reaBlueDark` | 3.7:1 becomes 5.2:1 |
| Zinc 500 for small grey text | Zinc 400 (`#A1A1AA`) | 3.5:1 becomes 6.6:1 |
| Text at 9, 10 and 11 px | 12 minimum | Too small on a moving bus |
| Zoom disabled | Follows the phone's text size | People need larger text |

### Honesty

| Mockup | App |
|---|---|
| "NFC Ready" on the card | "Demo card" |
| "Tap / Scan QR Pass", "Valid Offline" | "Card QR" with "Demo, not valid for travel" |
| "Offline QR Ticket Backup" setting | "Offline data": saves balance, trips and stations |
| "Verified Commuter" | "Email confirmed" |
| Payment methods shown as live | Same rows, under the heading "Simulated payment methods" |

### Behaviour

| Mockup | App |
|---|---|
| Every message is green, even "Minimum R10" | Green, amber or red to match the meaning |
| Messages cut off at one line | Wrap to two lines |
| Planner always answers T1 + C3, 38 min, R19.50 | Real result from the API |
| Typing a custom amount leaves R50 highlighted | Chip clears unless the amount matches |
| Maximum of R2,000 isn't checked | Error shown under the field; Pay disabled |
| Balance grows as soon as Pay is pressed | Balance changes only when the operator confirms |
| Auto-reload below R25 | Default R30, the minimum needed to travel |
| "Good morning" all day | Matches the time of day |
| 15 October trip tagged "Off-Peak" and "5 to 15 km" | R14.50 is the peak fare for 5 to 10 km |

## Navigation

The bottom bar keeps the mockup's five items. Each maps to a file in your folder structure.

| Bar item | Icon | File |
|---|---|---|
| Home | `House` | `app/(tabs)/index.tsx` |
| Map | `MapPin` | `app/(tabs)/journeys.tsx` |
| Reload (raised, orange) | `Plus` | Opens `app/reload/index.tsx` |
| Trips | `Receipt` | `app/(tabs)/history.tsx` |
| Account | `User` | `app/(tabs)/profile.tsx` |

`app/(tabs)/cards.tsx` stays in the folder but out of the bar, using `options={{ href: null }}`. People reach it from **My Cards** on Home. The tab bar still shows while it's open.

Reload opens as a full-screen stack rather than a tab, so nobody wanders off halfway through paying.

Other screens:

| File | Screen |
|---|---|
| `app/reload/[id].tsx` | Reload progress and result |
| `app/transactions/[id].tsx` | Trip or reload receipt |
| `app/routes/[code].tsx` | One route and its stations |
| `app/notifications/index.tsx` | Notifications |
| `app/settings/index.tsx` | Theme, app lock, offline data, simulator |

## Screens

### Home
1. Greeting, app name, bell with a dot for unread items.
2. Transport card: balance, demo label, last four digits, **Reload Now**. Swipe sideways for more cards.
3. If the balance is below R30: "Reload to travel. You need at least R30 to tap in."
4. Quick actions: Reload, My Cards, History, Routes, Card QR.
5. Most recent trip. Tapping it opens the receipt.
6. One service alert, only if there is one.

### Reload
1. Title and current balance.
2. Amount chips: R20, R50, R100, R200, R500. Then the custom amount field.
3. Payment methods as radio rows.
4. Full-width orange button: "Pay R50.00 (demo)".

**Progress screen** shows three steps: *Payment received*, *Adding to your card*, *Ready to travel*. If the operator is offline, step two says: "Your payment is safe. We're still adding it to your card and will let you know." Never show a spinner with no explanation.

### Map
Full-screen map with the planner in a bottom sheet. Blue line for trunk routes, orange dashed for complementary. Include zoom, locate me and the map credits. Ask for location only when someone taps locate me, and keep working if they refuse.

### Trips
Grouped by date, with filter and sort in the header. Each row: from and to, time, fare period, amount. Tapping opens the receipt.

### Account
Name and email, saved methods, Offline data, Auto-reload, Theme, App lock, Contact us, Simulator (demo builds), Log out.

## States every screen needs

| State | What it looks like |
|---|---|
| Loading | Skeleton blocks in the shape of the content |
| Empty | One line and one action, such as "No trips yet" with **Plan a journey** |
| Error | What went wrong in plain words, and **Try again** |
| Offline | Bar at the top: "Offline. Balance from 08:14", with cached content below |

## Motion

| Moment | Movement |
|---|---|
| Screen opens | Fades in and rises 12 px over 280 ms (from the mockup) |
| Button pressed | Shrinks to 0.95 |
| Card swiped | Follows the finger, then snaps |
| Balance updated | Counts up over 600 ms with a success vibration |
| Receipt opened | Chevron turns 180° over 200 ms |

Turn these off when the phone's reduced motion setting is on.

## Components to build first

`Screen`, `AppText`, `Button`, `IconTile`, `TransportCard`, `AmountChip`, `PaymentRow`, `TripRow`, `StatusPill`, `DemoBadge`, `Toast`, `Skeleton`, `EmptyState`, `OfflineBar`, `BottomSheet`, `Switch`.

Screens should use these rather than styling things from scratch.

**Icons:** Lucide has renamed some that the mockup uses. `check-circle-2` is now `CircleCheck`, `home` is `House`, and `loader-2` is `LoaderCircle`.

## Setup

Create these files in `mobile/`.

**`tailwind.config.js`**

```js
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        bgDeep: '#121214',
        surface: '#1C1C21',
        surfaceHover: '#26262D',
        reaBlue: '#3B82F6',
        reaBlueDark: '#2563EB',
        reaOrange: '#F97316',
        reaOrangeDark: '#EA580C',
      },
      fontFamily: {
        sans: ['Inter_400Regular'],
        medium: ['Inter_500Medium'],
        semibold: ['Inter_600SemiBold'],
        bold: ['Inter_700Bold'],
        extrabold: ['Inter_800ExtraBold'],
      },
    },
  },
};
```

**`global.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

**`babel.config.js`**

```js
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
  };
};
```

**`metro.config.js`**

```js
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

module.exports = withNativeWind(getDefaultConfig(__dirname), {
  input: './global.css',
});
```

**`nativewind-env.d.ts`**

```ts
/// <reference types="nativewind/types" />
declare module '*.css';
```

Then:

1. Add `import '../global.css';` as the first line of `app/_layout.tsx`.
2. Load the five Inter weights there with `useFonts`, and keep the splash screen up until they're ready.
3. Delete the template's `components/` folder and the screens that use it. `Themed.tsx` fails type checking once NativeWind is on.
4. Run `npx expo start --clear`.

The config holds the dark theme only. When you reach the light theme in stage 5, move the colours to CSS variables so the same class names work in both.
