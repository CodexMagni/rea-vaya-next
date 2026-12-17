import { Controller, Get, Module, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import { AppError } from '../common/app-error.js';
import { IdPipe } from '../common/id.pipe.js';
import { clampLimit } from '../common/records.js';
import { TripsService, type TripFilters } from './trips.service.js';

const UUID = /^[0-9a-f-]{36}$/i;

function parseDate(value: string | undefined, field: string): Date | undefined {
  if (value === undefined || value === '') return undefined;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new AppError('VALIDATION_FAILED', `${field} must be a date`, { [field]: [`${field} must be an ISO date`] });
  return d;
}

@ApiTags('Trips')
@ApiBearerAuth()
@Controller('trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  @ApiQuery({ name: 'from', required: false }) @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'cardId', required: false }) @ApiQuery({ name: 'period', required: false, enum: ['PEAK', 'OFF_PEAK'] })
  @ApiQuery({ name: 'sort', required: false, enum: ['newest', 'oldest'] })
  @ApiQuery({ name: 'limit', required: false }) @ApiQuery({ name: 'cursor', required: false })
  list(
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('cardId') cardId?: string,
    @Query('period') period?: string,
    @Query('sort') sort?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    if (period !== undefined && period !== 'PEAK' && period !== 'OFF_PEAK') {
      throw new AppError('VALIDATION_FAILED', 'Bad period', { period: ['period must be PEAK or OFF_PEAK'] });
    }
    if (sort !== undefined && sort !== 'newest' && sort !== 'oldest') {
      throw new AppError('VALIDATION_FAILED', 'Bad sort', { sort: ['sort must be newest or oldest'] });
    }
    const filters: TripFilters = {
      from: parseDate(from, 'from'),
      to: parseDate(to, 'to'),
      cardId: cardId && UUID.test(cardId) ? cardId : cardId ? '00000000-0000-0000-0000-000000000000' : undefined,
      period: period as TripFilters['period'],
      sort: sort as TripFilters['sort'],
    };
    return this.trips.list(user.id, filters, clampLimit(limit), cursor && UUID.test(cursor) ? cursor : undefined);
  }

  @Get('last')
  last(@CurrentUser() user: AuthUser) {
    return this.trips.last(user.id);
  }

  @Get('summary')
  @ApiQuery({ name: 'by', required: false, enum: ['week', 'month'] })
  summary(@CurrentUser() user: AuthUser, @Query('by') by?: string) {
    return this.trips.summary(user.id, by === 'week' ? 'week' : 'month');
  }

  @Get(':id')
  receipt(@CurrentUser() user: AuthUser, @Param('id', new IdPipe()) id: string) {
    return this.trips.receipt(user.id, id);
  }
}

@Module({ controllers: [TripsController], providers: [TripsService], exports: [TripsService] })
export class TripsModule {}
