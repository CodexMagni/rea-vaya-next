// Money is handled as whole cents in code and NUMERIC(12,2) in the database.
// It travels through the API as text with two decimals: "22.65".

const MONEY_TEXT = /^\d{1,10}(\.\d{1,2})?$/;

/** "22.65" → 2265. Throws on anything that isn't a plain amount. */
export function toCents(text: string): number {
  if (!MONEY_TEXT.test(text)) throw new Error(`Not a money amount: ${text}`);
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** 2265 → "22.65". */
export function fromCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(`Cents must be a whole number: ${cents}`);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Prisma Decimal (or anything with toFixed) → cents, without floating point. */
export function decimalToCents(value: { toFixed(dp: number): string } | string): number {
  const text = typeof value === 'string' ? value : value.toFixed(2);
  const negative = text.startsWith('-');
  const cents = toCents(negative ? text.slice(1) : text);
  return negative ? -cents : cents;
}

export interface Money {
  amount: string;
  currency: 'ZAR';
}

export const money = (cents: number): Money => ({ amount: fromCents(cents), currency: 'ZAR' });
