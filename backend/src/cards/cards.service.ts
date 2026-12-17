import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { decimalToCents, money } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit, isUniqueViolation } from '../common/records.js';
import { MIN_BALANCE_TO_TRAVEL_CENTS } from '../fares/fares.js';
import type { TransportAccount, TransportCard } from '../generated/prisma/client.js';
import { EVENTS, postTransaction } from '../ledger/ledger.js';
import * as operator from './mock-operator.js';
import { DEMO_CARD_REFERENCE } from './transport-provider.js';

/** Something that looks like a real bank or transit card number: 12 to 19 digits. */
const LOOKS_LIKE_REAL_CARD = /^[\d\s-]{12,25}$/;

export function balanceOf(account: Pick<TransportAccount, 'lastKnownBalance' | 'balanceAsOf' | 'currency'>) {
  return { ...money(decimalToCents(account.lastKnownBalance)), asOf: account.balanceAsOf?.toISOString() ?? null };
}

export function cardView(card: TransportCard & { account: TransportAccount }) {
  const cents = decimalToCents(card.account.lastKnownBalance);
  return {
    id: card.id,
    accountId: card.accountId,
    last4: card.last4,
    reference: card.providerRef,
    nickname: card.nickname,
    status: card.status,
    linkedAt: card.linkedAt.toISOString(),
    balance: balanceOf(card.account),
    canTravel: card.status === 'ACTIVE' && cents >= MIN_BALANCE_TO_TRAVEL_CENTS,
    simulated: true,
  };
}

@Injectable()
export class CardsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const cards = await this.prisma.transportCard.findMany({ where: { userId }, include: { account: true }, orderBy: { linkedAt: 'asc' } });
    return cards.map(cardView);
  }

  /** Someone else's card is "not found", never "forbidden". */
  async own(userId: string, id: string) {
    const card = await this.prisma.transportCard.findFirst({ where: { id, userId }, include: { account: true } });
    if (!card) throw new AppError('NOT_FOUND', 'Card not found');
    return card;
  }

  async link(userId: string, rawReference: string) {
    const reference = rawReference.trim().toUpperCase();
    if (LOOKS_LIKE_REAL_CARD.test(rawReference.trim())) {
      // Rejected without being stored or logged (docs/API.md, "Cards and accounts").
      throw new AppError('VALIDATION_FAILED', 'Only demo cards can be linked', {
        reference: ['This looks like a real card number. Only demo references such as DEMO-CARD-0002 can be linked.'],
      });
    }
    if (!DEMO_CARD_REFERENCE.test(reference)) {
      throw new AppError('VALIDATION_FAILED', 'Not a demo card reference', { reference: ['Use a demo reference such as DEMO-CARD-0002'] });
    }

    try {
      const card = await this.prisma.$transaction(async (tx) => {
        const found = await operator.findCard(tx, reference);
        if (!found) throw new AppError('NOT_FOUND', 'No demo card with that reference');
        if (await tx.transportCard.findUnique({ where: { providerRef: reference } })) {
          throw new AppError('CARD_ALREADY_LINKED', 'This card is already linked');
        }

        let account = await tx.transportAccount.findUnique({ where: { providerRef: found.accountRef } });
        if (account && account.userId !== userId) throw new AppError('CARD_ALREADY_LINKED', 'This card is already linked');
        if (!account) {
          account = await tx.transportAccount.create({ data: { userId, providerRef: found.accountRef } });
          await this.recordExistingBalance(tx, account.id, found.accountRef);
        }

        const card = await tx.transportCard.create({
          data: { userId, accountId: account.id, providerRef: reference, last4: found.last4 },
          include: { account: true },
        });
        await audit(tx, { actorId: userId, action: 'card.linked', entity: 'card', entityId: card.id });
        return card;
      });
      return cardView(card);
    } catch (e) {
      // Two people linking the same card at the same moment.
      if (isUniqueViolation(e)) throw new AppError('CARD_ALREADY_LINKED', 'This card is already linked');
      throw e;
    }
  }

  /**
   * The operator already holds money on a card we've never seen. Record it as an
   * opening balance so the ledger agrees with the operator from the start.
   */
  private async recordExistingBalance(tx: Db, accountId: string, accountRef: string) {
    const balance = await operator.getBalance(tx, accountRef);
    if (balance.cents > 0) {
      await postTransaction(tx, {
        type: 'ADJUSTMENT',
        reference: `link:${accountId}:opening`,
        accountId,
        lines: EVENTS.openingBalance(balance.cents),
      });
    }
    await tx.transportAccount.update({ where: { id: accountId }, data: { lastKnownBalance: balance.amount, balanceAsOf: balance.asOf } });
  }

  async rename(userId: string, id: string, nickname: string | null) {
    await this.own(userId, id);
    const card = await this.prisma.transportCard.update({ where: { id }, data: { nickname: nickname?.trim() || null }, include: { account: true } });
    return cardView(card);
  }

  async reportLost(userId: string, id: string) {
    const existing = await this.own(userId, id);
    if (existing.status === 'LOST') return cardView(existing);
    const card = await this.prisma.transportCard.update({ where: { id }, data: { status: 'LOST' }, include: { account: true } });
    await audit(this.prisma, { actorId: userId, action: 'card.blocked', entity: 'card', entityId: id, metadata: { reason: 'LOST' } });
    return cardView(card);
  }

  /** Payments, tap-ins and tap-outs for one card, newest first. */
  async operations(userId: string, id: string, limit: number) {
    const card = await this.own(userId, id);
    const [events, topups] = await Promise.all([
      this.prisma.tripEvent.findMany({
        where: { trip: { cardId: card.id } },
        include: { station: true, trip: { select: { id: true, fare: true, farePeriod: true, status: true } } },
        orderBy: { occurredAt: 'desc' },
        take: limit,
      }),
      this.prisma.topup.findMany({
        where: { accountId: card.accountId, userId, status: { in: ['COMPLETED', 'PAID_CREDIT_PENDING', 'REFUNDED'] } },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);
    const items = [
      ...events.map((e) => ({
        id: e.id,
        type: e.type,
        at: e.occurredAt.toISOString(),
        station: e.station.name,
        tripId: e.trip.id,
        amount: e.type === 'TAP_OUT' && e.trip.fare ? money(-decimalToCents(e.trip.fare)) : null,
        farePeriod: e.trip.farePeriod,
      })),
      ...topups.map((t) => ({
        id: t.id,
        type: 'RELOAD' as const,
        at: (t.completedAt ?? t.createdAt).toISOString(),
        station: null,
        topupId: t.id,
        status: t.status,
        amount: money(decimalToCents(t.amount)),
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit);
    return { items, nextCursor: null, simulated: true };
  }

  async accounts(userId: string) {
    const accounts = await this.prisma.transportAccount.findMany({
      where: { userId },
      include: { cards: { select: { id: true, last4: true, nickname: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return accounts.map((a) => ({
      id: a.id,
      last4: a.providerRef.slice(-4),
      balance: balanceOf(a),
      canTravel: decimalToCents(a.lastKnownBalance) >= MIN_BALANCE_TO_TRAVEL_CENTS,
      cards: a.cards,
      simulated: true,
    }));
  }

  /** Asks the operator for the current balance and updates our copy. */
  async refreshAccount(userId: string, id: string) {
    const account = await this.prisma.transportAccount.findFirst({ where: { id, userId } });
    if (!account) throw new AppError('NOT_FOUND', 'Account not found');
    operator.assertOnline();
    const balance = await operator.getBalance(this.prisma, account.providerRef);
    const updated = await this.prisma.transportAccount.update({
      where: { id },
      data: { lastKnownBalance: balance.amount, balanceAsOf: balance.asOf },
    });
    return { id, balance: balanceOf(updated), simulated: true };
  }
}

