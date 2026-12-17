import { isValidSignature, sign } from './signature.js';

const secret = 'x'.repeat(40);
const body = '{"eventId":"evt_1"}';
const now = 1_800_000_000;

describe('webhook signatures', () => {
  it('accepts a fresh, correct signature', () => {
    expect(isValidSignature(body, String(now), sign(body, String(now), secret), secret, now)).toBe(true);
  });

  it('rejects a changed body', () => {
    const sig = sign(body, String(now), secret);
    expect(isValidSignature(body.replace('1', '2'), String(now), sig, secret, now)).toBe(false);
  });

  it('rejects the wrong secret', () => {
    expect(isValidSignature(body, String(now), sign(body, String(now), 'y'.repeat(40)), secret, now)).toBe(false);
  });

  it('rejects a message over five minutes old, or from the future', () => {
    const old = String(now - 301);
    expect(isValidSignature(body, old, sign(body, old, secret), secret, now)).toBe(false);
    const future = String(now + 301);
    expect(isValidSignature(body, future, sign(body, future, secret), secret, now)).toBe(false);
  });

  it('rejects garbage without throwing', () => {
    expect(isValidSignature(body, 'abc', 'zz', secret, now)).toBe(false);
    expect(isValidSignature(body, String(now), 'abcd', secret, now)).toBe(false);
  });
});
