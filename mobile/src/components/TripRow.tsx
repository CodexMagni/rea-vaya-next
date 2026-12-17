import { Bus, ChevronRight } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { periodPill, StatusPill } from './StatusPill';
import { usePalette } from '@/store/settings';
import { time } from '@/lib/format';
import type { Trip } from '@/api/types';

export function TripRow({ trip, onPress }: { trip: Trip; onPress: () => void }) {
  const palette = usePalette();
  const to = trip.to?.name ?? 'No tap-out yet';
  const span = trip.endedAt ? `${time(trip.startedAt)} – ${time(trip.endedAt)}` : `From ${time(trip.startedAt)}`;
  const fare = trip.fare ? `-R${trip.fare.amount}` : '—';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${trip.from.name} to ${to}, ${span}, ${trip.farePeriod === 'PEAK' ? 'peak' : 'off-peak'}, ${trip.fare ? `R${trip.fare.amount}` : 'not charged yet'}. Open receipt.`}
      className="flex-row items-center gap-3 rounded-3xl border border-line/5 bg-surface p-4 active:bg-surfaceHover"
    >
      <View className="h-12 w-12 items-center justify-center rounded-2xl bg-reaBlue/15">
        <Bus size={20} color={palette.reaBlue} />
      </View>
      <View className="flex-1 gap-1">
        <Text numberOfLines={2} className="text-sm font-bold text-ink">
          {trip.from.name} → {to}
        </Text>
        <Text className="text-xs font-medium text-quiet">
          {span} · Card {trip.card.last4}
        </Text>
        <View className="flex-row gap-1.5">
          {periodPill(trip.farePeriod)}
          {trip.status === 'IN_PROGRESS' && <StatusPill label="On the bus" tone="info" />}
          {trip.status === 'MISSING_TAP_OUT' && <StatusPill label="No tap-out" tone="error" />}
        </View>
      </View>
      <View className="items-end gap-1">
        <Text className="text-sm font-bold text-ink">{fare}</Text>
        <ChevronRight size={16} color={palette.quiet} />
      </View>
    </Pressable>
  );
}
