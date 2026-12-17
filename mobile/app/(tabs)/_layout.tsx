import type { ComponentProps } from 'react';
import { router, Tabs } from 'expo-router';
import { House, MapPin, Plus, Receipt, User } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useNotifications } from '@/api/hooks';
import { useLocalAlerts } from '@/lib/alerts';
import { usePalette } from '@/store/settings';
import { cn } from '@/lib/utils';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

// The mockup's five items. Reload is a raised orange button that opens the
// full-screen Reload stack rather than a tab.
const ITEMS = [
  { name: 'index', label: 'Home', Icon: House },
  { name: 'journeys', label: 'Map', Icon: MapPin },
  { name: 'reload', label: 'Reload', Icon: Plus },
  { name: 'history', label: 'Trips', Icon: Receipt },
  { name: 'profile', label: 'Account', Icon: User },
] as const;

function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const current = state.routes[state.index]?.name;
  const colors = usePalette();

  return (
    <View
      className="flex-row items-end justify-around border-t border-line/5 bg-surface px-3 pt-2.5"
      style={{ paddingBottom: Math.max(insets.bottom, 12) }}
    >
      {ITEMS.map(({ name, label, Icon }) => {
        if (name === 'reload') {
          return (
            <Pressable
              key={name}
              onPress={() => router.push('/reload')}
              accessibilityRole="button"
              accessibilityLabel="Reload card"
              className="-mt-6 items-center gap-1"
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.9 : 1 }] })}
            >
              <View
                className="h-14 w-14 items-center justify-center rounded-2xl border-4 border-bgDeep bg-reaOrange"
                style={{ shadowColor: colors.reaOrange, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8 }}
              >
                <Plus size={24} color={colors.onOrange} strokeWidth={2.75} />
              </View>
              <Text className="text-xs font-semibold text-quiet">{label}</Text>
            </Pressable>
          );
        }
        const active = current === name;
        const color = active ? colors.reaBlue : colors.quiet;
        return (
          <Pressable
            key={name}
            onPress={() => {
              const route = state.routes.find((r) => r.name === name);
              if (route && !active) navigateToTab(route.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            className="min-h-[48px] min-w-[56px] items-center justify-center gap-1 rounded-2xl px-2"
          >
            <Icon size={22} color={color} />
            <Text className={cn('text-xs font-semibold', active ? 'text-reaBlue' : 'text-quiet')}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  // Polls for new notifications while signed in and shows them on the phone.
  const notifications = useNotifications();
  useLocalAlerts(notifications.data?.items);
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="journeys" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="profile" />
      {/* Reached from My Cards on Home; not in the bar, but the bar stays visible. */}
      <Tabs.Screen name="cards" options={{ href: null }} />
    </Tabs>
  );
}
