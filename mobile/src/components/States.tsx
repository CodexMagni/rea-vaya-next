import { CircleAlert, WifiOff } from 'lucide-react-native';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Button } from './Button';
import { usePalette } from '@/store/settings';
import { day, time } from '@/lib/format';
import { cn } from '@/lib/utils';

// The four states every screen needs (docs/DESIGN.md).

/** Loading: a block in the shape of the content. */
export function Skeleton({ className }: { className?: string }) {
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={style} className={cn('rounded-2xl bg-surfaceHover', className)} accessibilityLabel="Loading" />;
}

/** Empty: one line and one action. */
export function EmptyState({ message, action, onAction }: { message: string; action?: string; onAction?: () => void }) {
  return (
    <View className="items-center gap-4 rounded-3xl border border-line/5 bg-surface p-6">
      <Text className="text-center text-sm text-quiet">{message}</Text>
      {action && onAction && <Button label={action} onPress={onAction} size="sm" />}
    </View>
  );
}

/** Error: plain words and Try again. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const palette = usePalette();
  return (
    <View className="gap-4 rounded-3xl border border-danger/20 bg-surface p-5" accessibilityRole="alert">
      <View className="flex-row gap-3">
        <CircleAlert size={20} color={palette.danger} />
        <Text className="flex-1 text-sm text-ink">{message}</Text>
      </View>
      {onRetry && <Button label="Try again" onPress={onRetry} tone="surface" size="sm" />}
    </View>
  );
}

/** Offline: a bar at the top, with the time the saved data is from. */
export function OfflineBar({ savedAt }: { savedAt: string }) {
  const palette = usePalette();
  return (
    <View className="flex-row items-center gap-2 bg-warning/15 px-5 py-2" accessibilityRole="alert">
      <WifiOff size={14} color={palette.warning} />
      <Text className="text-xs font-semibold text-warning">Offline. Showing what was saved {day(savedAt)}, {time(savedAt)}</Text>
    </View>
  );
}
