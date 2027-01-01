import { PortalHost } from '@rn-primitives/portal';
import { vars } from 'nativewind';
import * as React from 'react';
import {
  Dimensions,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type ViewProps,
} from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLayout } from '@/hooks/use-layout';
import { useBackLayer } from '@/lib/back-layer';
import { hexToHslTriplet } from '@/theme/color';
import { overlay, radius, type ColorScheme, type ColorToken, type Palette } from '@/theme/tokens';

import { SheetKeyboardContext } from './sheet-keyboard';
import { beginSheetClose, endSheetCloseAfterCommit } from './sheet-queue';

/**
 * Bottom sheet for quick add, pickers, menus and short forms (ux-spec §7), built on React Native's
 * own `Modal` (slide up over a scrim). Full-screen places (task detail, settings) are routes.
 *
 * It replaced @gorhom/bottom-sheet: on the M1 release build its modal never presented (no error),
 * while `Modal` (already used by the country picker) is proven on both platforms.
 *
 * Usage (unchanged API):
 *   const ref = React.useRef<SheetRef>(null);
 *   <Sheet ref={ref} onDismiss={…} accessibilityLabel="Quick add">
 *     <SheetView>…</SheetView>
 *   </Sheet>
 *   ref.current?.present();
 *
 * Content pads for the bottom safe area itself (one padding, owned by the content). Start the content
 * with `SheetHeader` and end a form with `SheetFooter` (sheet-header.tsx, audit P16).
 *
 * Surface (audit F8, KD-10.6): a sheet is a raised screen. Its own fill is `SHEET_SURFACE`
 * (`--background` in light, `--card` in dark) and, inside it, `--background` is that surface while
 * `--card` and `--secondary` are one step above it. So a group, `ListSection`, `ListRow`, `Input`,
 * `Chip` or `SearchField` (`bg-card`), and a secondary button or stepper (`bg-secondary`), stands
 * out from the sheet with no outline (white on grey in light, `--popover` on `--card` in dark),
 * exactly as on a screen. Sticky bars that must match the sheet use `bg-background`.
 *
 * Dismissed by the scrim, Android back / Escape, or `dismiss()`; `onDismiss` runs every time it
 * closes. The sheet rides on the keyboard. `maxHeight` (or the first `snapPoints` percentage)
 * caps its height; content that can be taller should scroll inside.
 */
type SheetRef = { present(): void; dismiss(): void };

type SheetProps = {
  ref?: React.Ref<SheetRef>;
  children?: React.ReactNode;
  onDismiss?: () => void;
  accessibilityLabel?: string;
  /** Kept for call sites written for @gorhom: the largest percentage becomes the max height. */
  snapPoints?: (string | number)[];
  /** Fraction of the window height (default 0.92). */
  maxHeight?: number;
  /**
   * Take the whole snap height (`maxHeight` becomes the height) instead of sizing to the content,
   * so a `flex-1` child fills it (J19 New field). Content-sized sheets leave it off.
   */
  fill?: boolean;
  testID?: string;
  /**
   * Name of a portal host laid over the whole sheet window, so an alert opened from inside the
   * sheet (e.g. M3 T18 over T15) shows on top of it instead of behind the modal.
   */
  portalHost?: string;
  /**
   * Something in the sheet would be lost: the scrim, Back and Escape call this instead of closing,
   * and browsers ask before the tab closes. `dismiss()` still closes.
   */
  guard?: () => void;
  // Accepted and ignored (former @gorhom props), so existing call sites keep compiling.
  enableDynamicSizing?: boolean;
  keyboardBehavior?: string;
  keyboardBlurBehavior?: string;
  android_keyboardInputMode?: string;
  backgroundStyle?: unknown;
  handleIndicatorStyle?: unknown;
};

function maxFraction(snapPoints: SheetProps['snapPoints'], fallback: number): number {
  const fractions = (snapPoints ?? [])
    .map((p) => (typeof p === 'string' && p.endsWith('%') ? parseFloat(p) / 100 : NaN))
    .filter((n) => Number.isFinite(n));
  return fractions.length > 0 ? Math.max(...fractions) : fallback;
}

/** Height of the on-screen keyboard (0 when hidden). Works inside a Modal on both platforms. */
function useKeyboardHeight(active: boolean): number {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    if (!active) return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => {
      const { height: reported, screenY } = e.endCoordinates;
      // Android, edge to edge: `height` leaves out the navigation bar under the keyboard, so a
      // sheet lifted by it sat that much behind the keyboard (KD-17). What the keyboard covers is
      // everything from its top edge to the bottom of the screen.
      const covered =
        Platform.OS === 'android' && screenY > 0 ? Dimensions.get('screen').height - screenY : 0;
      setHeight(Math.max(reported, covered));
    });
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
      setHeight(0);
    };
  }, [active]);
  return height;
}

/**
 * Which tokens a sheet's `--background` (its own surface) and `--card` / `--secondary` (groups and
 * fills on it) take. Light: grey surface, white groups (on a screen `--secondary` is a grey that
 * would vanish on the grey surface). Dark: one step up from a screen (P5: raised is lighter).
 */
export const SHEET_SURFACE: Record<
  ColorScheme,
  { background: ColorToken; card: ColorToken; secondary: ColorToken }
> = {
  light: { background: 'background', card: 'card', secondary: 'card' },
  dark: { background: 'card', card: 'popover', secondary: 'popover' },
};

/** CSS variables a sheet sets on its content (NativeWind `vars`, inherited on native and web). */
function sheetVars(scheme: ColorScheme, palette: Palette) {
  const { background, card, secondary } = SHEET_SURFACE[scheme];
  return vars({
    '--background': hexToHslTriplet(palette[background]),
    '--card': hexToHslTriplet(palette[card]),
    '--secondary': hexToHslTriplet(palette[secondary]),
  });
}

function Sheet({
  ref,
  children,
  onDismiss,
  accessibilityLabel,
  snapPoints,
  maxHeight = 0.92,
  fill = false,
  testID,
  portalHost,
  guard,
}: SheetProps) {
  const { colorScheme, colors } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  // Wide web window: the same content as a centred dialog.
  const { wide } = useLayout();
  const [visible, setVisible] = React.useState(false);
  const visibleRef = React.useRef(false);
  const onDismissRef = React.useRef(onDismiss);
  React.useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);
  const keyboard = useKeyboardHeight(visible);

  const endClose = React.useRef<(() => void) | null>(null);
  const close = React.useCallback(() => {
    if (!visibleRef.current) return;
    visibleRef.current = false;
    // Follow-ups (dialogs, other sheets) wait for the close animation: see sheet-queue.ts.
    endClose.current = beginSheetClose();
    setVisible(false);
    onDismissRef.current?.();
  }, []);

  // Browser Back closes the sheet, as Android's Back does.
  const leave = guard ?? close;
  useBackLayer(visible, leave, { guard: guard !== undefined });

  // Android has no onDismiss: the slide-out starts once the hidden state is committed, so the
  // close ends a fixed time after that (not after the tap; see sheet-queue.ts).
  React.useEffect(() => {
    const end = endClose.current;
    if (visible || !end) return;
    return endSheetCloseAfterCommit(end);
  }, [visible]);

  React.useImperativeHandle(
    ref,
    () => ({
      present: () => {
        visibleRef.current = true;
        setVisible(true);
      },
      dismiss: close,
    }),
    [close],
  );

  const fraction = maxFraction(snapPoints, maxHeight);
  // The system may already resize the modal window for the keyboard (Android adjustResize):
  // lift only by what the window did not absorb, so the sheet is never lifted twice.
  const [rootHeight, setRootHeight] = React.useState(0);
  const [baseHeight, setBaseHeight] = React.useState(0);
  const absorbed = keyboard > 0 && baseHeight > 0 ? Math.max(0, baseHeight - rootHeight) : 0;
  const lift = Math.max(0, keyboard - absorbed);
  const sheetHeight = windowHeight * fraction - lift;
  const surfaceVars = React.useMemo(() => sheetVars(colorScheme, colors), [colorScheme, colors]);

  return (
    <Modal
      visible={visible}
      transparent
      // No fade: while a dialog fades out, the web Modal can still pull the focus back.
      animationType={wide ? 'none' : 'slide'}
      {...(Platform.OS === 'web' ? { 'aria-label': accessibilityLabel } : null)}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={leave}
      onDismiss={() => endClose.current?.()}
    >
      <View
        style={[styles.root, wide && styles.rootWide]}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          setRootHeight(h);
          // Full height = the largest seen (portrait only); a smaller one means the system resized.
          setBaseHeight((b) => Math.max(b, h));
        }}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: overlay[colorScheme] }]}
          onPress={leave}
          // Distinct from a sheet's own "Close" (×) control (ux-spec 12.5): two controls with one
          // label confuse TalkBack users. Same wording as Material's modal bottom sheet scrim.
          accessibilityLabel={SCRIM_LABEL}
          role="button"
        />
        <View
          testID={testID}
          // On web the Modal itself is the labelled dialog.
          {...(Platform.OS === 'web'
            ? null
            : { accessibilityViewIsModal: true, accessibilityLabel })}
          style={[
            surfaceVars,
            {
              backgroundColor: colors[SHEET_SURFACE[colorScheme].background],
              ...(fill ? { height: sheetHeight } : { maxHeight: sheetHeight }),
              marginBottom: lift,
              borderTopLeftRadius: radius.group,
              borderTopRightRadius: radius.group,
              ...(wide ? styles.dialog : null),
            },
          ]}
        >
          {wide ? (
            <View style={styles.dialogTop} />
          ) : (
            <View style={styles.grabberArea} importantForAccessibility="no">
              <View style={[styles.grabber, { backgroundColor: colors.input }]} />
            </View>
          )}
          {/* While the keyboard is up, footers drop the navigation-bar inset and bodies give up
              their spare height, so a footer's commit stays above the keyboard (KD-17). */}
          <SheetKeyboardContext.Provider value={keyboard > 0}>
            {children}
          </SheetKeyboardContext.Provider>
        </View>
        {portalHost ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <PortalHost name={portalHost} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/** Content wrapper (kept for the former @gorhom API). */
function SheetView({ children, ...props }: ViewProps) {
  return <View {...props}>{children}</View>;
}

/** Text input inside a sheet (plain TextInput; NativeWind classes work). */
const SheetTextInput = TextInput;

/** No provider is needed any more; kept so the root layout does not change. */
function SheetProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

/** Screen-reader label of the scrim behind every sheet. */
export const SCRIM_LABEL = 'Close sheet';

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  rootWide: { justifyContent: 'center', alignItems: 'center' },
  dialog: { width: 560, maxWidth: '92%', borderRadius: radius.group, overflow: 'hidden' },
  dialogTop: { height: 12 },
  grabberArea: { alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  grabber: { width: 36, height: 5, borderRadius: 3 },
});

export { Sheet, SheetProvider, SheetTextInput, SheetView };
export { runAfterSheetsClose } from './sheet-queue';
export type { SheetProps, SheetRef };
