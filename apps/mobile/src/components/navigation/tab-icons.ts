import {
  unstable_getMaterialSymbolSourceAsync as symbolSource,
  type AndroidSymbol,
} from 'expo-symbols';
import * as React from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';

/** Material Symbols of the Android tab bar. */
const TAB_SYMBOLS = [
  'checklist',
  'folder',
  'search',
  'inbox',
  'settings',
] as const satisfies readonly AndroidSymbol[];
export type TabSymbol = (typeof TAB_SYMBOLS)[number];

let loaded: Partial<Record<TabSymbol, ImageSourcePropType>> = {};
let pending: Promise<void> | null = null;

/**
 * KD-82: Android turns each tab symbol into an image, which takes a moment, so the bar first showed
 * without icons on every start. They are made once, at launch, while the splash is still up. A
 * symbol that fails is left to the tab bar, as before. Never rejects.
 */
export function loadTabIcons(): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  pending ??= Promise.all(
    TAB_SYMBOLS.map(async (name) => {
      // Same size and colour as expo-router's own conversion; the bar tints the image.
      const source = await symbolSource(name, 24, 'white').catch(() => null);
      if (source) loaded = { ...loaded, [name]: source };
    }),
  ).then(() => undefined);
  return pending;
}

type TabIconProps = { src: ImageSourcePropType } | { md: TabSymbol };

/** Icon props per tab symbol: the ready image, or the symbol name until there is one. */
export function useTabIcons(): (name: TabSymbol) => TabIconProps {
  const [, rerender] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    let active = true;
    const before = loaded;
    void loadTabIcons().then(() => {
      if (active && loaded !== before) rerender();
    });
    return () => {
      active = false;
    };
  }, []);
  return (name) => {
    const src = loaded[name];
    return src ? { src } : { md: name };
  };
}
