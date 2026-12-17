// Turns an Overpass export of Rea Vaya routes into stations.json and routes.json.
// Usage: node convert.mjs <osm.json> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [input, outDir] = process.argv.slice(2);
const osm = JSON.parse(readFileSync(input, 'utf8'));
const byId = new Map(osm.elements.map((e) => [e.type + e.id, e]));

// One direction per route is enough for the planner; buses run both ways.
const ROUTES = [
  { relation: 4511530, code: 'T1', name: 'Ellis Park East – Thokoza Park', kind: 'TRUNK', peak: 3, offPeak: 15 },
  { relation: 4511598, code: 'T2', name: 'Thokoza Park – Braamfontein', kind: 'TRUNK', peak: 10, offPeak: null },
  { relation: 4511835, code: 'T3', name: 'Thokoza Park – Parktown & Library Gardens East', kind: 'TRUNK', peak: 3, offPeak: 15 },
];

const ROAD_FACTOR = 1.25;
const DIRECTION = /\b(east|west|north|south)bound\b/gi;
function cleanName(raw) {
  return raw
    .replace(/\(.*?\)/g, '')
    .replace(DIRECTION, '')
    .replace(/\bBus Station\b/i, 'Station')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
const codeOf = (name) => name.toUpperCase().replace(/&/g, 'AND').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');

function km(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function lineOf(relation) {
  const line = [];
  for (const m of relation.members.filter((x) => x.type === 'way')) {
    const way = byId.get('way' + m.ref);
    if (!way) continue;
    let pts = way.nodes.map((n) => byId.get('node' + n)).filter(Boolean).map((n) => [n.lon, n.lat]);
    if (line.length) {
      const last = line[line.length - 1];
      if (km(last, pts[pts.length - 1]) < km(last, pts[0])) pts = pts.reverse();
    }
    line.push(...pts);
  }
  // Drop points closer than 40 m to the previous one to keep the file small.
  const slim = [line[0]];
  for (const p of line.slice(1)) if (km(slim[slim.length - 1], p) > 0.04) slim.push(p);
  return slim.map(([x, y]) => [Number(x.toFixed(6)), Number(y.toFixed(6))]);
}

const stations = new Map();
const routes = [];
for (const r of ROUTES) {
  const rel = byId.get('relation' + r.relation);
  const geometry = lineOf(rel);

  const stops = [];
  for (const m of rel.members.filter((x) => x.role.startsWith('stop') || x.role.startsWith('platform'))) {
    const node = byId.get(m.type + m.ref);
    if (!node?.tags?.name || node.lat == null) continue;
    const name = cleanName(node.tags.name);
    const code = codeOf(name);
    const s = stations.get(code) ?? { code, name, pts: [] };
    s.pts.push([node.lon, node.lat]);
    stations.set(code, s);
    if (stops.some((x) => x.code === code)) continue;
    // Straight line between consecutive stops, times a road factor.
    const here = [node.lon, node.lat];
    const prev = stops.at(-1);
    const distanceKm = prev ? prev.distanceKm + km(prev.at, here) * ROAD_FACTOR : 0;
    stops.push({ code, distanceKm, at: here });
  }
  const cleanStops = stops.map((s) => ({ code: s.code, distanceKm: Number(s.distanceKm.toFixed(2)) }));
  routes.push({ code: r.code, name: r.name, kind: r.kind, peakHeadwayMin: r.peak, offPeakHeadwayMin: r.offPeak, stations: cleanStops, geometry: { type: 'LineString', coordinates: geometry } });
}

const stationList = [...stations.values()]
  .map((s) => ({
    code: s.code,
    name: s.name,
    lat: Number((s.pts.reduce((a, p) => a + p[1], 0) / s.pts.length).toFixed(6)),
    lng: Number((s.pts.reduce((a, p) => a + p[0], 0) / s.pts.length).toFixed(6)),
    source: 'OpenStreetMap',
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'stations.json'), JSON.stringify(stationList, null, 2) + '\n');
writeFileSync(join(outDir, 'routes.json'), JSON.stringify(routes, null, 2) + '\n');
console.log(`${stationList.length} stations, ${routes.length} routes`);
for (const r of routes) console.log(r.code, r.stations.length, 'stops', r.stations.at(-1).distanceKm, 'km', r.geometry.coordinates.length, 'pts');
