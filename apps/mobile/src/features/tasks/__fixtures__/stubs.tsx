/* Plain stand-ins for native/animated modules in component tests (used from jest.mock factories). */
import * as React from 'react';
import { Pressable, Text, View } from 'react-native';

type P = { children?: React.ReactNode; open?: boolean; onPress?: () => void; testID?: string };

const Pass = ({ children }: P) => <View>{children}</View>;
const Words = ({ children }: P) => <Text>{children}</Text>;
const Press = ({ children, onPress, testID }: P) => (
  <Pressable accessibilityRole="button" testID={testID} onPress={onPress}>
    {children}
  </Pressable>
);

/** components/ui/alert-dialog without Reanimated or portals. */
export const alertDialogStub = {
  AlertDialog: ({ children, open }: P) => (open ? <View>{children}</View> : null),
  AlertDialogContent: Pass,
  AlertDialogHeader: Pass,
  AlertDialogTitle: Words,
  AlertDialogDescription: Words,
  AlertDialogFooter: Pass,
  AlertDialogAction: Press,
  AlertDialogCancel: Press,
};

/** expo-router Stack.Screen: renders headerRight so header buttons are testable. */
export function StackScreenStub({
  options,
}: {
  options?: { headerRight?: () => React.ReactNode };
}) {
  return <View>{options?.headerRight?.()}</View>;
}

/** @react-native-community/datetimepicker */
export const dateTimePickerStub = {
  __esModule: true,
  default: ({ testID }: { testID?: string }) => <View testID={testID} />,
  DateTimePickerAndroid: { open: jest.fn() },
};

/** @shopify/flash-list as a plain FlatList (renders rows without layout). */
export function flashListStub() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { FlatList } = require('react-native');
  return { FlashList: FlatList };
}
