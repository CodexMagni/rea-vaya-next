import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { decimalToCents, fromCents } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit, notify } from '../common/records.js';
import * as operator from '../cards/mock-operator.js';
import { EVENTS, postTransaction } from '../ledger/ledger.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';

/** Waits after failed attempts 1 to 4. The fifth failure ends in completion or a refund. */
export const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000];
export const MAX_CREDIT_ATTEMPTS = 5;

/**
 * Adds paid reloads to the card (docs/PAYMENT_INTEGRATION.md, "Adding money to the card").
 * The reload's ID is the operator's idempotency key on every attempt, so a retry
 * after a lost reply never adds the money twice.
 */
@Injectable()
export class CreditService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Credit');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  /** Free hosting sleeps and stops timers, so also catch up when the API starts. */
  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => void this.runDue(), 2_000).unref();
  }

  @Interval(30_000)
  tick() {
    if (process.env.NODE_ENV === 'test') return;
    void this.runDue();
  }

  /** Expires abandoned checkouts and retries credits that are due. */
  async runDue() {
    if (this.running) return;
    this.running = true;
    try {
      await this.prisma.topup.updateMany({
        where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: new Date() } },
        data: { status: 'EXPIRED' },
      });
      const due = await this.prisma.topup.findMany({
        where: { status: 'PAID_CREDIT_PENDING', OR: [{ nextCreditAt: null }, { nextCreditAt: { lte: new Date() } }] },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      for (const { id } of due) await this.attempt(id);
    } catch (e) {
      this.logger.error(`Credit run failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** One attempt, ignoring the schedule. Returns the reload's status afterwards. */
  async attempt(topupId: string): Promise<string | undefined> {
    const topup = await this.prisma.topup.findUnique({ where: { id: topupId }, include: { account: true } });
    if (!topup || topup.status !== 'PAID_CREDIT_PENDING') return topup?.status;

    try {
      operator.assertOnline();
      // The "remote call", in its own transaction like a separate system would be.
      await this.prisma.$transaction((tx) => operator.applyMovement(tx, topup.account.providerRef, decimalToCents(topup.amount), topup.id));
      if (operator.operatorState.loseNextReply) {
        operator.operatorState.loseNextReply = false;
        throw new Error('The operator credited the card but the reply was lost');
      }
      return await this.complete(topup.id);
    } catch (e) {
      return this.recordFailure(topup.id, (e as Error).message);
    }
  }

  /** Our bookkeeping after the operator confirms. Safe to run twice. */
  private async complete(topupId: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const topup = await lockTopup(tx, topupId);
      if (topup.status !== 'PAID_CREDIT_PENDING') return topup.status;
      const movement = await operator.findMovement(tx, topup.id);
      if (!movement) throw new Error('No operator movement to record');

      const cents = decimalToCents(topup.amount);
      await postTransaction(tx, {
        type: 'RELOAD_CREDITED',
        reference: `topup:${topup.id}:credited`,
        accountId: topup.accountId,
        topupId: topup.id,
        lines: EVENTS.reloadCredited(cents),
      });
      const balance = await operator.getBalance(tx, topup.account.providerRef);
      await tx.transportAccount.update({ where: { id: topup.accountId }, data: { lastKnownBalance: balance.amount, balanceAsOf: balance.asOf } });
      await tx.topup.update({
        where: { id: topup.id },
        data: { status: 'COMPLETED', creditRef: movement.id, completedAt: new Date(), creditAttempts: { increment: 1 }, nextCreditAt: null, failureReason: null },
      });
      await notify(tx, topup.userId, 'RELOAD_COMPLETED', `R${fromCents(cents)} added`, `Your balance is now R${balance.amount}. Ready to travel.`, {
        topupId: topup.id,
      });
      return 'COMPLETED';
    });
  }

  private async recordFailure(topupId: string, reason: string): Promise<string> {
    const topup = await this.prisma.topup.findUniqueOrThrow({ where: { id: topupId } });
    if (topup.status !== 'PAID_CREDIT_PENDING') return topup.status;
    const attempts = topup.creditAttempts + 1;
    this.logger.warn(`Credit attempt ${attempts} for reload ${topupId} failed: ${reason}`);

    if (attempts < MAX_CREDIT_ATTEMPTS) {
      await this.prisma.topup.update({
        where: { id: topupId },
        data: { creditAttempts: attempts, nextCreditAt: new Date(Date.now() + RETRY_DELAYS_MS[attempts - 1]), failureReason: reason.slice(0, 200) },
      });
      return 'PAID_CREDIT_PENDING';
    }

    // Out of attempts: did the operator apply it after all?
    if (await operator.findMovement(this.prisma, topupId)) return this.complete(topupId);
    return this.refund(topupId, reason);
  }

  private async refund(topupId: string, reason: string): Promise<string> {
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { topupId } });
    await this.provider.refund(payment.gatewayRef, `refund:${topupId}`);
    return this.prisma.$transaction(async (tx) => {
      const topup = await lockTopup(tx, topupId);
      if (topup.status !== 'PAID_CREDIT_PENDING') return topup.status;
      const cents = decimalToCents(topup.amount);
      await postTransaction(tx, {
        type: 'REFUND',
        reference: `topup:${topupId}:refunded`,
        accountId: topup.accountId,
        topupId,
        lines: EVENTS.reloadRefunded(cents),
      });
      await tx.topup.update({
        where: { id: topupId },
        data: { status: 'REFUNDED', creditAttempts: MAX_CREDIT_ATTEMPTS, nextCreditAt: null, failureReason: reason.slice(0, 200) },
      });
      await tx.payment.update({ where: { topupId }, data: { status: 'REFUNDED' } });
      await notify(tx, topup.userId, 'RELOAD_REFUNDED', 'Reload refunded', `We couldn't add R${fromCents(cents)} to your card, so we refunded it.`, { topupId });
      await audit(tx, { action: 'payment.refunded', entity: 'topup', entityId: topupId, metadata: { reason: reason.slice(0, 200) } });
      return 'REFUNDED';
    });
  }
}

/** SELECT ... FOR UPDATE, so two workers can't change the same reload at once. */
export async function lockTopup(tx: Db, topupId: string) {
  await tx.$queryRaw`SELECT id FROM topups WHERE id = ${topupId}::uuid FOR UPDATE`;
  return tx.topup.findUniqueOrThrow({ where: { id: topupId }, include: { account: true } });
}
