import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast, type ToastTone } from '@/store/toast';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

// Green, amber or red to match the meaning, and wrapping to two lines.
const TONES: Record<ToastTone, { box: string; color: 'success' | 'warning' | 'danger' | 'reaBlue'; Icon: typeof Info }> = {
  success: { box: 'border-success/40', color: 'success', Icon: CircleCheck },
  warning: { box: 'border-warning/40', color: 'warning', Icon: TriangleAlert },
  error: { box: 'border-danger/40', color: 'danger', Icon: CircleAlert },
  info: { box: 'border-reaBlue/40', color: 'reaBlue', Icon: Info },
};

export function Toast() {
  const { toast, hide } = useToast();
  const insets = useSafeAreaInsets();
  const palette = usePalette();
  if (!toast) return null;
  const { box, color, Icon } = TONES[toast.tone];

  return (
    <Animated.View
      key={toast.id}
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, zIndex: 50, elevation: 12, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12 }}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <Pressable onPress={hide} className={cn('flex-row items-center gap-3 rounded-2xl border bg-surface px-4 py-3', box)}>
        <View className="h-8 w-8 items-center justify-center rounded-full bg-line/10">
          <Icon size={18} color={palette[color]} />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-bold text-ink">{toast.title}</Text>
          {toast.message && (
            <Text numberOfLines={2} className="text-xs text-quiet">
              {toast.message}
            </Text>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}
