import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePalette } from '@/store/settings';

/** The frame for the sign-in screens: title, a line of help, the form. */
export function AuthScreen({ title, subtitle, children, back = true }: { title: string; subtitle?: string; children: ReactNode; back?: boolean }) {
  const palette = usePalette();
  return (
    <SafeAreaView className="flex-1 bg-bgDeep" edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="grow gap-6 px-5 pb-10 pt-2" keyboardShouldPersistTaps="handled">
          {back && router.canGoBack() ? (
            <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" className="h-12 w-12 items-center justify-center rounded-2xl bg-surface">
              <ChevronLeft size={22} color={palette.ink} />
            </Pressable>
          ) : (
            <View className="h-12" />
          )}
          <View className="gap-2">
            <Text className="text-xs font-semibold uppercase tracking-wider text-quiet">
              Rea Vaya <Text className="text-accentText">Next</Text>
            </Text>
            <Text accessibilityRole="header" className="text-2xl font-extrabold tracking-tight text-ink">
              {title}
            </Text>
            {subtitle && <Text className="text-sm text-quiet">{subtitle}</Text>}
          </View>
          {children}
          <Text className="mt-auto text-center text-xs text-quiet">A student demo. Not affiliated with Rea Vaya or the City of Johannesburg.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
