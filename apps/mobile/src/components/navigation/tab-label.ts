/**
 * Android bottom tab labels (ux-spec §5, S1). The Material label is one line and react-native-screens
 * always scales its size with the system font size (sp). With five tabs, 200 % text cut labels to
 * "My T…" / "Setti…", so the label grows with the font size only up to MAX_TAB_LABEL_FONT_SCALE:
 * still larger than at 100 %, and "My Tasks", "Projects", "Settings" fit a 411 dp wide phone.
 * Long-pressing a tab still shows its full name.
 */
export const TAB_LABEL_FONT_SIZE = 12; // Material 3 navigation bar label (sp)
export const MAX_TAB_LABEL_FONT_SCALE = 1.3;

/**
 * Label font size to hand to NativeTabs `labelStyle.fontSize`. The native side multiplies it by
 * the system font scale, so this divides the cap back out: effective size is
 * 12 × min(fontScale, 1.3). undefined (native default) at or below the cap.
 */
export function tabLabelFontSize(fontScale: number): number | undefined {
  if (!Number.isFinite(fontScale) || fontScale <= MAX_TAB_LABEL_FONT_SCALE) return undefined;
  return Math.round(((TAB_LABEL_FONT_SIZE * MAX_TAB_LABEL_FONT_SCALE) / fontScale) * 10) / 10;
}
