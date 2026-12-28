import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, type PersistStorage } from 'zustand/middleware';

/**
 * Storage for persisted zustand stores. AsyncStorage, not MMKV: it is already a dependency (the
 * theme store), is the Expo-maintained default with a version pinned by `expo install`, works with
 * zustand's async `persist`, and adds no second native storage module. What we persist is small
 * (preferences, a contacts match cache keyed by number), so MMKV's synchronous speed buys little.
 */
export const persistStorage = createJSONStorage(() => AsyncStorage);

/**
 * zustand saves after every `set`, also when only fields that are not saved changed. This skips a
 * save when each saved field is still the same value (KD-97).
 */
export function savesChangesOnly<S>(
  storage: PersistStorage<S> | undefined,
): PersistStorage<S> | undefined {
  if (!storage) return storage;
  let saved: S | null = null;
  return {
    getItem: (name) => storage.getItem(name),
    removeItem: (name) => {
      saved = null;
      return storage.removeItem(name);
    },
    setItem: async (name, value) => {
      const before = saved;
      const keys = Object.keys(value.state as object) as (keyof S)[];
      if (before && keys.every((key) => Object.is(before[key], value.state[key]))) return;
      saved = value.state;
      try {
        await storage.setItem(name, value);
      } catch (error) {
        saved = null;
        throw error;
      }
    },
  };
}

/** Resolves once a persisted store has been read from storage. */
export function whenHydrated(store: {
  persist: { hasHydrated(): boolean; onFinishHydration(done: () => void): () => void };
}): Promise<void> {
  if (store.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = store.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
