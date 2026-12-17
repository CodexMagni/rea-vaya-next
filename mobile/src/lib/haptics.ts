import * as Haptics from 'expo-haptics';
import { useSettings } from '@/store/settings';

// Short buzzes for money and taps. Off when the person turns them off.
const on = () => useSettings.getState().haptics;

export const haptic = {
  success: () => on() && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
  warning: () => on() && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined),
  error: () => on() && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined),
  tap: () => on() && void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined),
};
