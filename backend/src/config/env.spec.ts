import { validateEnv } from './env.js';

const good = {
  DATABASE_URL: 'postgresql://localhost/test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  MOCK_GATEWAY_SECRET: 'b'.repeat(32),
  SIMULATOR_ENABLED: 'true',
};

describe('validateEnv', () => {
  it('accepts a safe configuration and fills in defaults', () => {
    const env = validateEnv(good);
    expect(env.PORT).toBe(3000);
    expect(env.SIMULATOR_ENABLED).toBe(true);
    expect(env.PAYMENT_PROVIDER).toBe('mock');
  });

  it('refuses a missing secret', () => {
    expect(() => validateEnv({ ...good, JWT_ACCESS_SECRET: '' })).toThrow(/JWT_ACCESS_SECRET is required/);
  });

  it('refuses a secret shorter than 32 characters', () => {
    expect(() => validateEnv({ ...good, MOCK_GATEWAY_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('refuses the same value for both secrets', () => {
    expect(() => validateEnv({ ...good, MOCK_GATEWAY_SECRET: good.JWT_ACCESS_SECRET })).toThrow(/must be different/);
  });

  it('refuses a provider other than mock', () => {
    expect(() => validateEnv({ ...good, PAYMENT_PROVIDER: 'payfast' })).toThrow(/PAYMENT_PROVIDER/);
  });

  it('never includes secret values in the error', () => {
    const secret = 'super-secret-value';
    try {
      validateEnv({ ...good, JWT_ACCESS_SECRET: secret });
    } catch (e) {
      expect(String(e)).not.toContain(secret);
    }
  });
});
