// Phone notifications for new items from GET /notifications (reloads, trips,
// low balance). They're shown while the app is running; there is no push server
// in the demo. Only when the person turns alerts on in Settings.

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { AppNotification } from '@/api/types';
import { readJson, writeJson } from '@/lib/storage';
import { useSettings } from '@/store/settings';

const SEEN_KEY = 'alerts:seen';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Asks for permission. Returns false if the person says no. */
export async function enableAlerts(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('account', { name: 'Card and trips', importance: AndroidImportance.DEFAULT });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Shows a phone notification for each unread item not seen before. */
export function useLocalAlerts(items: AppNotification[] | undefined) {
  const enabled = useSettings((s) => s.alerts);
  const first = useRef(true);

  useEffect(() => {
    if (!items) return;
    const seen = new Set(readJson<string[]>(SEEN_KEY) ?? []);
    const fresh = items.filter((n) => !n.readAt && !seen.has(n.id));
    writeJson(SEEN_KEY, [...new Set([...items.map((n) => n.id), ...seen])].slice(0, 200));
    // The first load after opening only marks things as seen.
    if (first.current) {
      first.current = false;
      return;
    }
    if (!enabled) return;
    for (const n of fresh.slice(0, 3)) {
      void Notifications.scheduleNotificationAsync({ content: { title: n.title, body: n.body, data: n.data ?? {} }, trigger: null }).catch(() => undefined);
    }
  }, [items, enabled]);
}
