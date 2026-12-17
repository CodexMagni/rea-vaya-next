import { bandFor, bandLabel, fareCents, farePeriod, maxFareCents, MIN_BALANCE_TO_TRAVEL_CENTS } from './fares.js';

// Times are written in UTC; Johannesburg is UTC+2.
const sast = (iso: string) => new Date(`${iso}+02:00`);

describe('farePeriod', () => {
  it.each([
    ['2026-10-28T07:59', 'PEAK'], // Wednesday morning rush
    ['2026-10-28T08:29', 'PEAK'],
    ['2026-10-28T08:30', 'OFF_PEAK'],
    ['2026-10-28T14:49', 'OFF_PEAK'],
    ['2026-10-28T14:50', 'PEAK'],
    ['2026-10-28T17:12', 'PEAK'],
    ['2026-10-31T11:00', 'PEAK'], // Saturday: assumed peak all day
    ['2026-11-01T11:00', 'PEAK'], // Sunday
  ])('%s SAST is %s', (time, period) => {
    expect(farePeriod(sast(time))).toBe(period);
  });

  it('uses Johannesburg time, not UTC', () => {
    // 06:45 UTC is 08:45 in Johannesburg, which is off-peak.
    expect(farePeriod(new Date('2026-10-28T06:45:00Z'))).toBe('OFF_PEAK');
  });
});

describe('fares', () => {
  it.each([
    [0.5, 1150],
    [5, 1150],
    [5.01, 1450],
    [10, 1450],
    [15, 1700],
    [22.48, 1950],
    [45, 2250],
    [60, 2850],
  ])('%d km at peak costs %i cents', (km, cents) => {
    expect(fareCents(km, sast('2026-10-28T07:59'))).toBe(cents);
  });

  it('uses the off-peak column exactly, never a calculated discount', () => {
    expect(fareCents(22, sast('2026-10-28T10:00'))).toBe(1750);
  });

  it('the R14.50 trip in the mockup is the peak fare for 5 to 10 km', () => {
    expect(bandFor(8).peak).toBe(1450);
  });

  it('labels bands like the official receipts', () => {
    expect(bandLabel(bandFor(20))).toBe('RV >15KM <=25KM');
    expect(bandLabel(bandFor(2))).toBe('RV <=5KM');
    expect(bandLabel(bandFor(50))).toBe('RV >45KM');
  });

  it('the R30 minimum always covers the highest fare, so balances never go negative', () => {
    expect(maxFareCents('PEAK')).toBeLessThan(MIN_BALANCE_TO_TRAVEL_CENTS);
  });

  it('rejects an impossible distance', () => {
    expect(() => bandFor(-1)).toThrow();
  });
});
