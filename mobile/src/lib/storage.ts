// Small key-value storage on the device (expo-sqlite). Used for settings and the
// offline copy of the last screens. Never for tokens: those go in SecureStore.

import Storage from 'expo-sqlite/kv-store';

export function readJson<T>(key: string): T | null {
  try {
    const text = Storage.getItemSync(key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    Storage.setItemSync(key, JSON.stringify(value));
  } catch {
    // A full or broken store only costs the offline copy.
  }
}

export function removeKeys(prefix: string) {
  try {
    for (const key of Storage.getAllKeysSync()) if (key.startsWith(prefix)) Storage.removeItemSync(key);
  } catch {
    // Nothing to clear.
  }
}
