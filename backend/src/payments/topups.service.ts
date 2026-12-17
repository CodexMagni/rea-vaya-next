import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { decimalToCents, fromCents, money, toCents } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit, isUniqueViolation, page, pageArgs } from '../common/records.js';
import { balanceOf } from '../cards/cards.service.js';
import type { Payment, Topup, TransportAccount } from '../generated/prisma/client.js';
import { EVENTS, postTransaction } from '../ledger/ledger.js';
import { CreditService, lockTopup } from './credit.service.js';
import { PAYMENT_METHODS, PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';

export const MIN_TOPUP_CENTS = 1000;
export const MAX_TOPUP_CENTS = 200000;
const CHECKOUT_MINUTES = 30;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;

type TopupWithRelations = Topup & { payment: Payment | null; account: TransportAccount };

@Injectable()
export class TopupsService {
  private readonly logger = new Logger('Topups');

  constructor(
    private readonly prisma: PrismaService,
    private readonly credit: CreditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  view(t: TopupWithRelations) {
    return {
      id: t.id,
      status: t.status,
      ...money(decimalToCents(t.amount)),
      method: t.methodLabel,
      checkoutUrl: t.status === 'AWAITING_PAYMENT' && t.payment ? this.provider.checkoutUrlFor(t.payment.gatewayRef) : null,
      expiresAt: t.expiresAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
      completedAt: t.completedAt?.toISOString() ?? null,
      creditAttempts: t.creditAttempts,
      account: { id: t.accountId, last4: t.account.providerRef.slice(-4), balance: balanceOf(t.account) },
      simulated: true,
    };
  }

  async create(userId: string, idempotencyKey: string | undefined, input: { accountId: string; amount: string; method: string }) {
    if (!idempotencyKey || !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new AppError('VALIDATION_FAILED', 'Idempotency-Key header is required', { idempotencyKey: ['Send an Idempotency-Key header'] });
    }
    const cents = toCents(input.amount);
    if (cents < MIN_TOPUP_CENTS || cents > MAX_TOPUP_CENTS) {
      throw new AppError('VALIDATION_FAILED', 'Amount out of range', { amount: ['Reload between R10.00 and R2,000.00'] });
    }
    const method = PAYMENT_METHODS.find((m) => m.id === input.method || m.label === input.method);
    if (!method) throw new AppError('VALIDATION_FAILED', 'Unknown payment method', { method: ['Choose one of the listed methods'] });

    const account = await this.prisma.transportAccount.findFirst({ where: { id: input.accountId, userId } });
    if (!account) throw new AppError('NOT_FOUND', 'Account not found');

    const existing = await this.findByKey(userId, idempotencyKey);
    if (existing) return this.sameOrConflict(existing, account.id, cents, method.label);

    try {
      const topup = await this.prisma.$transaction(async (tx) => {
        const topup = await tx.topup.create({
          data: {
            userId,
            accountId: account.id,
            idempotencyKey,
            amount: fromCents(cents),
            methodLabel: method.label,
            expiresAt: new Date(Date.now() + CHECKOUT_MINUTES * 60_000),
          },
        });
        const checkout = await this.provider.createCheckout({
          topupId: topup.id,
          amount: fromCents(cents),
          currency: 'ZAR',
          returnUrl: `reavayanext://reload/${topup.id}`,
        });
        await tx.payment.create({ data: { topupId: topup.id, provider: this.provider.name, gatewayRef: checkout.gatewayRef, amount: fromCents(cents) } });
        return tx.topup.findUniqueOrThrow({ where: { id: topup.id }, include: { payment: true, account: true } });
      });
      return this.view(topup);
    } catch (e) {
      // Pay pressed twice quickly: the second request lost the race on (user, key).
      if (!isUniqueViolation(e)) throw e;
      const winner = await this.findByKey(userId, idempotencyKey);
      if (!winner) throw e;
      return this.sameOrConflict(winner, account.id, cents, method.label);
    }
  }

  private findByKey(userId: string, idempotencyKey: string) {
    return this.prisma.topup.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { payment: true, account: true },
    });
  }

  private sameOrConflict(existing: TopupWithRelations, accountId: string, cents: number, method: string) {
    const same = existing.accountId === accountId && decimalToCents(existing.amount) === cents && existing.methodLabel === method;
    if (!same) throw new AppError('IDEMPOTENCY_KEY_REUSED', 'This key was used for a different reload');
    return this.view(existing);
  }

  async get(userId: string, id: string) {
    let topup = await this.prisma.topup.findFirst({ where: { id, userId }, include: { payment: true, account: true } });
    if (!topup) throw new AppError('NOT_FOUND', 'Reload not found');

    if (topup.status === 'AWAITING_PAYMENT' && topup.expiresAt < new Date()) {
      await this.prisma.topup.updateMany({ where: { id, status: 'AWAITING_PAYMENT' }, data: { status: 'EXPIRED' } });
    }
    // Someone is looking at a pending reload: try now rather than waiting for the timer.
    if (topup.status === 'PAID_CREDIT_PENDING' && (!topup.nextCreditAt || topup.nextCreditAt <= new Date())) {
      await this.credit.attempt(id);
    }
    topup = await this.prisma.topup.findUniqueOrThrow({ where: { id }, include: { payment: true, account: true } });
    return this.view(topup);
  }

  async list(userId: string, limit: number, cursor?: string) {
    const rows = await this.prisma.topup.findMany({
      where: { userId },
      include: { payment: true, account: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...pageArgs(limit, cursor),
    });
    const p = page(rows, limit);
    return { items: p.items.map((t) => this.view(t)), nextCursor: p.nextCursor, simulated: true };
  }

  /** docs/PAYMENT_INTEGRATION.md, "Handling a notification", steps 1 to 9. */
  async handleWebhook(rawBody: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    // 1. Signature on the raw body, before reading anything else.
    let event;
    try {
      event = await this.provider.readWebhook(rawBody ?? Buffer.alloc(0), headers);
    } catch (e) {
      await audit(this.prisma, {
        action: 'payment.webhook_rejected',
        entity: 'webhook',
        metadata: { provider: this.provider.name, reason: (e as AppError).code ?? 'UNREADABLE' },
      });
      if (e instanceof AppError) throw e;
      throw new AppError('INVALID_SIGNATURE', 'Unreadable notification');
    }

    // 2 to 8 in one transaction. Any error rolls back everything, including the saved event.
    const outcome = await this.prisma.$transaction(async (tx) => {
      // 3. Save the event; a repeat stops here.
      const saved = await tx.webhookEvent.createMany({
        data: [{ provider: this.provider.name, eventId: event.eventId, payload: JSON.parse(rawBody!.toString('utf8')) }],
        skipDuplicates: true,
      });
      if (saved.count === 0) return { result: 'DUPLICATE' as const };

      const finish = async (result: string, credit?: string) => {
        await tx.webhookEvent.update({
          where: { provider_eventId: { provider: this.provider.name, eventId: event.eventId } },
          data: { processedAt: new Date(), result },
        });
        return { result, credit };
      };

      // 4. Find the payment and lock its reload.
      const payment = await tx.payment.findUnique({ where: { provider_gatewayRef: { provider: this.provider.name, gatewayRef: event.gatewayRef } } });
      if (!payment) return finish('UNKNOWN_PAYMENT');
      const topup = await lockTopup(tx, payment.topupId);

      // 5. Amount and currency must match what we asked for.
      let paidCents: number | null = null;
      try {
        paidCents = toCents(event.amount);
      } catch {
        paidCents = null;
      }
      if (paidCents !== decimalToCents(topup.amount) || event.currency !== topup.currency) {
        await audit(tx, {
          action: 'payment.amount_mismatch',
          entity: 'topup',
          entityId: topup.id,
          metadata: { expected: fromCents(decimalToCents(topup.amount)), received: String(event.amount).slice(0, 20), currency: String(event.currency).slice(0, 5) },
        });
        return finish('AMOUNT_MISMATCH');
      }

      // 6 and 7. Only allowed changes. A late payment after expiry is still accepted: the money was taken.
      if (event.status === 'SUCCEEDED' && (topup.status === 'AWAITING_PAYMENT' || topup.status === 'EXPIRED')) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED' } });
        await tx.topup.update({ where: { id: topup.id }, data: { status: 'PAID_CREDIT_PENDING', nextCreditAt: new Date() } });
        await postTransaction(tx, {
          type: 'PAYMENT_RECEIVED',
          reference: `topup:${topup.id}:paid`,
          accountId: topup.accountId,
          topupId: topup.id,
          lines: EVENTS.paymentReceived(paidCents),
        });
        return finish('PAID', topup.id);
      }
      if (event.status === 'FAILED' && topup.status === 'AWAITING_PAYMENT') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
        await tx.topup.update({ where: { id: topup.id }, data: { status: 'FAILED', failureReason: 'Declined' } });
        return finish('FAILED');
      }
      if (event.status === 'CANCELLED' && topup.status === 'AWAITING_PAYMENT') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'CANCELLED' } });
        await tx.topup.update({ where: { id: topup.id }, data: { status: 'CANCELLED' } });
        return finish('CANCELLED');
      }
      return finish(`IGNORED_${event.status}_WHILE_${topup.status}`);
    });

    // 9. After the commit, credit the card. Never inside the transaction.
    if ('credit' in outcome && outcome.credit) {
      void this.credit.attempt(outcome.credit).catch((e) => this.logger.error(`Credit after payment failed: ${(e as Error).message}`));
    }
    return { received: true, result: outcome.result };
  }
}
