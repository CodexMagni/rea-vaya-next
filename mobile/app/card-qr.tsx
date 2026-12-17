import { router, useLocalSearchParams } from 'expo-router';
import { X } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import { DemoBadge } from '@/components/DemoBadge';
import { useCards } from '@/api/hooks';
import { usePalette } from '@/store/settings';

// A decorative pattern, not a scannable code: nothing here works at a station gate.
const BLOCKS = [
  [42, 8, 8, 8], [42, 22, 8, 16], [54, 12, 6, 12], [8, 42, 18, 8], [34, 42, 14, 14], [54, 42, 18, 8],
  [78, 42, 14, 18], [44, 62, 12, 12], [62, 62, 8, 24], [76, 70, 18, 8], [42, 82, 16, 10], [78, 84, 14, 10],
];

export default function CardQrModal() {
  const { cardId } = useLocalSearchParams<{ cardId?: string }>();
  const colors = usePalette();
  const items = useCards().data?.items;
  const card = items?.find((c) => c.id === cardId) ?? items?.[0];
  const ink = '#121214';
  return (
    <Pressable onPress={() => router.back()} className="flex-1 items-center justify-center bg-black/80 p-6" accessibilityLabel="Close card QR">
      <Animated.View entering={FadeInUp.duration(280)} className="w-full max-w-xs">
        <Pressable className="items-center gap-4 rounded-3xl border border-line/10 bg-surface p-6">
          <View className="w-full flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-base font-bold text-ink">
              Card QR
            </Text>
            <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" className="h-12 w-12 items-center justify-center rounded-xl bg-bgDeep">
              <X size={18} color={colors.quiet} />
            </Pressable>
          </View>
          <View className="rounded-2xl bg-white p-4" accessible accessibilityLabel="Demo QR pattern, not valid for travel">
            <Svg width={160} height={160} viewBox="0 0 100 100">
              {[[5, 5], [67, 5], [5, 67]].map(([x, y]) => (
                <Rect key={`${x}-${y}`} x={x} y={y} width={28} height={28} rx={3} fill="none" stroke={ink} strokeWidth={5} />
              ))}
              {[[13, 13], [75, 13], [13, 75]].map(([x, y]) => (
                <Rect key={`i${x}-${y}`} x={x} y={y} width={12} height={12} rx={1} fill={ink} />
              ))}
              {BLOCKS.map(([x, y, w, h]) => (
                <Rect key={`b${x}-${y}`} x={x} y={y} width={w} height={h} fill={ink} />
              ))}
            </Svg>
          </View>
          <Text className="text-center text-xs text-quiet">
            Card ending in <Text className="font-bold text-ink">{card?.last4 ?? '····'}</Text>
          </Text>
          <DemoBadge label="Demo, not valid for travel" className="self-center" />
        </Pressable>
      </Animated.View>
    </Pressable>
  );
}
