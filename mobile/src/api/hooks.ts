// Data for the screens. The main screens keep a copy on the phone, so they still
// open without a connection, with a bar saying when the copy was saved.

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { readJson, writeJson } from '@/lib/storage';
import { api, isOffline } from './client';
import type {
  AppNotification,
  Card,
  Dashboard,
  JourneyOption,
  Me,
  Operation,
  OperatorState,
  Page,
  PaymentMethod,
  Receipt,
  Summary,
  Topup,
  Trip,
  TripResult,
} from './types';

export const CACHE_PREFIX = 'cache:';

interface Saved<T> {
  data: T;
  savedAt: string;
}

export type WithSaved<T> = T & { savedAt?: string };

/** Fetches, saves a copy on success, and falls back to the copy when offline. */
async function cached<T extends object>(key: string, load: () => Promise<T>): Promise<WithSaved<T>> {
  try {
    const data = await load();
    writeJson(CACHE_PREFIX + key, { data, savedAt: new Date().toISOString() } satisfies Saved<T>);
    return data;
  } catch (e) {
    const copy = isOffline(e) ? readJson<Saved<T>>(CACHE_PREFIX + key) : null;
    if (copy) return { ...copy.data, savedAt: copy.savedAt };
    throw e;
  }
}


export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => cached('me', () => api.get<Me>('/users/me')) });
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () => cached('dashboard', () => api.get<Dashboard>('/dashboard')),
    refetchInterval: 60_000,
  });
}

export function useCards() {
  return useQuery({ queryKey: ['cards'], queryFn: () => cached('cards', () => api.get<{ items: Card[] }>('/cards')) });
}

export function useCard(id: string) {
  return useQuery({ queryKey: ['card', id], queryFn: () => api.get<Card>(`/cards/${id}`) });
}

export function useOperations(id: string) {
  return useQuery({ queryKey: ['card', id, 'operations'], queryFn: () => api.get<{ items: Operation[] }>(`/cards/${id}/operations?limit=30`) });
}

export interface TripQuery {
  from?: string;
  to?: string;
  cardId?: string;
  period?: 'PEAK' | 'OFF_PEAK';
  sort?: 'newest' | 'oldest';
}

export function useTrips(filters: TripQuery) {
  const params = Object.entries(filters).filter(([, v]) => v);
  const isDefault = params.length === 0;
  return useInfiniteQuery({
    queryKey: ['trips', filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams([...params, ['limit', '20'], ...(pageParam ? [['cursor', pageParam]] : [])] as [string, string][]);
      const load = () => api.get<Page<Trip>>(`/trips?${qs}`);
      // Keep only the first unfiltered page for offline use.
      return isDefault && !pageParam ? cached('trips', load) : load();
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useReceipt(id: string) {
  return useQuery({ queryKey: ['trip', id], queryFn: () => cached(`trip:${id}`, () => api.get<Receipt>(`/trips/${id}`)) });
}

export function useSummary(by: 'week' | 'month') {
  return useQuery({ queryKey: ['summary', by], queryFn: () => api.get<Summary>(`/trips/summary?by=${by}`) });
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => cached('notifications', () => api.get<Page<AppNotification> & { unreadCount: number }>('/notifications?limit=50')),
    refetchInterval: 30_000,
  });
}

export function usePaymentMethods() {
  return useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => api.get<{ items: PaymentMethod[] }>('/payment-methods').then((r) => r.items),
    staleTime: 24 * 60 * 60 * 1000,
  });
}

/**
 * A reload's status. Polls every 2 seconds for the first 30 seconds, then every
 * 10, and stops once the reload has finished (docs/PAYMENT_INTEGRATION.md).
 */
export function useTopup(id: string, openedAt: number) {
  return useQuery({
    queryKey: ['topup', id],
    queryFn: () => api.get<Topup>(`/topups/${id}`),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      if (s && !['AWAITING_PAYMENT', 'PAID_CREDIT_PENDING'].includes(s)) return false;
      return Date.now() - openedAt < 30_000 ? 2_000 : 10_000;
    },
    refetchIntervalInBackground: false,
  });
}

export function useOperator() {
  return useQuery({ queryKey: ['operator'], queryFn: () => api.get<OperatorState>('/simulator/operator') });
}

export function usePlan(originId?: string, destinationId?: string) {
  return useQuery({
    queryKey: ['plan', originId, destinationId],
    enabled: !!originId && !!destinationId && originId !== destinationId,
    queryFn: () =>
      api.post<{ options: JourneyOption[]; period: 'PEAK' | 'OFF_PEAK'; departAt: string }>('/journeys/plan', { originId, destinationId }, { auth: false }),
  });
}

/** Everything that shows a balance or a trip. */
const MONEY_KEYS: QueryKey[] = [['dashboard'], ['cards'], ['card'], ['trips'], ['summary'], ['notifications']];

export function useRefreshMoney() {
  const qc = useQueryClient();
  return () => Promise.all(MONEY_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

export function useSimulator() {
  const refresh = useRefreshMoney();
  const onSuccess = () => void refresh();
  return {
    tapIn: useMutation({ mutationFn: (b: { cardId: string; stationId: string }) => api.post<{ tripId: string; station: string }>('/simulator/tap-in', b), onSuccess }),
    tapOut: useMutation({ mutationFn: (b: { cardId: string; stationId: string }) => api.post<TripResult>('/simulator/tap-out', b), onSuccess }),
    commute: useMutation({
      mutationFn: (b: { cardId: string; originId: string; destinationId: string }) => api.post<TripResult>('/simulator/commute', b),
      onSuccess,
    }),
  };
}
