// Fetch wrapper for the Rea Vaya Next API. Errors arrive as
// { code, message, fields, requestId }; the app picks its wording from `code`
// and never shows the server's `message`.

import { forgetSession, readRefreshToken, saveSession, useAuth, type Tokens } from '@/store/auth';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fields: Record<string, string[]> = {},
  ) {
    super(code);
  }
}

export const isOffline = (e: unknown) => e instanceof ApiError && e.code === 'NETWORK';

interface Options {
  body?: unknown;
  headers?: Record<string, string>;
  /** Send the access token. Default true. */
  auth?: boolean;
  signal?: AbortSignal;
}

async function send(method: string, path: string, token: string | null, o: Options): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...o.headers,
      },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      signal: o.signal,
    });
  } catch {
    throw new ApiError(0, 'NETWORK');
  }
}

async function errorOf(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as { code?: string; fields?: Record<string, string[]> };
  return new ApiError(res.status, body.code ?? 'UNKNOWN', body.fields ?? {});
}

let refreshing: Promise<string | null> | null = null;

/**
 * Swaps the refresh token for a new pair. Several requests that fail at once
 * share one refresh: a second refresh with the same token would look like
 * theft and end every session.
 */
export function refreshAccess(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await readRefreshToken();
      if (!refreshToken) {
        await forgetSession();
        return null;
      }
      const res = await send('POST', '/auth/refresh', null, { body: { refreshToken } });
      if (!res.ok) {
        // 401: the session ended. Anything else: try again later.
        if (res.status === 401) await forgetSession();
        throw await errorOf(res);
      }
      const tokens = (await res.json()) as Tokens;
      await saveSession(tokens);
      return tokens.accessToken;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function request<T>(method: string, path: string, o: Options = {}): Promise<T> {
  const auth = o.auth ?? true;
  let token = auth ? useAuth.getState().accessToken : null;
  if (auth && !token) token = await refreshAccess();
  if (auth && !token) throw new ApiError(401, 'NOT_SIGNED_IN');

  let res = await send(method, path, token, o);
  if (res.status === 401 && auth) {
    token = await refreshAccess();
    if (!token) throw new ApiError(401, 'SESSION_EXPIRED');
    res = await send(method, path, token, o);
  }
  if (!res.ok) throw await errorOf(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, o?: Options) => request<T>('GET', path, o),
  post: <T>(path: string, body?: unknown, o?: Options) => request<T>('POST', path, { ...o, body }),
  patch: <T>(path: string, body?: unknown, o?: Options) => request<T>('PATCH', path, { ...o, body }),
  put: <T>(path: string, body?: unknown, o?: Options) => request<T>('PUT', path, { ...o, body }),
  delete: <T>(path: string, o?: Options) => request<T>('DELETE', path, o),
};

/** Kept for the public network screens. */
export const apiGet = <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, { auth: false, signal });

const MESSAGES: Record<string, string> = {
  NETWORK: "Can't reach the demo server. It may be waking up, which can take a minute.",
  NOT_FOUND: "We couldn't find that.",
  TOO_MANY_REQUESTS: 'Too many tries. Wait a moment and try again.',
  WRONG_CREDENTIALS: "That email and password don't match.",
  EMAIL_NOT_CONFIRMED: 'Confirm your email first. We sent you a new code.',
  CODE_INVALID: "That code isn't right or has expired.",
  SESSION_EXPIRED: 'You were signed out. Sign in again.',
  NOT_SIGNED_IN: 'Sign in to continue.',
  CARD_ALREADY_LINKED: 'That card is already linked to an account.',
  CARD_BLOCKED: 'This card is blocked.',
  BALANCE_TOO_LOW: 'You need at least R30.00 on the card to tap in. Reload first.',
  TRIP_ALREADY_OPEN: 'This card already has a trip in progress. Tap out first.',
  NO_OPEN_TRIP: 'There is no trip to tap out of. Tap in first.',
  SAME_STATION: 'Choose a different destination.',
  NO_ROUTE_FOUND: 'No Rea Vaya route joins these stations.',
  OPERATOR_OFFLINE: "The bus operator isn't answering right now. Try again in a few minutes.",
  IDEMPOTENCY_KEY_REUSED: 'This reload was already started with different details. Start again.',
  SIMULATOR_DISABLED: 'The tap simulator is switched off on this server.',
};

/** Plain words for an error. Field errors are shown next to their fields instead. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (MESSAGES[error.code]) return MESSAGES[error.code];
    if (error.code === 'VALIDATION_FAILED') return Object.values(error.fields)[0]?.[0] ?? 'Check the details and try again.';
  }
  return 'Something went wrong. Please try again.';
}

/** The first message for one field, for showing under an input. */
export const fieldError = (error: unknown, field: string) => (error instanceof ApiError ? error.fields[field]?.[0] : undefined);
