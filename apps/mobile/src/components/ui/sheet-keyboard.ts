import * as React from 'react';

/**
 * Whether the on-screen keyboard is up under the sheet that renders this tree. `Sheet` provides it
 * (it already lifts itself onto the keyboard); outside a sheet it is always false.
 *
 * While it is up the sheet sits on the keyboard, not on the system navigation bar, so
 * `SheetFooter` drops the bottom inset, and content above the footer gives up its spare height
 * (`SheetBody` scrolls, lists drop their minimum height) so the commit button stays visible.
 */
export const SheetKeyboardContext = React.createContext(false);

export function useSheetKeyboardOpen(): boolean {
  return React.useContext(SheetKeyboardContext);
}
