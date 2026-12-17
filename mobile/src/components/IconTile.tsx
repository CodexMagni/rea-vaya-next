import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { cn } from '@/lib/utils';

interface Props {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  accent?: boolean;
}

/** 48 × 48 quick-action tile with its label underneath. */
export function IconTile({ icon, label, onPress, accent }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-1 items-center gap-1.5"
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.9 : 1 }] })}
    >
      <View
        className={cn(
          'h-12 w-12 items-center justify-center rounded-2xl border',
          accent ? 'border-reaOrange/30 bg-reaOrange/15' : 'border-line/5 bg-surface',
        )}
      >
        {icon}
      </View>
      <Text numberOfLines={1} className={cn('text-xs font-medium', accent ? 'text-reaOrange' : 'text-quiet')}>
        {label}
      </Text>
    </Pressable>
  );
}
