import { AppError } from '../common/app-error.js';
import { decimalToCents, fromCents, toCents } from '../common/money.js';
import type { Db } from '../common/prisma.js';
import { DEMO_CARD_REFERENCE } from './transport-provider.js';

// The mock operator. Only this file reads or writes the mock_operator_* tables.
// Each function expects to run inside a database transaction.

export async function findCard(db: Db, reference: string) {
  if (!DEMO_CARD_REFERENCE.test(reference)) return null;
  const account = await db.mockOperatorAccount.findFirst({ where: { cards: { has: reference } } });
  return account ? { accountRef: account.ref, last4: reference.slice(-4) } : null;
}

export async function getBalance(db: Db, accountRef: string) {
  const account = await db.mockOperatorAccount.findUnique({ where: { ref: accountRef } });
  if (!account) throw new AppError('NOT_FOUND', `No operator account ${accountRef}`);
  return { cents: decimalToCents(account.balance), amount: fromCents(decimalToCents(account.balance)), asOf: new Date() };
}

/**
 * Applies a balance change once per idempotency key. A repeated key returns the
 * first movement and changes nothing, even if the first reply was lost.
 */
export async function applyMovement(db: Db, accountRef: string, deltaCents: number, idempotencyKey: string) {
  if (!Number.isInteger(deltaCents) || deltaCents === 0) throw new Error(`Invalid movement: ${deltaCents}`);

  const earlier = await db.mockOperatorMovement.findUnique({ where: { idempotencyKey } });
  if (earlier) {
    if (earlier.accountRef !== accountRef || decimalToCents(earlier.delta) !== deltaCents) {
      throw new AppError('IDEMPOTENCY_KEY_REUSED', 'This key was already used for a different movement');
    }
    return earlier;
  }

  if (deltaCents < 0) {
    const { cents } = await getBalance(db, accountRef);
    if (cents + deltaCents < 0) throw new AppError('BALANCE_TOO_LOW', 'Not enough money on the card');
  }

  // The unique key stops a concurrent duplicate; the CHECK constraint stops a negative balance.
  const movement = await db.mockOperatorMovement.create({
    data: { accountRef, idempotencyKey, delta: fromCents(deltaCents) },
  });
  await db.mockOperatorAccount.update({
    where: { ref: accountRef },
    data: { balance: { increment: fromCents(deltaCents) } },
  });
  return movement;
}

export const credit = (db: Db, accountRef: string, amount: string, key: string) =>
  applyMovement(db, accountRef, toCents(amount), key).then((m) => ({ creditRef: m.id }));

export const debit = (db: Db, accountRef: string, amount: string, key: string) =>
  applyMovement(db, accountRef, -toCents(amount), key).then((m) => ({ debitRef: m.id }));

/**
 * Simulator switches. In-memory is enough: there's one API instance, and a
 * restart bringing the operator back online is the friendly default.
 */
export const operatorState = {
  online: true,
  /** Apply the next credit, then fail as if the reply got lost on the way back. */
  loseNextReply: false,
};

export function assertOnline() {
  if (!operatorState.online) throw new AppError('OPERATOR_OFFLINE', 'The transport operator is not responding');
}

export function findMovement(db: Db, idempotencyKey: string) {
  return db.mockOperatorMovement.findUnique({ where: { idempotencyKey } });
}
