import type { FarePeriod } from '../fares/fares.js';

// Journey planner (docs/REQUIREMENTS.md, "Journey planner").
// Each node is a station on a route. Costs, in minutes:
//   ride to the next station: distance ÷ 25 km/h × 60
//   board a bus: half the route's frequency for the period
//   change routes at a station: boarding cost plus 3

export const AVERAGE_SPEED_KMH = 25;
export const CHANGE_PENALTY_MIN = 3;

export interface PlannerStation {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
  distanceKm: number;
}

export interface PlannerRoute {
  code: string;
  peakHeadwayMin: number | null;
  offPeakHeadwayMin: number | null;
  stations: PlannerStation[];
}

export interface Leg {
  route: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  stops: number;
  distanceKm: number;
  estimatedMinutes: number;
}

export interface Journey {
  estimatedMinutes: number;
  distanceKm: number;
  changes: number;
  legs: Leg[];
  /** Station coordinates in order, [lng, lat], for drawing the journey. */
  path: [number, number][];
}

type Objective = 'TIME' | 'CHANGES' | 'DISTANCE';

interface Node {
  r: number; // route index
  i: number; // station index on that route
}

interface Label {
  minutes: number;
  km: number;
  changes: number;
  boardings: number;
}

const key = (n: Node) => `${n.r}:${n.i}`;

function headway(route: PlannerRoute, period: FarePeriod): number | null {
  return period === 'PEAK' ? route.peakHeadwayMin : route.offPeakHeadwayMin;
}

/** Lower is better. Ties are broken by time, then distance. */
function score(l: Label, objective: Objective): number {
  switch (objective) {
    case 'TIME':
      return l.minutes * 1e3 + l.km;
    case 'CHANGES':
      return l.changes * 1e9 + l.minutes * 1e3 + l.km;
    case 'DISTANCE':
      return l.km * 1e6 + l.changes * 1e3 + l.minutes;
  }
}

export function planOne(routes: PlannerRoute[], originId: string, destinationId: string, period: FarePeriod, objective: Objective): Journey | null {
  const running = routes.map((r) => headway(r, period) !== null);
  const board = (r: number) => headway(routes[r], period)! / 2;

  // Where each station appears, so changes are quick to find.
  const atStation = new Map<string, Node[]>();
  routes.forEach((route, r) => {
    if (!running[r]) return;
    route.stations.forEach((s, i) => atStation.set(s.id, [...(atStation.get(s.id) ?? []), { r, i }]));
  });

  const best = new Map<string, Label>();
  const prev = new Map<string, Node | null>();
  const queue: { node: Node; label: Label; s: number }[] = [];
  const push = (node: Node, label: Label, from: Node | null) => {
    const k = key(node);
    const old = best.get(k);
    if (old && score(old, objective) <= score(label, objective)) return;
    best.set(k, label);
    prev.set(k, from);
    queue.push({ node, label, s: score(label, objective) });
  };

  for (const n of atStation.get(originId) ?? []) push(n, { minutes: board(n.r), km: 0, changes: 0, boardings: 1 }, null);

  const done = new Set<string>();
  let goal: Node | null = null;
  while (queue.length) {
    queue.sort((a, b) => a.s - b.s);
    const { node, label } = queue.shift()!;
    const k = key(node);
    if (done.has(k)) continue;
    done.add(k);
    const station = routes[node.r].stations[node.i];
    if (station.id === destinationId) {
      goal = node;
      break;
    }

    // Ride one stop either way (buses run both directions).
    for (const step of [-1, 1]) {
      const j = node.i + step;
      const next = routes[node.r].stations[j];
      if (!next) continue;
      const km = Math.abs(next.distanceKm - station.distanceKm);
      push({ r: node.r, i: j }, { ...label, minutes: label.minutes + (km / AVERAGE_SPEED_KMH) * 60, km: label.km + km }, node);
    }
    // Change to another route at this station.
    for (const other of atStation.get(station.id) ?? []) {
      if (other.r === node.r) continue;
      push(other, { ...label, minutes: label.minutes + board(other.r) + CHANGE_PENALTY_MIN, changes: label.changes + 1, boardings: label.boardings + 1 }, node);
    }
  }
  if (!goal) return null;

  // Walk back, then group consecutive nodes on the same route into legs.
  const nodes: Node[] = [];
  for (let n: Node | null = goal; n; n = prev.get(key(n)) ?? null) nodes.unshift(n);
  const legs: Leg[] = [];
  let start = 0;
  for (let i = 1; i <= nodes.length; i++) {
    if (i === nodes.length || nodes[i].r !== nodes[start].r) {
      const route = routes[nodes[start].r];
      const a = route.stations[nodes[start].i];
      const b = route.stations[nodes[i - 1].i];
      if (a.id !== b.id) {
        const km = Math.abs(b.distanceKm - a.distanceKm);
        legs.push({
          route: route.code,
          from: { id: a.id, name: a.name },
          to: { id: b.id, name: b.name },
          stops: Math.abs(nodes[i - 1].i - nodes[start].i),
          distanceKm: round2(km),
          estimatedMinutes: Math.round(board(nodes[start].r) + (km / AVERAGE_SPEED_KMH) * 60),
        });
      }
      start = i;
    }
  }
  const label = best.get(key(goal))!;
  const path: [number, number][] = [];
  for (const n of nodes) {
    const s = routes[n.r].stations[n.i];
    const last = path[path.length - 1];
    if (!last || last[0] !== s.lng || last[1] !== s.lat) path.push([s.lng, s.lat]);
  }
  return {
    estimatedMinutes: Math.round(label.minutes),
    distanceKm: round2(label.km),
    changes: Math.max(0, legs.length - 1),
    legs,
    path,
  };
}

export type OptionLabel = 'FASTEST' | 'FEWEST_CHANGES' | 'LOWEST_FARE';

/** Up to three options: fastest, fewest changes, and lowest fare when it differs. */
export function plan(routes: PlannerRoute[], originId: string, destinationId: string, period: FarePeriod, fareFor: (km: number) => number) {
  const candidates: [OptionLabel, Journey | null][] = [
    ['FASTEST', planOne(routes, originId, destinationId, period, 'TIME')],
    ['FEWEST_CHANGES', planOne(routes, originId, destinationId, period, 'CHANGES')],
    ['LOWEST_FARE', planOne(routes, originId, destinationId, period, 'DISTANCE')],
  ];
  const seen = new Set<string>();
  const options: (Journey & { label: OptionLabel; fareCents: number })[] = [];
  const fastest = candidates[0][1];
  for (const [label, journey] of candidates) {
    if (!journey) continue;
    const signature = journey.legs.map((l) => `${l.route}:${l.from.id}>${l.to.id}`).join('|');
    if (seen.has(signature)) continue;
    const fareCents = fareFor(journey.distanceKm);
    // "Lowest fare if it differs": only worth showing when it's actually cheaper.
    if (label === 'LOWEST_FARE' && fastest && fareCents >= fareFor(fastest.distanceKm)) continue;
    seen.add(signature);
    options.push({ ...journey, label, fareCents });
  }
  return options;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
