import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { usePalette } from '@/store/settings';
import { cn } from '@/lib/utils';

type Tone = 'orange' | 'blue' | 'surface' | 'danger';

// Orange means money going onto the card; blue means navigation and selection.
// Text colours meet 4.5:1 (docs/DESIGN.md, "Readability").
const TONES: Record<Tone, { box: string; text: string; spinner: 'onOrange' | 'white' | 'reaBlue' | 'danger' }> = {
  orange: { box: 'bg-reaOrange', text: 'text-onOrange', spinner: 'onOrange' },
  blue: { box: 'bg-reaBlueDark', text: 'text-white', spinner: 'white' },
  surface: { box: 'bg-surface border border-line/5', text: 'text-reaBlue', spinner: 'reaBlue' },
  danger: { box: 'bg-danger/10', text: 'text-danger', spinner: 'danger' },
};

interface Props {
  label: string;
  onPress?: () => void;
  tone?: Tone;
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  size?: 'md' | 'sm';
  className?: string;
  accessibilityHint?: string;
}

export function Button({ label, onPress, tone = 'blue', icon, disabled, loading, size = 'md', className, accessibilityHint }: Props) {
  const t = TONES[tone];
  const palette = usePalette();
  const spinner = t.spinner === 'white' ? '#FFFFFF' : palette[t.spinner];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      className={cn('rounded-2xl', className)}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: inactive ? 0.5 : 1 })}
    >
      <View
        className={cn(
          'flex-row items-center justify-center gap-2 rounded-2xl',
          size === 'md' ? 'min-h-[52px] px-5' : 'min-h-[48px] px-4',
          t.box,
        )}
      >
        {loading ? <ActivityIndicator color={spinner} /> : icon}
        <Text className={cn('font-bold', size === 'md' ? 'text-sm' : 'text-xs', t.text)}>{label}</Text>
      </View>
    </Pressable>
  );
}
