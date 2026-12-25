import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useInProgress } from '@/lib/in-progress';

type FormScreenProps = {
  children: React.ReactNode;
  /** Primary action attached above the keyboard (ux-spec §14.4). */
  footer?: React.ReactNode;
  testID?: string;
  /** Screens without a navigation header need the top safe area. */
  topInset?: boolean;
};

/** Space kept under the focused field so it never hides behind the footer. */
const FOOTER_CLEARANCE = 96;

/**
 * Layout for onboarding and form screens (react-native-keyboard-controller, the same on iOS and
 * Android edge-to-edge):
 * - content scrolls and keeps the focused field visible (KeyboardAwareScrollView), so nothing
 *   clips at 200 % font size;
 * - the footer button rides on top of the keyboard (KeyboardStickyView). When the keyboard is
 *   closed it sits above the bottom safe area; when open, directly above the keyboard.
 */
export function FormScreen({ children, footer, testID, topInset = false }: FormScreenProps) {
  const insets = useSafeAreaInsets();
  useInProgress(true);
  return (
    <SafeAreaView testID={testID} className="flex-1 bg-background" edges={topInset ? ['top'] : []}>
      <KeyboardAwareScrollView
        // Third-party component: plain styles (NativeWind classNames are not mapped onto it).
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        bottomOffset={footer ? FOOTER_CLEARANCE : 24}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer ? (
        // Closed: lifted by the bottom inset. Open: the keyboard covers the inset area, so the
        // offset cancels it and the button sits right on the keyboard.
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
          <View
            className="gap-3 bg-background px-4 pt-2"
            style={{ paddingBottom: insets.bottom + 12 }}
          >
            {footer}
          </View>
        </KeyboardStickyView>
      ) : (
        <View style={{ height: insets.bottom }} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { flexGrow: 1, gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
});
