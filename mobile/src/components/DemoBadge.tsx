import { Text, View } from 'react-native';
import { cn } from '@/lib/utils';

/** Every simulated thing carries this, so it never looks official. */
export function DemoBadge({ label = 'Demo', onDark, className }: { label?: string; onDark?: boolean; className?: string }) {
  return (
    <View
      accessibilityLabel={`${label}. Simulated, not a real ticket or payment.`}
      className={cn('self-start rounded-full px-2.5 py-1', onDark ? 'bg-white/20' : 'bg-warning/15', className)}
    >
      <Text className={cn('text-xs font-bold', onDark ? 'text-white' : 'text-warning')}>{label}</Text>
    </View>
  );
}
