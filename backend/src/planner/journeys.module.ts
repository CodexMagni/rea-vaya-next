import { Body, Controller, HttpCode, Module, Post } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsISO8601, IsString, MaxLength, ValidateIf } from 'class-validator';
import { Public } from '../auth/auth.decorators.js';
import { AppError } from '../common/app-error.js';
import { money } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { fareCents, farePeriod } from '../fares/fares.js';
import { loadFareBands, loadPlannerRoutes } from './network-data.js';
import { plan } from './planner.js';

class PlanDto {
  @ApiProperty() @IsString() @MaxLength(40) originId: string;
  @ApiProperty() @IsString() @MaxLength(40) destinationId: string;
  @ApiProperty({ required: false, example: '2026-10-28T05:59:00Z' }) @ValidateIf((_, v) => v !== undefined) @IsISO8601() departAt?: string;
}

@ApiTags('Network')
@Controller('journeys')
export class JourneysController {
  constructor(private readonly prisma: PrismaService) {}

  /** Up to three options. Times are estimates (25 km/h average), so the app labels them "est.". */
  @Public()
  @Post('plan')
  @HttpCode(200)
  async plan(@Body() dto: PlanDto) {
    if (dto.originId === dto.destinationId) throw new AppError('SAME_STATION', 'Choose a different destination');
    const departAt = dto.departAt ? new Date(dto.departAt) : new Date();
    const routes = await loadPlannerRoutes(this.prisma);
    const known = new Set(routes.flatMap((r) => r.stations.map((s) => s.id)));
    if (!known.has(dto.originId) || !known.has(dto.destinationId)) throw new AppError('NOT_FOUND', 'Station not found');

    const period = farePeriod(departAt);
    const bands = await loadFareBands(this.prisma, departAt);
    const options = plan(routes, dto.originId, dto.destinationId, period, (km) => fareCents(km, departAt, bands));
    if (!options.length) throw new AppError('NO_ROUTE_FOUND', 'No route joins these stations at that time');

    return {
      departAt: departAt.toISOString(),
      period,
      options: options.map((o) => ({
        label: o.label,
        estimatedMinutes: o.estimatedMinutes,
        distanceKm: o.distanceKm,
        changes: o.changes,
        fare: { ...money(o.fareCents), period },
        legs: o.legs,
        path: o.path,
      })),
      estimate: true,
    };
  }
}

@Module({ controllers: [JourneysController] })
export class JourneysModule {}
