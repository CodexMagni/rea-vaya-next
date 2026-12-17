import { createHmac, timingSafeEqual } from 'node:crypto';

// docs/PAYMENT_INTEGRATION.md, "Signature".
export const MAX_AGE_SECONDS = 300;

export function sign(rawBody: string, timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export function isValidSignature(
  rawBody: string,
  timestamp: string,
  signature: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const age = Math.abs(nowSeconds - Number(timestamp));
  if (!Number.isFinite(age) || age > MAX_AGE_SECONDS) return false;
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;

  const expected = Buffer.from(sign(rawBody, timestamp, secret), 'hex');
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
