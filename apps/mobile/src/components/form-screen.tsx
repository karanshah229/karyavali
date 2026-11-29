import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

type FormScreenProps = {
  children: React.ReactNode;
  /** Primary action pinned above the keyboard (ux-spec §14.4). */
  footer?: React.ReactNode;
  testID?: string;
  /** Screens without a navigation header need the top safe area. */
  topInset?: boolean;
};

/**
 * Layout for onboarding and form screens: content scrolls (so it never clips at 200 % font
 * size), the primary button rides on the keyboard.
 */
export function FormScreen({ children, footer, testID, topInset = false }: FormScreenProps) {
  return (
    <SafeAreaView
      testID={testID}
      className="flex-1 bg-background"
      edges={topInset ? ['top', 'bottom'] : ['bottom']}
    >
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerClassName="grow gap-3 px-4 pb-6 pt-4"
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer ? <View className="gap-3 px-4 pb-3 pt-2">{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
