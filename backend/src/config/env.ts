// Checked once at startup. The API refuses to run with unsafe settings
// (see docs/SECURITY.md, "At startup").

export interface Env {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  DATABASE_URL: string;
  PUBLIC_API_URL: string;
  JWT_ACCESS_SECRET: string;
  MOCK_GATEWAY_SECRET: string;
  ACCESS_TOKEN_MINUTES: number;
  REFRESH_TOKEN_DAYS: number;
  OTP_DELIVERY: 'console';
  PAYMENT_PROVIDER: 'mock';
  TRANSPORT_PROVIDER: 'mock';
  SIMULATOR_ENABLED: boolean;
}

const MIN_SECRET_LENGTH = 32;

export function validateEnv(raw: Record<string, unknown>): Env {
  const problems: string[] = [];
  const str = (key: string, fallback?: string): string => {
    const value = raw[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (fallback !== undefined) return fallback;
    problems.push(`${key} is required`);
    return '';
  };
  const int = (key: string, fallback: number): number => {
    const value = raw[key];
    if (value === undefined || value === '') return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) problems.push(`${key} must be a positive whole number`);
    return n;
  };
  const oneOf = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const value = str(key, fallback) as T;
    if (!allowed.includes(value)) problems.push(`${key} must be one of: ${allowed.join(', ')}`);
    return value;
  };

  const env: Env = {
    NODE_ENV: oneOf('NODE_ENV', ['development', 'production', 'test'], 'development'),
    PORT: int('PORT', 3000),
    DATABASE_URL: str('DATABASE_URL'),
    PUBLIC_API_URL: str('PUBLIC_API_URL', 'http://localhost:3000'),
    JWT_ACCESS_SECRET: str('JWT_ACCESS_SECRET'),
    MOCK_GATEWAY_SECRET: str('MOCK_GATEWAY_SECRET'),
    ACCESS_TOKEN_MINUTES: int('ACCESS_TOKEN_MINUTES', 15),
    REFRESH_TOKEN_DAYS: int('REFRESH_TOKEN_DAYS', 30),
    OTP_DELIVERY: oneOf('OTP_DELIVERY', ['console'], 'console'),
    PAYMENT_PROVIDER: oneOf('PAYMENT_PROVIDER', ['mock'], 'mock'),
    TRANSPORT_PROVIDER: oneOf('TRANSPORT_PROVIDER', ['mock'], 'mock'),
    SIMULATOR_ENABLED: String(raw.SIMULATOR_ENABLED ?? 'false').toLowerCase() === 'true',
  };

  for (const key of ['JWT_ACCESS_SECRET', 'MOCK_GATEWAY_SECRET'] as const) {
    if (env[key] && env[key].length < MIN_SECRET_LENGTH) {
      problems.push(`${key} must be at least ${MIN_SECRET_LENGTH} characters`);
    }
  }
  if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.MOCK_GATEWAY_SECRET) {
    problems.push('JWT_ACCESS_SECRET and MOCK_GATEWAY_SECRET must be different');
  }
  if (env.SIMULATOR_ENABLED && (env.PAYMENT_PROVIDER !== 'mock' || env.TRANSPORT_PROVIDER !== 'mock')) {
    problems.push('SIMULATOR_ENABLED=true needs PAYMENT_PROVIDER=mock and TRANSPORT_PROVIDER=mock');
  }

  if (problems.length) {
    // Names only: never print the values, which may be secrets.
    throw new Error(`Configuration is not safe to start with:\n - ${problems.join('\n - ')}`);
  }
  return env;
}
