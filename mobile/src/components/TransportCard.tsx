import { LinearGradient } from 'expo-linear-gradient';
import { Eye, EyeOff, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DemoBadge } from './DemoBadge';
import { usePalette } from '@/store/settings';
import { day, rand, time, toCents } from '@/lib/format';
import type { Card } from '@/api/types';
import { useCountUp } from '@/lib/useCountUp';

interface Props {
  card: Card;
  onReload?: () => void;
}

/** Blue gradient card from the mockup. The same in both themes. */
export function TransportCard({ card, onReload }: Props) {
  const [showNumber, setShowNumber] = useState(false);
  const palette = usePalette();
  const shown = useCountUp(toCents(card.balance.amount) ?? 0);
  const [whole, cents] = rand(shown).slice(1).split('.');
  const blocked = card.status !== 'ACTIVE';

  return (
    <View
      className="overflow-hidden rounded-3xl"
      style={{ shadowColor: palette.cardGradient[0], shadowOpacity: 0.45, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 10 }}
    >
      <LinearGradient colors={palette.cardGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20 }}>
        {/* Decorative circles */}
        <View className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
        <View className="absolute -bottom-12 -left-10 h-32 w-32 rounded-full bg-reaOrange/25" />

        <View className="mb-6 flex-row items-start justify-between">
          <View accessible accessibilityLabel={`Available balance R${card.balance.amount}`}>
            <Text className="text-xs font-semibold uppercase tracking-wider text-blue-100">Available balance</Text>
            <View className="mt-0.5 flex-row items-baseline gap-1">
              <Text className="text-sm font-semibold text-blue-100">R</Text>
              <Text className="text-[30px] font-extrabold tracking-tight text-white">
                {whole}.{cents}
              </Text>
              <Text className="ml-1 text-xs font-medium text-blue-100">ZAR</Text>
            </View>
            {card.balance.asOf && (
              <Text className="mt-1 text-xs font-medium text-blue-100">
                Updated {day(card.balance.asOf)}, {time(card.balance.asOf)}
              </Text>
            )}
            {blocked && <Text className="mt-1 text-xs font-bold text-white">Blocked: reported {card.status === 'LOST' ? 'lost' : 'blocked'}</Text>}
          </View>
          <DemoBadge label="Demo card" onDark />
        </View>

        <View className="flex-row items-end justify-between">
          <Pressable
            onPress={() => setShowNumber((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={showNumber ? 'Hide card reference' : 'Show card reference'}
            className="min-h-[48px] justify-end"
          >
            <Text className="text-xs font-medium text-blue-100">{card.nickname ?? 'Transport card'}</Text>
            <View className="mt-0.5 flex-row items-center gap-2">
              <Text className="font-mono text-sm font-semibold tracking-[3px] text-white">
                {showNumber ? card.reference : `•••• ${card.last4}`}
              </Text>
              {showNumber ? <EyeOff size={14} color="#DBEAFE" /> : <Eye size={14} color="#DBEAFE" />}
            </View>
          </Pressable>
          {onReload && !blocked && (
          <Pressable
            onPress={onReload}
            accessibilityRole="button"
            accessibilityLabel="Reload now"
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}
            className="min-h-[48px] flex-row items-center gap-1.5 rounded-xl bg-reaOrange px-4"
          >
            <Plus size={16} color={palette.onOrange} strokeWidth={3} />
            <Text className="text-xs font-bold text-onOrange">Reload Now</Text>
          </Pressable>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}
