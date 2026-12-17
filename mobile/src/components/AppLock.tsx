import * as LocalAuthentication from 'expo-local-authentication';
import { Lock } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Button } from './Button';
import { useSettings, usePalette } from '@/store/settings';

/** Covers the app until the fingerprint, face or phone PIN is given. */
export function AppLock() {
  const enabled = useSettings((s) => s.appLock);
  const palette = usePalette();
  const [locked, setLocked] = useState(enabled);
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(() => {
    void LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Rea Vaya Next', disableDeviceFallback: false }).then((result) => {
      if (result.success) setLocked(false);
    });
  }, []);

  // Ask straight away whenever the app locks.
  useEffect(() => {
    if (locked && enabled) unlock();
  }, [locked, enabled, unlock]);

  // Lock again after 30 seconds in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!useSettings.getState().appLock) return;
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active' && leftAt.current && Date.now() - leftAt.current > 30_000) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  if (!enabled || !locked) return null;
  return (
    <View className="absolute inset-0 z-50 items-center justify-center gap-5 bg-bgDeep px-10" accessibilityViewIsModal>
      <View className="h-16 w-16 items-center justify-center rounded-3xl bg-surface">
        <Lock size={28} color={palette.reaBlue} />
      </View>
      <Text accessibilityRole="header" className="text-xl font-bold text-ink">
        Rea Vaya Next is locked
      </Text>
      <Button label="Unlock" onPress={unlock} className="self-stretch" />
    </View>
  );
}
