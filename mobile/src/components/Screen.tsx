import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { usePalette } from '@/store/settings';
import { cn } from '@/lib/utils';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  className?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  header?: ReactNode;
}

/**
 * Real safe area instead of the mockup's fake status bar. Content fades in and
 * rises over 280 ms; Reanimated skips this when reduced motion is on.
 */
export function Screen({ children, scroll = true, edges = ['top'], className, onRefresh, refreshing = false, header }: Props) {
  const palette = usePalette();
  const body = (
    <Animated.View entering={FadeInUp.duration(280)} className={cn('gap-5', className)}>
      {children}
    </Animated.View>
  );
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-bgDeep">
      {header}
      {scroll ? (
        <ScrollView
          contentContainerClassName="px-5 pt-2 pb-28"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.reaBlue} colors={[palette.reaBlue]} progressBackgroundColor={palette.surface} /> : undefined
          }
        >
          {body}
        </ScrollView>
      ) : (
        <View className="flex-1">{body}</View>
      )}
    </SafeAreaView>
  );
}
