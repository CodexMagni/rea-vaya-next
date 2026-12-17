import '../global.css';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError, isOffline, refreshAccess } from '@/api/client';
import { CACHE_PREFIX } from '@/api/hooks';
import { AppLock } from '@/components/AppLock';
import { Toast } from '@/components/Toast';
import { removeKeys } from '@/lib/storage';
import { readRefreshToken, useAuth } from '@/store/auth';
import { usePalette, useScheme } from '@/store/settings';
import { themeVars } from '@/theme/palette';

export { ErrorBoundary } from 'expo-router';


// Keep the splash screen up until the fonts and the session are ready.
SplashScreen.preventAutoHideAsync();

/** Picks up the saved session. Offline, it keeps it and shows the saved screens. */
async function startSession() {
  const refreshToken = await readRefreshToken().catch(() => null);
  if (!refreshToken) return useAuth.setState({ status: 'signedOut' });
  try {
    await refreshAccess();
  } catch (e) {
    if (isOffline(e) || (e instanceof ApiError && e.status >= 500)) useAuth.setState({ status: 'signedIn' });
  }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // Retry once for network trouble, never for an answer like 404.
        retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
      },
    },
  });
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  const [queryClient] = useState(makeQueryClient);
  const status = useAuth((s) => s.status);
  const scheme = useScheme();
  const palette = usePalette();

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    void startSession();
  }, []);

  // After sign-out, nothing of the last person stays on the phone.
  useEffect(() => {
    if (status === 'signedOut') {
      queryClient.clear();
      removeKeys(CACHE_PREFIX);
    }
  }, [status, queryClient]);

  const ready = loaded && status !== 'starting';
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: palette.bgDeep, card: palette.surface, primary: palette.reaBlue, text: palette.ink, border: palette.surfaceHover },
    };
  }, [scheme, palette]);

  if (!ready) return null;
  const signedIn = status === 'signedIn';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navTheme}>
            <View style={[{ flex: 1, backgroundColor: palette.bgDeep }, themeVars[scheme]]}>
              <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bgDeep } }}>
                <Stack.Protected guard={signedIn}>
                  <Stack.Screen name="(tabs)" />
                  {/* Full-screen stack so nobody wanders off halfway through paying. */}
                  <Stack.Screen name="reload/index" options={{ animation: 'slide_from_bottom' }} />
                  <Stack.Screen name="reload/[id]" options={{ gestureEnabled: false }} />
                  <Stack.Screen name="transactions/[id]" />
                  <Stack.Screen name="cards/[id]" />
                  <Stack.Screen name="cards/link" options={{ animation: 'slide_from_bottom' }} />
                  <Stack.Screen name="notifications/index" />
                  <Stack.Screen name="simulator" />
                  <Stack.Screen name="settings/support" />
                  <Stack.Screen name="settings/privacy" />
                  <Stack.Screen name="card-qr" options={{ presentation: 'transparentModal', animation: 'fade' }} />
                </Stack.Protected>
                <Stack.Protected guard={!signedIn}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
              </Stack>
              <Toast />
              {signedIn && <AppLock />}
            </View>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
