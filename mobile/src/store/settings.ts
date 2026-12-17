import { useColorScheme } from 'react-native';
import { create } from 'zustand';
import { readJson, writeJson } from '@/lib/storage';
import { palettes, type Palette, type Scheme } from '@/theme/palette';

export type ThemePreference = 'system' | 'dark' | 'light';

interface Settings {
  theme: ThemePreference;
  /** Ask for the fingerprint, face or device PIN when the app opens. */
  appLock: boolean;
  /** Show phone notifications for reloads, trips and low balance. */
  alerts: boolean;
  haptics: boolean;
}

const KEY = 'settings:v1';
const defaults: Settings = { theme: 'dark', appLock: false, alerts: false, haptics: true };

interface SettingsState extends Settings {
  set: (patch: Partial<Settings>) => void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...defaults,
  ...readJson<Partial<Settings>>(KEY),
  set: (patch) => {
    set(patch);
    const { theme, appLock, alerts, haptics } = get();
    writeJson(KEY, { theme, appLock, alerts, haptics });
  },
}));

/** The scheme in use: the person's choice, or the phone's when they chose "system". */
export function useScheme(): Scheme {
  const preference = useSettings((s) => s.theme);
  const system = useColorScheme();
  if (preference === 'system') return system === 'light' ? 'light' : 'dark';
  return preference;
}

/** Raw colour values for icons, gradients and the map. */
export function usePalette(): Palette {
  return palettes[useScheme()];
}
