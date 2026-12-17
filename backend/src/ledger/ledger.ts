import { fromCents } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import type { LedgerAccount, TransactionType } from '../generated/prisma/client.js';

// Double-entry, append-only ledger (docs/DATABASE.md, "Ledger").
// The database checks the same rules again with triggers.

export interface LedgerLine {
  account: LedgerAccount;
  side: 'DEBIT' | 'CREDIT';
  cents: number;
}

export interface PostInput {
  type: TransactionType;
  /** Predictable and unique, such as `trip:<id>:fare`, so an event can't be recorded twice. */
  reference: string;
  accountId?: string;
  topupId?: string;
  tripId?: string;
  occurredAt?: Date;
  lines: LedgerLine[];
}

/** The standard pairs: each event moves money from one ledger account to another. */
export const EVENTS = {
  paymentReceived: (cents: number): LedgerLine[] => pair('GATEWAY_CLEARING', 'RELOAD_SUSPENSE', cents),
  reloadCredited: (cents: number): LedgerLine[] => pair('RELOAD_SUSPENSE', 'COMMUTER_BALANCE', cents),
  fareCharged: (cents: number): LedgerLine[] => pair('COMMUTER_BALANCE', 'FARE_REVENUE', cents),
  reloadRefunded: (cents: number): LedgerLine[] => pair('RELOAD_SUSPENSE', 'GATEWAY_CLEARING', cents),
  openingBalance: (cents: number): LedgerLine[] => pair('GATEWAY_CLEARING', 'COMMUTER_BALANCE', cents),
};

function pair(debit: LedgerAccount, credit: LedgerAccount, cents: number): LedgerLine[] {
  return [
    { account: debit, side: 'DEBIT', cents },
    { account: credit, side: 'CREDIT', cents },
  ];
}

export function assertBalanced(lines: LedgerLine[]): void {
  if (lines.length < 2) throw new Error('A ledger transaction needs at least two lines');
  let diff = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.cents) || line.cents <= 0) throw new Error(`Ledger amounts must be positive whole cents: ${line.cents}`);
    diff += line.side === 'DEBIT' ? line.cents : -line.cents;
  }
  if (diff !== 0) throw new Error(`Ledger transaction is unbalanced by ${diff} cents`);
}

/**
 * Writes one ledger transaction. Call it inside a database transaction together
 * with the change it records. Returns the existing transaction if this reference
 * was already posted, so running the same step twice is safe.
 */
export async function postTransaction(db: Db, input: PostInput) {
  assertBalanced(input.lines);

  const existing = await db.transaction.findUnique({ where: { reference: input.reference } });
  if (existing) return existing;

  const tx = await db.transaction.create({
    data: {
      type: input.type,
      reference: input.reference,
      accountId: input.accountId,
      topupId: input.topupId,
      tripId: input.tripId,
      occurredAt: input.occurredAt,
    },
  });
  await db.ledgerEntry.createMany({
    data: input.lines.map((l) => ({
      transactionId: tx.id,
      account: l.account,
      side: l.side,
      amount: fromCents(l.cents),
    })),
  });
  return tx;
}
