import argon2 from 'argon2';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// Password, code and token helpers (docs/SECURITY.md, "Sign-in").

export const MIN_PASSWORD_LENGTH = 10;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });

// A real Argon2id hash of a random value, checked when the email doesn't exist
// so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const target = hash ?? (await getDummyHash());
  const ok = await argon2.verify(target, password).catch(() => false);
  return ok && hash !== null && hash !== undefined;
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Six digits, from a cryptographic source. */
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Codes are short, so they're hashed with a server secret as well as the user ID. */
export const hashOtp = (code: string, userId: string, secret: string) => sha256(`${secret}:${userId}:${code}`);

/** Refresh token: "<sessionId>.<secret>". Only a hash of the whole token is stored. */
export function newRefreshToken(sessionId: string) {
  const token = `${sessionId}.${randomBytes(32).toString('base64url')}`;
  return { token, hash: sha256(token) };
}

export function sessionIdOf(token: string): string | null {
  const id = token.split('.')[0];
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export const normaliseEmail = (email: string) => email.trim().toLowerCase();
