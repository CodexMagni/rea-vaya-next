import { router, useLocalSearchParams } from 'expo-router';
import { Download } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ApiError, describeError } from '@/api/client';
import { useReceipt } from '@/api/hooks';
import type { Receipt } from '@/api/types';
import { Button } from '@/components/Button';
import { DemoBadge } from '@/components/DemoBadge';
import { Header } from '@/components/Header';
import { JourneyMap } from '@/components/JourneyMap';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Skeleton } from '@/components/States';
import { periodPill } from '@/components/StatusPill';
import { day, time } from '@/lib/format';
import { shareReceipt } from '@/lib/receipt-pdf';
import { usePalette } from '@/store/settings';
import { toast } from '@/store/toast';

const STATUS = { COMPLETED: 'Completed', IN_PROGRESS: 'In progress', MISSING_TAP_OUT: 'No tap-out (highest fare)' } as const;

/** The fields from docs/REQUIREMENTS.md, "Receipt fields". */
function rowsOf(r: Receipt): [string, string][] {
  const at = (iso: string | null) => (iso ? `${day(iso, true)}, ${time(iso)}` : '—');
  return [
    ['Reference', r.reference],
    ['Action', r.action],
    ['Status', STATUS[r.status]],
    ['Travel time', r.endedAt ? `${time(r.startedAt)} – ${time(r.endedAt)}` : `From ${time(r.startedAt)}`],
    ['Transaction time', at(r.transactionTime)],
    ['From', r.from.name],
    ['To', r.to?.name ?? '—'],
    ['Routes', r.legs.map((l) => l.route).join(' → ') || '—'],
    ['Merchant', r.merchant],
    ['Tap-in device', r.tapInDevice ?? '—'],
    ['Tap-out device', r.tapOutDevice ?? '—'],
    ['Fare band', r.fareBand ? `${r.fareBand}${r.distanceKm !== null ? ` (${r.distanceKm.toFixed(1)} km)` : ''}` : '—'],
    ['Fare period', r.farePeriod === 'PEAK' ? 'Peak' : 'Off-peak'],
    ['Amount', r.fare ? `R${r.fare.amount}` : '—'],
    ['Currency', r.currency],
    ['Card', `•••• ${r.card.last4}`],
    ['Card type', r.cardType],
    ['Account', `•••• ${r.accountLast4}`],
  ];
}

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const { data: r, error, isLoading, refetch } = useReceipt(id);
  const [sharing, setSharing] = useState(false);

  if (error && !r) {
    const missing = error instanceof ApiError && error.code === 'NOT_FOUND';
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Receipt" />
        {missing ? (
          <EmptyState message="We couldn't find that receipt." action="Back to trips" onAction={() => router.replace('/history')} />
        ) : (
          <ErrorState message={describeError(error)} onRetry={() => void refetch()} />
        )}
      </Screen>
    );
  }

  const rows = r ? rowsOf(r) : [];

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Receipt" />
      {isLoading && <Skeleton className="h-96 rounded-3xl" />}
      {r && (
        <>
          <View className="items-center gap-2 rounded-3xl border border-line/5 bg-surface p-5">
            <DemoBadge label="Demo receipt" />
            <Text className="text-[30px] font-extrabold text-ink">{r.fare ? `-R${r.fare.amount}` : 'Not charged yet'}</Text>
            <Text className="text-center text-sm font-semibold text-ink">
              {r.from.name} → {r.to?.name ?? 'No tap-out yet'}
            </Text>
            <View className="flex-row items-center gap-2">
              {r.legs.length > 0 && <Text className="text-xs font-medium text-quiet">Route {r.legs.map((l) => l.route).join(' → ')}</Text>}
              {periodPill(r.farePeriod)}
            </View>
          </View>

          <JourneyMap path={r.path} label={`Map of the trip from ${r.from.name} to ${r.to?.name ?? ''}`} />

          <View className="rounded-3xl border border-line/5 bg-surface px-4 py-2">
            {rows.map(([label, value], i) => (
              <View key={label} className={`flex-row justify-between gap-4 py-2.5 ${i ? 'border-t border-line/5' : ''}`}>
                <Text className="text-xs font-medium text-quiet">{label}</Text>
                <Text className="flex-1 text-right text-xs font-semibold text-ink" selectable>
                  {value}
                </Text>
              </View>
            ))}
          </View>

          <Button
            label="Share PDF receipt"
            tone="surface"
            loading={sharing}
            icon={<Download size={16} color={colors.reaBlue} />}
            onPress={async () => {
              setSharing(true);
              try {
                await shareReceipt(r, rows);
              } catch {
                toast.error("Couldn't make the PDF", 'Please try again.');
              } finally {
                setSharing(false);
              }
            }}
          />
        </>
      )}
    </Screen>
  );
}
