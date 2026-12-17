import { Body, Controller, Get, Headers, HttpCode, Module, Param, Post, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { CurrentUser, Public, type AuthUser } from '../auth/auth.decorators.js';
import { IdPipe } from '../common/id.pipe.js';
import { clampLimit } from '../common/records.js';
import { CreditService } from './credit.service.js';
import { MockGatewayController } from './mock-gateway.controller.js';
import { MockPaymentProvider } from './mock-payment.provider.js';
import { PAYMENT_METHODS, PAYMENT_PROVIDER } from './payment-provider.js';
import { TopupsService } from './topups.service.js';

class CreateTopupDto {
  @ApiProperty() @IsString() @MaxLength(40) accountId: string;
  // Text with up to two decimals: "50.00". Rejects "10.001", "1e3" and words.
  @ApiProperty({ example: '50.00' }) @IsString() @Matches(/^\d{1,4}(\.\d{1,2})?$/, { message: 'amount must look like 50.00' }) amount: string;
  @ApiProperty({ example: 'Ozow Instant EFT' }) @IsString() @MaxLength(60) method: string;
}

const MINUTE = 60_000;

@ApiTags('Reload')
@ApiBearerAuth()
@Controller()
export class TopupsController {
  constructor(private readonly topups: TopupsService) {}

  @Get('payment-methods')
  paymentMethods() {
    return { items: PAYMENT_METHODS.map((m) => ({ ...m, simulated: true })) };
  }

  @Post('topups')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @Throttle({ default: { limit: 10, ttl: MINUTE, getTracker: (req) => String((req as { user?: AuthUser }).user?.id ?? req.ip) } })
  create(@CurrentUser() user: AuthUser, @Headers('idempotency-key') key: string | undefined, @Body() dto: CreateTopupDto) {
    return this.topups.create(user.id, key, dto);
  }

  @Get('topups')
  list(@CurrentUser() user: AuthUser, @Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    return this.topups.list(user.id, clampLimit(limit), cursor && /^[0-9a-f-]{36}$/i.test(cursor) ? cursor : undefined);
  }

  @Get('topups/:id')
  // The app checks every 2 seconds while a reload is in progress.
  @Throttle({ default: { limit: 120, ttl: MINUTE } })
  get(@CurrentUser() user: AuthUser, @Param('id', new IdPipe()) id: string) {
    return this.topups.get(user.id, id);
  }
}

@ApiTags('Reload')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly topups: TopupsService) {}

  /** Public, but signed. Called by the mock gateway. */
  @Public()
  @SkipThrottle()
  @Post('mock')
  @HttpCode(200)
  receive(@Req() req: RawBodyRequest<Request>) {
    return this.topups.handleWebhook(req.rawBody, req.headers);
  }
}

@Module({
  controllers: [TopupsController, WebhooksController, MockGatewayController],
  providers: [TopupsService, CreditService, { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider }],
  exports: [TopupsService, CreditService],
})
export class PaymentsModule {}

