// Who is signed in. The access token lives only in memory; the refresh token
// is kept in SecureStore (docs/SECURITY.md). The app holds no other secrets.

import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

const REFRESH_KEY = 'reaVayaNext.refreshToken';

type Status = 'starting' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  accessToken: string | null;
  roles: string[];
  /** The email waiting for a code, carried between the sign-up and code screens. */
  pendingEmail: string | null;
}

export const useAuth = create<AuthState>(() => ({ status: 'starting', accessToken: null, roles: [], pendingEmail: null }));

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

/** Roles from the token, for showing admin-only controls. The server checks them again. */
function rolesOf(accessToken: string): string[] {
  try {
    const part = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
    return Array.isArray(json.roles) ? json.roles : [];
  } catch {
    return [];
  }
}

export async function saveSession(tokens: Tokens) {
  await SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken);
  useAuth.setState({ status: 'signedIn', accessToken: tokens.accessToken, roles: rolesOf(tokens.accessToken), pendingEmail: null });
}

export const readRefreshToken = () => SecureStore.getItemAsync(REFRESH_KEY);

export async function forgetSession() {
  await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
  useAuth.setState({ status: 'signedOut', accessToken: null, roles: [] });
}

export const isAdmin = (roles: string[]) => roles.includes('ADMIN');
