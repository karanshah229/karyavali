import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/**
 * Storage for persisted zustand stores. AsyncStorage, not MMKV: it is already a dependency (the
 * theme store), is the Expo-maintained default with a version pinned by `expo install`, works with
 * zustand's async `persist`, and adds no second native storage module. What we persist is small
 * (preferences, a contacts match cache keyed by number), so MMKV's synchronous speed buys little.
 */
export const persistStorage = createJSONStorage(() => AsyncStorage);
