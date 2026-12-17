import { router } from 'expo-router';
import { ArrowUpDown } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { describeError } from '@/api/client';
import { useCards, useSummary, useTrips, type TripQuery } from '@/api/hooks';
import type { FarePeriod, Trip } from '@/api/types';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, OfflineBar, Skeleton } from '@/components/States';
import { TripRow } from '@/components/TripRow';
import { day } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

type Range = 'ALL' | '7D' | '30D' | 'MONTH';
const RANGES: { id: Range; label: string }[] = [
  { id: 'ALL', label: 'All time' },
  { id: '7D', label: '7 days' },
  { id: '30D', label: '30 days' },
  { id: 'MONTH', label: 'This month' },
];
const PERIODS: { id: 'ALL' | FarePeriod; label: string }[] = [
  { id: 'ALL', label: 'All fares' },
  { id: 'PEAK', label: 'Peak' },
  { id: 'OFF_PEAK', label: 'Off-peak' },
];

function since(range: Range): string | undefined {
  const now = new Date();
  if (range === '7D') return new Date(now.getTime() - 7 * 86_400_000).toISOString();
  if (range === '30D') return new Date(now.getTime() - 30 * 86_400_000).toISOString();
  // The first of the month in Johannesburg (UTC+2).
  if (range === 'MONTH') {
    const local = new Date(now.getTime() + 2 * 3_600_000);
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 2 * 3_600_000).toISOString();
  }
  return undefined;
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      className={cn('min-h-[40px] justify-center rounded-xl px-4', selected ? 'bg-reaBlueDark' : 'bg-surfaceHover')}
    >
      <Text className={cn('text-xs font-bold', selected ? 'text-white' : 'text-ink')}>{label}</Text>
    </Pressable>
  );
}

export default function TripsScreen() {
  const colors = usePalette();
  const [period, setPeriod] = useState<'ALL' | FarePeriod>('ALL');
  const [range, setRange] = useState<Range>('ALL');
  const [cardId, setCardId] = useState<string | undefined>();
  const [newestFirst, setNewestFirst] = useState(true);
  const cards = useCards();
  const summary = useSummary('month');

  const filters: TripQuery = {
    period: period === 'ALL' ? undefined : period,
    from: since(range),
    cardId,
    sort: newestFirst ? undefined : 'oldest',
  };
  const trips = useTrips(filters);
  // Offline, the first page comes from the saved copy.
  const savedAt = (trips.data?.pages[0] as { savedAt?: string } | undefined)?.savedAt;

  const groups = useMemo(() => {
    const list = trips.data?.pages.flatMap((p) => p.items) ?? [];
    const byDay = new Map<string, Trip[]>();
    for (const t of list) byDay.set(day(t.startedAt, true), [...(byDay.get(day(t.startedAt, true)) ?? []), t]);
    return [...byDay.entries()];
  }, [trips.data]);

  const thisMonth = summary.data?.items[0];

  return (
    <>
      {savedAt && <OfflineBar savedAt={savedAt} />}
      <Screen onRefresh={() => void Promise.all([trips.refetch(), summary.refetch()])} refreshing={trips.isRefetching}>
        <View className="flex-row items-center justify-between">
          <Text accessibilityRole="header" className="text-xl font-bold tracking-tight text-ink">
            Trip history
          </Text>
          <Pressable
            onPress={() => setNewestFirst((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={newestFirst ? 'Sorted newest first. Show oldest first' : 'Sorted oldest first. Show newest first'}
            className="h-12 flex-row items-center gap-1.5 rounded-2xl bg-surface px-3"
          >
            <ArrowUpDown size={16} color={colors.reaBlue} />
            <Text className="text-xs font-semibold text-ink">{newestFirst ? 'Newest' : 'Oldest'}</Text>
          </Pressable>
        </View>

        {thisMonth && (
          <View className="flex-row gap-3 rounded-3xl border border-line/5 bg-surface p-4" accessible accessibilityLabel={`Spent R${thisMonth.spent.amount} on ${thisMonth.trips} trips in ${thisMonth.period}`}>
            <View className="flex-1">
              <Text className="text-xs font-medium text-quiet">Spent in {thisMonth.period}</Text>
              <Text className="text-lg font-extrabold text-ink">R{thisMonth.spent.amount}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-xs font-medium text-quiet">Trips</Text>
              <Text className="text-lg font-extrabold text-ink">
                {thisMonth.trips} <Text className="text-xs font-medium text-quiet">({thisMonth.peakTrips} peak)</Text>
              </Text>
            </View>
          </View>
        )}

        <View className="gap-2">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" accessibilityRole="radiogroup">
            {RANGES.map((r) => (
              <Chip key={r.id} label={r.label} selected={range === r.id} onPress={() => setRange(r.id)} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" accessibilityRole="radiogroup">
            {PERIODS.map((p) => (
              <Chip key={p.id} label={p.label} selected={period === p.id} onPress={() => setPeriod(p.id)} />
            ))}
            {(cards.data?.items.length ?? 0) > 1 &&
              [undefined, ...cards.data!.items.map((c) => c.id)].map((id) => (
                <Chip
                  key={id ?? 'all-cards'}
                  label={id ? `•••• ${cards.data!.items.find((c) => c.id === id)!.last4}` : 'All cards'}
                  selected={cardId === id}
                  onPress={() => setCardId(id)}
                />
              ))}
          </ScrollView>
        </View>

        {trips.isLoading && (
          <View className="gap-3">
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-24 rounded-3xl" />
          </View>
        )}
        {trips.error && !trips.data && <ErrorState message={describeError(trips.error)} onRetry={() => void trips.refetch()} />}
        {trips.data && groups.length === 0 && (
          <EmptyState
            message={range === 'ALL' && period === 'ALL' ? 'No trips yet. Try the tap simulator.' : 'No trips match these filters.'}
            action={range === 'ALL' && period === 'ALL' ? 'Open simulator' : undefined}
            onAction={() => router.push('/simulator')}
          />
        )}

        {groups.map(([date, list]) => (
          <View key={date} className="gap-3">
            <Text className="text-xs font-semibold uppercase tracking-wider text-quiet">{date}</Text>
            {list.map((t) => (
              <TripRow key={t.id} trip={t} onPress={() => router.push(`/transactions/${t.id}`)} />
            ))}
          </View>
        ))}

        {trips.hasNextPage && <Button tone="surface" label="Show more" loading={trips.isFetchingNextPage} onPress={() => void trips.fetchNextPage()} />}
      </Screen>
    </>
  );
}
