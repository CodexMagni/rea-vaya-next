import { useMutation } from '@tanstack/react-query';
import * as LocalAuthentication from 'expo-local-authentication';
import { router } from 'expo-router';
import { Bell, Bus, ChevronRight, CreditCard, Fingerprint, LogOut, Mail, Moon, ShieldCheck, Vibrate } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api } from '@/api/client';
import { useMe } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import { Skeleton } from '@/components/States';
import { Switch } from '@/components/Switch';
import { enableAlerts } from '@/lib/alerts';
import { signOut } from '@/lib/session';
import { cn } from '@/lib/utils';
import { usePalette, useSettings, type ThemePreference } from '@/store/settings';
import { toast } from '@/store/toast';

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'Phone' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
];

export default function AccountScreen() {
  const colors = usePalette();
  const me = useMe();
  const settings = useSettings();
  const initials = (me.data?.displayName ?? '')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const saveTheme = useMutation({ mutationFn: (theme: ThemePreference) => api.patch('/users/me', { theme }) });

  const toggleLock = async (on: boolean) => {
    if (!on) return settings.set({ appLock: false });
    const [hardware, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
    if (!hardware || !enrolled) return toast.warning('Set up a screen lock first', 'Add a fingerprint, face or PIN in your phone settings.');
    const ok = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on app lock' });
    if (ok.success) settings.set({ appLock: true });
  };

  const toggleAlerts = async (on: boolean) => {
    if (on && !(await enableAlerts())) return toast.warning('Notifications are off', 'Allow them for Rea Vaya Next in your phone settings.');
    settings.set({ alerts: on });
  };

  const confirmSignOut = (everywhere: boolean) =>
    Alert.alert(everywhere ? 'Log out on every phone?' : 'Log out?', everywhere ? 'You will need to sign in again everywhere.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void signOut(everywhere) },
    ]);

  return (
    <Screen>
      <Text accessibilityRole="header" className="text-xl font-bold tracking-tight text-ink">
        Account & settings
      </Text>

      {me.isLoading ? (
        <Skeleton className="h-24 rounded-3xl" />
      ) : (
        me.data && (
          <View className="flex-row items-center gap-4 rounded-3xl border border-line/5 bg-surface p-4">
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-reaBlueDark">
              <Text className="text-xl font-extrabold text-white">{initials}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-base font-bold text-ink">{me.data.displayName}</Text>
              <Text className="text-xs text-quiet">{me.data.email}</Text>
              {me.data.emailConfirmed && (
                <View className="mt-1 self-start rounded-full bg-success/10 px-2 py-0.5">
                  <Text className="text-xs font-semibold text-success">Email confirmed</Text>
                </View>
              )}
            </View>
          </View>
        )
      )}

      <View>
        <SectionTitle title="Settings" />
        <View className="rounded-3xl border border-line/5 bg-surface">
          <View className="gap-3 p-4">
            <View className="flex-row items-center gap-3">
              <View className="h-9 w-9 items-center justify-center rounded-xl bg-reaBlue/15">
                <Moon size={16} color={colors.reaBlue} />
              </View>
              <Text className="flex-1 text-sm font-bold text-ink">Theme</Text>
            </View>
            <View className="flex-row gap-2" accessibilityRole="radiogroup">
              {THEMES.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    settings.set({ theme: t.id });
                    saveTheme.mutate(t.id);
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={t.id === 'system' ? 'Match phone' : t.label}
                  accessibilityState={{ selected: settings.theme === t.id }}
                  className={cn('min-h-[44px] flex-1 items-center justify-center rounded-xl', settings.theme === t.id ? 'bg-reaBlueDark' : 'bg-surfaceHover')}
                >
                  <Text className={cn('text-xs font-bold', settings.theme === t.id ? 'text-white' : 'text-ink')}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <SettingRow
            divider
            icon={<Bell size={16} color={colors.reaOrange} />}
            tint="bg-reaOrange/15"
            title="Phone notifications"
            detail="Reloads, trips and low balance"
            right={<Switch label="Phone notifications" value={settings.alerts} onValueChange={(v) => void toggleAlerts(v)} />}
          />
          <SettingRow
            divider
            icon={<Fingerprint size={16} color={colors.reaBlue} />}
            tint="bg-reaBlue/15"
            title="App lock"
            detail="Fingerprint, face or phone PIN"
            right={<Switch label="App lock" value={settings.appLock} onValueChange={(v) => void toggleLock(v)} />}
          />
          <SettingRow
            divider
            icon={<Vibrate size={16} color={colors.reaBlue} />}
            tint="bg-reaBlue/15"
            title="Vibration"
            detail="A short buzz for taps and reloads"
            right={<Switch label="Vibration" value={settings.haptics} onValueChange={(haptics) => settings.set({ haptics })} />}
          />
        </View>
      </View>

      <View className="rounded-3xl border border-line/5 bg-surface">
        <LinkRow icon={<CreditCard size={16} color={colors.ink} />} title="My cards" onPress={() => router.push('/cards')} />
        <LinkRow icon={<Bus size={16} color={colors.ink} />} title="Tap simulator (demo)" onPress={() => router.push('/simulator')} divider />
        <LinkRow icon={<Mail size={16} color={colors.ink} />} title="Contact us" onPress={() => router.push('/settings/support')} divider />
        <LinkRow icon={<ShieldCheck size={16} color={colors.ink} />} title="Privacy and your data" onPress={() => router.push('/settings/privacy')} divider />
      </View>

      <Button label="Log out" tone="danger" icon={<LogOut size={16} color={colors.danger} />} onPress={() => confirmSignOut(false)} />
      <Button label="Log out on every phone" tone="surface" onPress={() => confirmSignOut(true)} />
      <Text className="text-center text-xs text-quiet">Unofficial student project. Not connected to Rea Vaya or the City of Johannesburg.</Text>
    </Screen>
  );
}

function SettingRow({ icon, tint, title, detail, right, divider }: { icon: ReactNode; tint: string; title: string; detail: string; right?: ReactNode; divider?: boolean }) {
  return (
    <View className={`min-h-[64px] flex-row items-center justify-between gap-3 p-4 ${divider ? 'border-t border-line/5' : ''}`}>
      <View className="flex-1 flex-row items-start gap-3">
        <View className={`h-9 w-9 items-center justify-center rounded-xl ${tint}`}>{icon}</View>
        <View className="flex-1">
          <Text className="text-sm font-bold text-ink">{title}</Text>
          <Text className="text-xs text-quiet">{detail}</Text>
        </View>
      </View>
      {right}
    </View>
  );
}

function LinkRow({ icon, title, onPress, divider }: { icon: ReactNode; title: string; onPress: () => void; divider?: boolean }) {
  const colors = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`min-h-[56px] flex-row items-center justify-between px-4 active:bg-surfaceHover ${divider ? 'border-t border-line/5' : ''}`}
    >
      <View className="flex-row items-center gap-3">
        {icon}
        <Text className="text-sm font-semibold text-ink">{title}</Text>
      </View>
      <ChevronRight size={16} color={colors.quiet} />
    </Pressable>
  );
}
