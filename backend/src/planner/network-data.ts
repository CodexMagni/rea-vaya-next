import { decimalToCents } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import { FARE_BANDS_2026, type FareBandCents } from '../fares/fares.js';
import type { PlannerRoute } from './planner.js';

// Routes and fares rarely change, so keep them in memory for a few minutes.
const TTL_MS = 5 * 60_000;
let routesCache: { at: number; value: PlannerRoute[] } | null = null;
let bandsCache: { at: number; key: string; value: FareBandCents[] } | null = null;

export async function loadPlannerRoutes(db: Db): Promise<PlannerRoute[]> {
  if (routesCache && Date.now() - routesCache.at < TTL_MS) return routesCache.value;
  const routes = await db.route.findMany({
    where: { active: true },
    orderBy: { code: 'asc' },
    include: { stations: { include: { station: true }, orderBy: { sequence: 'asc' } } },
  });
  const value = routes.map((r) => ({
    code: r.code,
    peakHeadwayMin: r.peakHeadway,
    offPeakHeadwayMin: r.offPeakHeadway,
    stations: r.stations.map((rs) => ({
      id: rs.station.id,
      code: rs.station.code,
      name: rs.station.name,
      lat: rs.station.lat,
      lng: rs.station.lng,
      distanceKm: Number(rs.distanceFromStartKm),
    })),
  }));
  routesCache = { at: Date.now(), value };
  return value;
}

/** Fare bands valid on a date, from fare_bands. Falls back to the built-in 2026/27 table. */
export async function loadFareBands(db: Db, at: Date): Promise<FareBandCents[]> {
  const key = at.toISOString().slice(0, 10);
  if (bandsCache && bandsCache.key === key && Date.now() - bandsCache.at < TTL_MS) return bandsCache.value;
  const rows = await db.fareBand.findMany({ where: { validFrom: { lte: at }, validTo: { gte: at } }, orderBy: { minKm: 'asc' } });
  const value = rows.length
    ? rows.map((b) => ({
        minKm: Number(b.minKm),
        maxKm: b.maxKm === null ? null : Number(b.maxKm),
        peak: decimalToCents(b.peakFare),
        offPeak: decimalToCents(b.offPeakFare),
      }))
    : [...FARE_BANDS_2026];
  bandsCache = { at: Date.now(), key, value };
  return value;
}

export function clearNetworkCache() {
  routesCache = null;
  bandsCache = null;
}
