/* Plain stand-ins for native/animated modules in component tests (used from jest.mock factories). */
import * as React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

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
  // Closed, the real one is still an empty view: it counts as a child of a column with a gap.
  AlertDialog: ({ children, open }: P) => <View>{open ? children : null}</View>,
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

/** react-native-reanimated, as far as the Table uses it: nothing moves. */
export const reanimatedStub = {
  __esModule: true,
  default: { View, ScrollView },
  useSharedValue: <T,>(v: T) => ({ get: () => v, set: () => undefined, value: v }),
  useAnimatedStyle: () => ({}),
  useAnimatedScrollHandler: () => () => undefined,
};

/** @shopify/flash-list as a plain FlatList (renders rows without layout). */
export function flashListStub() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { FlatList } = require('react-native');
  return { FlashList: FlatList };
}

/** An open action sheet drawn inline: its title, message, footnote and one button per action. */
export function ActionSheetStub(props: {
  open: boolean;
  onClose(): void;
  title?: string;
  footnote?: string;
  testID?: string;
  actions?: { key: string; label: string; testID?: string; onPress(): void }[];
  sections?: { actions: { key: string; label: string; testID?: string; onPress(): void }[] }[];
}) {
  if (!props.open) return null;
  const actions = [...(props.sections ?? []).flatMap((s) => s.actions), ...(props.actions ?? [])];
  return (
    <View testID={props.testID}>
      <Text>{props.title}</Text>
      {props.footnote ? <Text>{props.footnote}</Text> : null}
      {actions.map((a) => (
        <Pressable
          key={a.key}
          testID={a.testID}
          role="button"
          onPress={() => {
            props.onClose();
            a.onPress();
          }}
        >
          <Text>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
