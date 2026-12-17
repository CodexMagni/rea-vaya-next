import { Text, View } from 'react-native';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'warning' | 'error' | 'info';

const TONES: Record<Tone, string> = {
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  error: 'bg-danger/15 text-danger',
  info: 'bg-reaBlue/15 text-reaBlue',
};

export function StatusPill({ label, tone }: { label: string; tone: Tone }) {
  const [bg, text] = TONES[tone].split(' ');
  return (
    <View className={cn('self-start rounded-full px-2 py-0.5', bg)}>
      <Text className={cn('text-xs font-bold uppercase', text)}>{label}</Text>
    </View>
  );
}

export const periodPill = (period: 'PEAK' | 'OFF_PEAK') =>
  period === 'PEAK' ? <StatusPill label="Peak" tone="warning" /> : <StatusPill label="Off-peak" tone="success" />;
