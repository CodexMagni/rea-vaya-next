// Distance between two stations along one route, using route_stations.distance_from_start_km.

export interface RouteStops {
  code: string;
  stations: { code: string; distanceKm: number }[];
}

/** Shortest single-route distance between two stations, or null if no route serves both. */
export function rideDistanceKm(routes: RouteStops[], from: string, to: string): { km: number; route: string } | null {
  let best: { km: number; route: string } | null = null;
  for (const route of routes) {
    const a = route.stations.find((s) => s.code === from);
    const b = route.stations.find((s) => s.code === to);
    if (!a || !b) continue;
    const km = Math.round(Math.abs(b.distanceKm - a.distanceKm) * 100) / 100;
    if (!best || km < best.km) best = { km, route: route.code };
  }
  return best;
}
