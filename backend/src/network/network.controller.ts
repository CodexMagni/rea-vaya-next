import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.decorators.js';
import { AppError } from '../common/app-error.js';
import { NetworkService } from './network.service.js';

// Public, and rarely changes. Express adds an ETag to each GET response, so the
// app can send If-None-Match and get a 304 for its saved copy.
@ApiTags('Network')
@Public()
@Controller()
export class NetworkController {
  constructor(private readonly network: NetworkService) {}

  @Get('stations')
  @ApiQuery({ name: 'near', required: false, example: '-26.2041,28.0473' })
  stations(@Query('near') near?: string) {
    return this.network.stations(near === undefined ? undefined : parseNear(near));
  }

  @Get('routes')
  routes() {
    return this.network.routes();
  }

  @Get('routes/:code')
  route(@Param('code') code: string) {
    return this.network.route(code);
  }

  @Get('fares')
  fares() {
    return this.network.fares();
  }
}

function parseNear(text: string): { lat: number; lng: number } {
  const [lat, lng] = text.split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new AppError('VALIDATION_FAILED', 'near must be "lat,lng"', { near: ['near must be "lat,lng"'] });
  }
  return { lat, lng };
}
