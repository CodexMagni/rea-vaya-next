import { Pressable, Text, View } from 'react-native';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  detail: string;
  letters: string;
  tint: string;
  selected: boolean;
  onPress: () => void;
}

/** Radio row with a letter tile. No company logos (docs/PAYMENT_INTEGRATION.md). */
export function PaymentRow({ label, detail, letters, tint, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${label}, simulated`}
      accessibilityState={{ selected }}
      className={cn(
        'flex-row items-center justify-between rounded-2xl border-2 bg-surface p-3.5',
        selected ? 'border-reaBlue' : 'border-transparent',
      )}
    >
      <View className="flex-1 flex-row items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-xl" style={{ backgroundColor: `${tint}26` }}>
          <Text className="text-xs font-extrabold" style={{ color: tint }}>
            {letters}
          </Text>
        </View>
        <View className="flex-1">
          <Text className="text-sm font-bold text-ink">{label}</Text>
          <Text className="text-xs font-medium text-quiet">{detail}</Text>
        </View>
      </View>
      <View className={cn('h-5 w-5 items-center justify-center rounded-full border-2', selected ? 'border-reaBlue' : 'border-line/30')}>
        {selected && <View className="h-2.5 w-2.5 rounded-full bg-reaBlue" />}
      </View>
    </Pressable>
  );
}
