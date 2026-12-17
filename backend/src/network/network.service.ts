import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { decimalToCents, money } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { bandLabel } from '../fares/fares.js';

const toRad = (d: number) => (d * Math.PI) / 180;
function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const h = Math.sin(toRad(bLat - aLat) / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(toRad(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

@Injectable()
export class NetworkService {
  constructor(private readonly prisma: PrismaService) {}

  async stations(near?: { lat: number; lng: number }) {
    const stations = await this.prisma.station.findMany({
      orderBy: { name: 'asc' },
      include: { routes: { include: { route: { select: { code: true } } } } },
    });
    const items = stations.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      lat: s.lat,
      lng: s.lng,
      verified: s.verified,
      routes: [...new Set(s.routes.map((r) => r.route.code))].sort(),
      distanceKm: near ? Math.round(km(near.lat, near.lng, s.lat, s.lng) * 100) / 100 : undefined,
    }));
    if (near) items.sort((a, b) => a.distanceKm! - b.distanceKm!);
    return { items };
  }

  async routes() {
    const routes = await this.prisma.route.findMany({
      where: { active: true },
      orderBy: { code: 'asc' },
      select: { code: true, name: true, kind: true, peakHeadway: true, offPeakHeadway: true },
    });
    return {
      items: routes.map((r) => ({
        code: r.code,
        name: r.name,
        kind: r.kind,
        peakHeadwayMin: r.peakHeadway,
        offPeakHeadwayMin: r.offPeakHeadway,
      })),
    };
  }

  async route(code: string) {
    const route = await this.prisma.route.findUnique({
      where: { code: code.toUpperCase() },
      include: { stations: { include: { station: true }, orderBy: { sequence: 'asc' } } },
    });
    if (!route) throw new AppError('NOT_FOUND', 'No such route');
    return {
      code: route.code,
      name: route.name,
      kind: route.kind,
      peakHeadwayMin: route.peakHeadway,
      offPeakHeadwayMin: route.offPeakHeadway,
      stations: route.stations.map((rs) => ({
        id: rs.station.id,
        code: rs.station.code,
        name: rs.station.name,
        lat: rs.station.lat,
        lng: rs.station.lng,
        sequence: rs.sequence,
        distanceFromStartKm: Number(rs.distanceFromStartKm),
      })),
      geometry: route.geometry,
    };
  }

  async fares(at = new Date()) {
    const bands = await this.prisma.fareBand.findMany({
      where: { validFrom: { lte: at }, validTo: { gte: at } },
      orderBy: { minKm: 'asc' },
    });
    return {
      items: bands.map((b) => {
        const minKm = Number(b.minKm);
        const maxKm = b.maxKm === null ? null : Number(b.maxKm);
        return {
          label: bandLabel({ minKm, maxKm, peak: 0, offPeak: 0 }),
          minKm,
          maxKm,
          peak: money(decimalToCents(b.peakFare)),
          offPeak: money(decimalToCents(b.offPeakFare)),
          validFrom: b.validFrom.toISOString().slice(0, 10),
          validTo: b.validTo.toISOString().slice(0, 10),
        };
      }),
    };
  }
}
