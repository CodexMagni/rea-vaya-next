import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/auth.decorators.js';

@Controller('health')
@Public()
@SkipThrottle()
export class HealthController {
  /** No database query here: each check would wake Neon and use up free hours. */
  @Get()
  check() {
    return { status: 'ok' };
  }
}
