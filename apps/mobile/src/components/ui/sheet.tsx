import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetTextInput,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import { cssInterop } from 'nativewind';
import * as React from 'react';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { overlay } from '@/theme/tokens';

/**
 * Bottom sheets for quick add, pickers and short confirmations (ux-spec §7), built on
 * @gorhom/bottom-sheet (React Native Reusables has no native bottom sheet). Full-screen places
 * (task detail, settings) are routes, not sheets.
 *
 * Usage:
 *   const ref = React.useRef<SheetRef>(null);
 *   <Sheet ref={ref} snapPoints={['50%']} accessibilityLabel="Quick add">
 *     <SheetView>…</SheetView>
 *   </Sheet>
 *   ref.current?.present();
 *
 * `SheetProvider` is mounted once in the root layout.
 */
// unknown data type: the default (never) makes useRef<SheetRef> unassignable to the ref prop.
type SheetRef = BottomSheetModal<unknown>;
type SheetProps = React.ComponentProps<typeof BottomSheetModal>;

function Sheet({ children, backgroundStyle, handleIndicatorStyle, ...props }: SheetProps) {
  const { colorScheme, colors } = useColorScheme();
  const renderBackdrop = React.useCallback(
    (backdrop: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...backdrop}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={1}
        style={[backdrop.style, { backgroundColor: overlay[colorScheme] }]}
      />
    ),
    [colorScheme],
  );
  return (
    <BottomSheetModal
      backdropComponent={renderBackdrop}
      backgroundStyle={[{ backgroundColor: colors.card }, backgroundStyle]}
      handleIndicatorStyle={[{ backgroundColor: colors.input }, handleIndicatorStyle]}
      enableDynamicSizing
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      {...props}
    >
      {children}
    </BottomSheetModal>
  );
}

const SheetView = BottomSheetView;

/** Text input inside a sheet (keeps the sheet above the keyboard); takes NativeWind classes. */
const SheetTextInput = BottomSheetTextInput;
cssInterop(SheetTextInput, { className: 'style' });
const SheetProvider = BottomSheetModalProvider;

export { Sheet, SheetProvider, SheetTextInput, SheetView };
export type { SheetProps, SheetRef };
