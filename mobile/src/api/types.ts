// Response shapes from docs/API.md. Money is text ("22.65"), times are UTC ISO strings.

export type FarePeriod = 'PEAK' | 'OFF_PEAK';

export interface Money {
  amount: string;
  currency: 'ZAR';
}

export interface Station {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
  routes: string[];
}

export interface RouteSummary {
  code: string;
  name: string;
  kind: 'TRUNK' | 'COMPLEMENTARY' | 'FEEDER';
}

export interface RouteDetail extends RouteSummary {
  stations: (Station & { sequence: number; distanceFromStartKm: number })[];
  geometry: { type: 'LineString'; coordinates: [number, number][] } | null;
}

export interface Me {
  id: string;
  email: string;
  displayName: string;
  theme: 'dark' | 'light' | 'system';
  emailConfirmed: boolean;
  roles: string[];
}

export interface Card {
  id: string;
  accountId: string;
  last4: string;
  reference: string;
  nickname: string | null;
  status: 'ACTIVE' | 'BLOCKED' | 'LOST';
  linkedAt: string;
  balance: Money & { asOf: string | null };
  canTravel: boolean;
  simulated: boolean;
}

export interface Trip {
  id: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'MISSING_TAP_OUT';
  from: { id: string; name: string };
  to: { id: string; name: string } | null;
  startedAt: string;
  endedAt: string | null;
  farePeriod: FarePeriod;
  distanceKm: number | null;
  fare: Money | null;
  card: { id: string; last4: string; nickname: string | null };
  simulated: boolean;
}

export interface Leg {
  route: string;
  from: string;
  to: string;
  stops: number;
}

export interface Receipt extends Trip {
  reference: string;
  action: string;
  transactionTime: string | null;
  merchant: string;
  tapInDevice: string | null;
  tapOutDevice: string | null;
  fareBand: string | null;
  currency: 'ZAR';
  cardType: string;
  accountLast4: string;
  legs: Leg[];
  path: [number, number][];
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ServiceAlert {
  id: string;
  routes: string[];
  title: string;
  body: string;
  startsAt: string;
  endsAt: string | null;
}

export type TopupStatus = 'AWAITING_PAYMENT' | 'PAID_CREDIT_PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED';

export interface Topup extends Money {
  id: string;
  status: TopupStatus;
  method: string;
  checkoutUrl: string | null;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
  creditAttempts: number;
  account: { id: string; last4: string; balance: Money & { asOf: string | null } };
  simulated: boolean;
}

export interface Dashboard {
  displayName: string;
  cards: Card[];
  latestTrip: Trip | null;
  unreadCount: number;
  alert: ServiceAlert | null;
  pendingTopups: { id: string; status: TopupStatus }[];
  minimumToTravel: Money;
  generatedAt: string;
  simulated: boolean;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, string> | null;
  readAt: string | null;
  createdAt: string;
}

export interface PaymentMethod {
  id: string;
  label: string;
  detail: string;
  letters: string;
  tint: string;
}

export type Operation =
  | { id: string; type: 'TAP_IN' | 'TAP_OUT'; at: string; station: string; tripId: string; amount: Money | null; farePeriod: FarePeriod }
  | { id: string; type: 'RELOAD'; at: string; station: null; topupId: string; status: TopupStatus; amount: Money };

export interface PlanLeg {
  route: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  stops: number;
  distanceKm: number;
  estimatedMinutes: number;
}

/** Paths are [longitude, latitude] pairs, as GeoJSON has them. */
export interface JourneyOption {
  label: 'FASTEST' | 'FEWEST_CHANGES' | 'LOWEST_FARE';
  estimatedMinutes: number;
  distanceKm: number;
  changes: number;
  fare: Money & { period: FarePeriod };
  legs: PlanLeg[];
  path: [number, number][];
}

export interface TripResult {
  tripId: string;
  status: Trip['status'];
  fare: Money | null;
  farePeriod: FarePeriod;
  distanceKm: number;
  balance: Money & { asOf: string | null };
}

export interface OperatorState {
  online: boolean;
  loseNextReply: boolean;
}

export interface Summary {
  by: 'week' | 'month';
  items: { period: string; trips: number; peakTrips: number; spent: Money }[];
}
