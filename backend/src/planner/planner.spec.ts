import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fareCents } from '../fares/fares.js';
import { plan, planOne, type PlannerRoute } from './planner.js';

// The real network data the seed loads.
const dataDir = join(import.meta.dirname, '../../prisma/data');
const stations = JSON.parse(readFileSync(join(dataDir, 'stations.json'), 'utf8')) as { code: string; name: string; lat: number; lng: number }[];
const raw = JSON.parse(readFileSync(join(dataDir, 'routes.json'), 'utf8')) as {
  code: string;
  peakHeadwayMin: number | null;
  offPeakHeadwayMin: number | null;
  stations: { code: string; distanceKm: number }[];
}[];
const byCode = new Map(stations.map((s) => [s.code, s]));
const routes: PlannerRoute[] = raw.map((r) => ({
  code: r.code,
  peakHeadwayMin: r.peakHeadwayMin,
  offPeakHeadwayMin: r.offPeakHeadwayMin,
  stations: r.stations.map((s) => ({ id: s.code, ...byCode.get(s.code)!, distanceKm: s.distanceKm })),
}));
const peak = new Date('2026-10-28T07:30:00+02:00');

describe('journey planner on the real network', () => {
  it('rides one route when it can', () => {
    const j = planOne(routes, 'THOKOZA_PARK', 'WESTGATE', 'PEAK', 'TIME')!;
    expect(j.changes).toBe(0);
    expect(j.legs).toHaveLength(1);
    expect(j.distanceKm).toBeCloseTo(22.48, 1);
    expect(j.path[0]).toEqual([byCode.get('THOKOZA_PARK')!.lng, byCode.get('THOKOZA_PARK')!.lat]);
  });

  it('changes routes when no single route joins the stations', () => {
    // Ellis Park is only on T1; Wits Stadium is only on T3. Library Gardens joins them.
    const j = planOne(routes, 'ELLIS_PARK_EAST_STATION', 'WITS_STADIUM', 'PEAK', 'CHANGES')!;
    expect(j.changes).toBe(1);
    expect(j.legs.map((l) => l.route)).toEqual(['T1', 'T3']);
    expect(j.legs[0].to.name).toBe(j.legs[1].from.name);
  });

  it('returns up to three distinct options with fares', () => {
    const options = plan(routes, 'ELLIS_PARK_EAST_STATION', 'WITS_STADIUM', 'PEAK', (km) => fareCents(km, peak));
    expect(options.length).toBeGreaterThanOrEqual(1);
    expect(options.length).toBeLessThanOrEqual(3);
    expect(options[0].label).toBe('FASTEST');
    for (const o of options) expect(o.fareCents).toBe(fareCents(o.distanceKm, peak));
    expect(new Set(options.map((o) => o.legs.map((l) => l.route).join()))).toHaveProperty('size', options.length);
  });

  it('leaves out routes with no off-peak service', () => {
    // T2 has no off-peak frequency, so Rissik Street (T2 only) can't be reached off-peak.
    expect(planOne(routes, 'THOKOZA_PARK', 'RISSIK_STREET', 'OFF_PEAK', 'TIME')).toBeNull();
    expect(planOne(routes, 'THOKOZA_PARK', 'RISSIK_STREET', 'PEAK', 'TIME')).not.toBeNull();
  });

  it('estimates time from 25 km/h plus half the frequency', () => {
    const j = planOne(routes, 'THOKOZA_PARK', 'WESTGATE', 'PEAK', 'TIME')!;
    // T1 and T2 both serve this pair; T1 every 3 minutes boards in 1.5.
    expect(j.legs[0].route).toBe('T1');
    expect(j.estimatedMinutes).toBe(Math.round(1.5 + (j.distanceKm / 25) * 60));
  });
});
