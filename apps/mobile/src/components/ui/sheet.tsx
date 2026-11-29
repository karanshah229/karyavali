import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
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
type SheetRef = BottomSheetModal;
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
const SheetProvider = BottomSheetModalProvider;

export { Sheet, SheetProvider, SheetView };
export type { SheetProps, SheetRef };
