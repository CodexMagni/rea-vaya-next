import type { Db } from './prisma.js';
import type { Prisma } from '../generated/prisma/client.js';

// Small write helpers shared by several modules.

/** docs/SECURITY.md lists what goes here: sign-ins, password changes, cards, refunds, rejected payments, admin actions. */
export function audit(
  db: Db,
  entry: { actorId?: string | null; action: string; entity: string; entityId?: string | null; metadata?: Prisma.InputJsonValue },
) {
  return db.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
    },
  });
}

export type NotificationType = 'RELOAD_COMPLETED' | 'RELOAD_REFUNDED' | 'RELOAD_FAILED' | 'LOW_BALANCE' | 'TRIP_COMPLETED' | 'TRIP_MISSING_TAP_OUT';

export function notify(db: Db, userId: string, type: NotificationType, title: string, body: string, data?: Prisma.InputJsonValue) {
  return db.notification.create({ data: { userId, type, title, body, data } });
}

/** Cursor pagination: `?limit=20&cursor=<id>` returns `{ items, nextCursor }`. */
export function page<T extends { id: string }>(rows: T[], limit: number) {
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items, nextCursor: more ? items[items.length - 1].id : null };
}

export function pageArgs(limit: number, cursor?: string) {
  return { take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) };
}

export function clampLimit(raw: unknown, fallback = 20, max = 100): number {
  const n = Number(raw ?? fallback);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

/** Prisma's unique-constraint error. */
export const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === 'P2002';
