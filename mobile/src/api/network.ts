import { useQueries, useQuery } from '@tanstack/react-query';
import { apiGet } from './client';
import type { RouteDetail, RouteSummary, Station } from './types';

// Stations and routes rarely change, so keep them for a day.
const DAY = 24 * 60 * 60 * 1000;

export function useStations() {
  return useQuery({
    queryKey: ['stations'],
    queryFn: ({ signal }) => apiGet<{ items: Station[] }>('/stations', signal).then((r) => r.items),
    staleTime: DAY,
  });
}

export function useRoutes() {
  const list = useQuery({
    queryKey: ['routes'],
    queryFn: ({ signal }) => apiGet<{ items: RouteSummary[] }>('/routes', signal).then((r) => r.items),
    staleTime: DAY,
  });
  const details = useQueries({
    queries: (list.data ?? []).map((r) => ({
      queryKey: ['route', r.code],
      queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<RouteDetail>(`/routes/${r.code}`, signal),
      staleTime: DAY,
    })),
  });
  return {
    routes: details.map((d) => d.data).filter((d): d is RouteDetail => !!d),
    isLoading: list.isLoading || details.some((d) => d.isLoading),
    error: list.error ?? details.find((d) => d.error)?.error ?? null,
    refetch: () => list.refetch(),
  };
}
