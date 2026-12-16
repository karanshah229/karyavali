import { useWindowDimensions } from 'react-native';

export type Layout = {
  /** Width the screen content has (the window, minus the navigation rail on wide web windows). */
  contentWidth: number;
  /** Wide web window: navigation rail, dialogs instead of bottom sheets, fixed board columns. */
  wide: boolean;
};

/** Phones: always the narrow, full-window layout. See use-layout.web.ts for browsers. */
export function useLayout(): Layout {
  return { contentWidth: useWindowDimensions().width, wide: false };
}
