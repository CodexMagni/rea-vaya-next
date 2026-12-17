import { Body, CanActivate, Controller, Get, HttpCode, Injectable, Module, Post, Put, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsISO8601, IsString, MaxLength, ValidateIf } from 'class-validator';
import { createHash } from 'node:crypto';
import { CurrentUser, Roles, type AuthUser } from '../auth/auth.decorators.js';
import { AppError } from '../common/app-error.js';
import { decimalToCents, money } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit } from '../common/records.js';
import * as operator from '../cards/mock-operator.js';
import type { Env } from '../config/env.js';
import { farePeriod } from '../fares/fares.js';
import { loadFareBands, loadPlannerRoutes } from '../planner/network-data.js';
import { planOne } from '../planner/planner.js';
import { tapIn, tapOut } from '../trips/trips.js';
import { afterFare } from '../trips/trips.service.js';

const optional = () => ValidateIf((_, v) => v !== undefined);
const MAX_PAST_MS = 30 * 24 * 60 * 60 * 1000;

class TapDto {
  @ApiProperty() @IsString() @MaxLength(40) cardId: string;
  @ApiProperty() @IsString() @MaxLength(40) stationId: string;
  @ApiProperty({ required: false, description: 'Within the last 30 days, never the future' }) @optional() @IsISO8601() at?: string;
}

class CommuteDto {
  @ApiProperty() @IsString() @MaxLength(40) cardId: string;
  @ApiProperty() @IsString() @MaxLength(40) originId: string;
  @ApiProperty() @IsString() @MaxLength(40) destinationId: string;
  @ApiProperty({ required: false }) @optional() @IsISO8601() at?: string;
}

class OperatorDto {
  @ApiProperty() @IsBoolean() online: boolean;
  @ApiProperty({ required: false, description: 'Credit the next reload but lose the reply' }) @optional() @IsBoolean() loseNextReply?: boolean;
}

/** These routes exist only when SIMULATOR_ENABLED=true. */
@Injectable()
class SimulatorEnabled implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}
  canActivate() {
    if (!this.config.get('SIMULATOR_ENABLED', { infer: true })) throw new AppError('NOT_FOUND', 'Not found');
    return true;
  }
}

/** A fixed, made-up validator ID per station, so receipts are stable. */
const deviceFor = (stationCode: string) =>
  `DEMO-VAL-${String(parseInt(createHash('sha256').update(stationCode).digest('hex').slice(0, 6), 16) % 10000).padStart(4, '0')}`;

function checkTime(at: string | undefined, now = new Date()): Date {
  if (!at) return now;
  const d = new Date(at);
  if (d.getTime() > now.getTime() + 60_000 || d.getTime() < now.getTime() - MAX_PAST_MS) {
    throw new AppError('VALIDATION_FAILED', 'at must be within the last 30 days', { at: ['Choose a time in the last 30 days, not in the future'] });
  }
  return d;
}

@ApiTags('Simulator')
@ApiBearerAuth()
@UseGuards(SimulatorEnabled)
@Controller('simulator')
export class SimulatorController {
  constructor(private readonly prisma: PrismaService) {}

  private async ownCard(userId: string, cardId: string) {
    const card = await this.prisma.transportCard.findFirst({ where: { id: cardId, userId } });
    if (!card) throw new AppError('NOT_FOUND', 'Card not found');
    return card;
  }

  private async station(id: string) {
    const station = /^[0-9a-f-]{36}$/i.test(id) ? await this.prisma.station.findUnique({ where: { id } }) : null;
    if (!station) throw new AppError('NOT_FOUND', 'Station not found');
    return station;
  }

  private async balance(accountId: string) {
    const a = await this.prisma.transportAccount.findUniqueOrThrow({ where: { id: accountId } });
    return { ...money(decimalToCents(a.lastKnownBalance)), asOf: a.balanceAsOf?.toISOString() ?? null };
  }

  @Post('tap-in')
  @HttpCode(201)
  async tapIn(@CurrentUser() user: AuthUser, @Body() dto: TapDto) {
    const card = await this.ownCard(user.id, dto.cardId);
    const station = await this.station(dto.stationId);
    const at = checkTime(dto.at);
    operator.assertOnline();
    const trip = await this.prisma.$transaction((tx) => tapIn(tx, { cardId: card.id, stationId: station.id, at, deviceRef: deviceFor(station.code) }));
    return { tripId: trip.id, status: trip.status, station: station.name, at: at.toISOString(), farePeriod: trip.farePeriod, simulated: true };
  }

  @Post('tap-out')
  @HttpCode(200)
  async tapOut(@CurrentUser() user: AuthUser, @Body() dto: TapDto) {
    const card = await this.ownCard(user.id, dto.cardId);
    const station = await this.station(dto.stationId);
    const at = checkTime(dto.at);
    operator.assertOnline();
    return this.finishTrip(user.id, card.id, card.accountId, station, at);
  }

  private async finishTrip(userId: string, cardId: string, accountId: string, station: { id: string; code: string; name: string }, at: Date) {
    const trip = await this.prisma.$transaction(async (tx) => {
      const open = await tx.trip.findFirst({ where: { cardId, status: 'IN_PROGRESS' }, include: { origin: true } });
      if (open && at < open.startedAt) throw new AppError('VALIDATION_FAILED', 'Tap-out before tap-in', { at: ['Tap out after the tap-in time'] });
      const bands = await loadFareBands(tx, open?.startedAt ?? at);
      const done = await tapOut(tx, { cardId, stationId: station.id, at, deviceRef: deviceFor(station.code) }, bands);
      const account = await tx.transportAccount.findUniqueOrThrow({ where: { id: accountId } });
      await afterFare(tx, userId, done, decimalToCents(account.lastKnownBalance), open!.origin.name, station.name);
      return done;
    });
    return {
      tripId: trip.id,
      status: trip.status,
      fare: trip.fare === null ? null : money(decimalToCents(trip.fare)),
      farePeriod: trip.farePeriod,
      distanceKm: Number(trip.distanceKm),
      balance: await this.balance(accountId),
      simulated: true,
    };
  }

  /** Tap in and out in one go: the "Simulate my commute" button. */
  @Post('commute')
  @HttpCode(200)
  async commute(@CurrentUser() user: AuthUser, @Body() dto: CommuteDto) {
    const card = await this.ownCard(user.id, dto.cardId);
    const origin = await this.station(dto.originId);
    const destination = await this.station(dto.destinationId);
    if (origin.id === destination.id) throw new AppError('SAME_STATION', 'Choose a different destination');
    operator.assertOnline();

    const requested = checkTime(dto.at);
    const journey = planOne(await loadPlannerRoutes(this.prisma), origin.id, destination.id, farePeriod(requested), 'TIME')
      ?? planOne(await loadPlannerRoutes(this.prisma), origin.id, destination.id, 'PEAK', 'TIME');
    if (!journey) throw new AppError('NO_ROUTE_FOUND', 'No route joins these stations');
    const rideMs = journey.estimatedMinutes * 60_000;
    // Without a time, the trip ends now; it never ends in the future.
    const start = dto.at ? requested : new Date(Date.now() - rideMs);
    const end = new Date(Math.min(start.getTime() + rideMs, Date.now()));

    await this.prisma.$transaction((tx) => tapIn(tx, { cardId: card.id, stationId: origin.id, at: start, deviceRef: deviceFor(origin.code) }));
    return this.finishTrip(user.id, card.id, card.accountId, destination, end);
  }

  @Get('operator')
  state() {
    return { ...operator.operatorState };
  }

  /** Affects everyone, so admin only. */
  @Put('operator')
  @Roles('ADMIN')
  async setState(@CurrentUser() user: AuthUser, @Body() dto: OperatorDto) {
    operator.operatorState.online = dto.online;
    if (dto.loseNextReply !== undefined) operator.operatorState.loseNextReply = dto.loseNextReply;
    await audit(this.prisma, { actorId: user.id, action: 'admin.operator_state', entity: 'simulator', metadata: { ...operator.operatorState } });
    return { ...operator.operatorState };
  }
}

@Module({ controllers: [SimulatorController], providers: [SimulatorEnabled] })
export class SimulatorModule {}
