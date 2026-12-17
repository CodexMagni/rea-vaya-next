import { Pressable, Text } from 'react-native';
import { cn } from '@/lib/utils';

export function AmountChip({ amount, selected, onPress }: { amount: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`R${amount}`}
      accessibilityState={{ selected }}
      className={cn(
        'min-h-[48px] min-w-[56px] flex-1 items-center justify-center rounded-xl border',
        selected ? 'border-reaBlue bg-reaBlueDark' : 'border-line/5 bg-surfaceHover',
      )}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}
    >
      <Text className={cn('text-sm font-bold', selected ? 'text-white' : 'text-ink')}>R{amount}</Text>
    </Pressable>
  );
}
