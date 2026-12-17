// Rea Vaya fares and fare periods (docs/REQUIREMENTS.md, "Fares" and "Peak times").
// Amounts are whole cents so the arithmetic is exact.

export type FarePeriod = 'PEAK' | 'OFF_PEAK';

export interface FareBandCents {
  minKm: number;
  maxKm: number | null; // null means "and above"
  peak: number;
  offPeak: number;
}

/** 2026/27 bands, 1 July 2026 to 30 June 2027. The seed copies these into fare_bands. */
export const FARE_BANDS_2026: readonly FareBandCents[] = [
  { minKm: 0, maxKm: 5, peak: 1150, offPeak: 1000 },
  { minKm: 5, maxKm: 10, peak: 1450, offPeak: 1300 },
  { minKm: 10, maxKm: 15, peak: 1700, offPeak: 1500 },
  { minKm: 15, maxKm: 25, peak: 1950, offPeak: 1750 },
  { minKm: 25, maxKm: 35, peak: 2150, offPeak: 1950 },
  { minKm: 35, maxKm: 45, peak: 2250, offPeak: 2050 },
  { minKm: 45, maxKm: null, peak: 2850, offPeak: 2650 },
];
export const FARES_VALID_FROM = '2026-07-01';
export const FARES_VALID_TO = '2027-06-30';

/** Rea Vaya asks for at least R30 on the card to tap in. */
export const MIN_BALANCE_TO_TRAVEL_CENTS = 3000;

export interface PeakRules {
  /** Weekday off-peak window in local minutes since midnight, end exclusive. */
  offPeakStart: number;
  offPeakEnd: number;
  /** Assumption: no published weekend rule was found, see REQUIREMENTS.md. */
  weekendsArePeak: boolean;
}

export const DEFAULT_PEAK_RULES: PeakRules = {
  offPeakStart: 8 * 60 + 30, // 08:30
  offPeakEnd: 14 * 60 + 50, // up to 14:49
  weekendsArePeak: true,
};

// South Africa is UTC+2 all year, with no daylight saving.
const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;

/** The tap-in time decides the period. */
export function farePeriod(tapIn: Date, rules: PeakRules = DEFAULT_PEAK_RULES): FarePeriod {
  const local = new Date(tapIn.getTime() + SAST_OFFSET_MS);
  const day = local.getUTCDay();
  if (day === 0 || day === 6) return rules.weekendsArePeak ? 'PEAK' : 'OFF_PEAK';
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minutes >= rules.offPeakStart && minutes < rules.offPeakEnd ? 'OFF_PEAK' : 'PEAK';
}

/** "Up to 5 km" includes 5; "over 5 to 10 km" starts just above it. */
export function bandFor(km: number, bands: readonly FareBandCents[] = FARE_BANDS_2026): FareBandCents {
  if (!Number.isFinite(km) || km < 0) throw new Error(`Invalid distance: ${km}`);
  const band = bands.find((b) => b.maxKm === null || km <= b.maxKm);
  if (!band) throw new Error(`No fare band covers ${km} km`);
  return band;
}

export function fareCents(km: number, tapIn: Date, bands: readonly FareBandCents[] = FARE_BANDS_2026, rules: PeakRules = DEFAULT_PEAK_RULES): number {
  const band = bandFor(km, bands);
  return farePeriod(tapIn, rules) === 'PEAK' ? band.peak : band.offPeak;
}

/** The highest fare for a period, charged when nobody taps out. */
export function maxFareCents(period: FarePeriod, bands: readonly FareBandCents[] = FARE_BANDS_2026): number {
  return Math.max(...bands.map((b) => (period === 'PEAK' ? b.peak : b.offPeak)));
}

/** Receipt label in the style of the official app: "RV >15KM <=25KM". */
export function bandLabel(band: FareBandCents): string {
  if (band.minKm === 0) return `RV <=${band.maxKm}KM`;
  if (band.maxKm === null) return `RV >${band.minKm}KM`;
  return `RV >${band.minKm}KM <=${band.maxKm}KM`;
}
