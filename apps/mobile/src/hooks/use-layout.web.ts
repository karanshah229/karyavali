import { useWindowDimensions } from 'react-native';

import type { Layout } from './use-layout';

export type { Layout };

/** From this window width the tab bar becomes a rail on the left. */
export const WIDE_AT = 768;
/** From this width the rail shows labels beside its icons. */
export const RAIL_LABELS_AT = 1100;
export const RAIL_WIDTH = 88;
export const RAIL_WIDTH_LABELS = 224;

export function railWidth(windowWidth: number): number {
  if (windowWidth < WIDE_AT) return 0;
  return windowWidth < RAIL_LABELS_AT ? RAIL_WIDTH : RAIL_WIDTH_LABELS;
}

export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return { contentWidth: width - railWidth(width), wide: width >= WIDE_AT };
}
