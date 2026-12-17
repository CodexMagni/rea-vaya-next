import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { AppError } from '../common/app-error.js';
import type { Env } from '../config/env.js';
import type { PaymentProvider, WebhookResult } from './payment-provider.js';
import { isValidSignature } from './signature.js';

const header = (headers: Record<string, string | string[] | undefined>, name: string) => {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
};

/** The API's side of the mock gateway: it creates checkouts and checks its notifications. */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'MOCK' as const;
  private readonly logger = new Logger('MockGateway');

  constructor(private readonly config: ConfigService<Env, true>) {}

  async createCheckout(_: { topupId: string; amount: string; currency: 'ZAR'; returnUrl: string }) {
    const gatewayRef = `mg_${randomBytes(12).toString('base64url')}`;
    return { gatewayRef, checkoutUrl: this.checkoutUrlFor(gatewayRef) };
  }

  checkoutUrlFor(gatewayRef: string) {
    return `${this.config.get('PUBLIC_API_URL', { infer: true }).replace(/\/$/, '')}/mock-gateway/checkout/${gatewayRef}`;
  }

  async readWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookResult> {
    const timestamp = header(headers, 'x-mock-timestamp') ?? '';
    const signature = header(headers, 'x-mock-signature') ?? '';
    const secret = this.config.get('MOCK_GATEWAY_SECRET', { infer: true });
    // Checked on the raw bytes, before anything else is read.
    if (!isValidSignature(rawBody.toString('utf8'), timestamp, signature, secret)) {
      throw new AppError('INVALID_SIGNATURE', 'Signature check failed');
    }
    const body = JSON.parse(rawBody.toString('utf8')) as Partial<WebhookResult>;
    if (
      typeof body.eventId !== 'string' ||
      typeof body.gatewayRef !== 'string' ||
      !['SUCCEEDED', 'FAILED', 'CANCELLED'].includes(body.status as string) ||
      typeof body.amount !== 'string' ||
      typeof body.currency !== 'string'
    ) {
      throw new AppError('VALIDATION_FAILED', 'Malformed notification');
    }
    return body as WebhookResult;
  }

  async refund(gatewayRef: string, idempotencyKey: string) {
    // A real gateway would be called here with the key. The mock just agrees.
    this.logger.log(`Refund ${gatewayRef} (key ${idempotencyKey})`);
  }
}
