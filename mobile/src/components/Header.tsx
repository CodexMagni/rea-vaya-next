import { router } from 'expo-router';
import { ChevronLeft, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePalette } from '@/store/settings';

/** Back (or close) button, title, and an optional action on the right. */
export function Header({ title, close, right }: { title: string; close?: boolean; right?: ReactNode }) {
  const colors = usePalette();
  const back = (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityRole="button"
      accessibilityLabel={close ? 'Close' : 'Back'}
      className="h-12 w-12 items-center justify-center rounded-2xl bg-surface"
    >
      {close ? <X size={20} color={colors.ink} /> : <ChevronLeft size={22} color={colors.ink} />}
    </Pressable>
  );
  return (
    <View className="flex-row items-center justify-between gap-2">
      {!close && back}
      <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-xl font-bold tracking-tight text-ink">
        {title}
      </Text>
      {right}
      {close && back}
    </View>
  );
}
