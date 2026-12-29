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

/** react-native-reanimated, as far as the Table and the Calendar use it: nothing moves. */
export const reanimatedStub = {
  __esModule: true,
  default: { View, ScrollView },
  useSharedValue: <T,>(v: T) => ({ get: () => v, set: () => undefined, value: v }),
  useAnimatedStyle: () => ({}),
  useAnimatedScrollHandler: () => () => undefined,
};

/** react-native-worklets: runs at once. */
export const workletsStub = {
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
};

/** A gesture as `gestureHandlerStub` records it: what its chain was given. */
export type RecordedGesture = {
  kind: 'pan' | 'tap' | 'hold';
  enabled?: boolean;
  onStart?(e: object): void;
  onEnd?(e: object, success: boolean): void;
};

function recordGesture(kind: RecordedGesture['kind']) {
  const recorded: Record<string, unknown> = { kind };
  const chain: object = new Proxy(recorded, {
    get: (_, key) =>
      key === 'recorded'
        ? recorded
        : (value: unknown) => {
            recorded[String(key)] = value;
            return chain;
          },
  });
  return chain;
}

/**
 * react-native-gesture-handler. The gestures of a detector are the `gestures` of a view "gestures"
 * around its child, so a test can lift, hold and tap.
 */
export const gestureHandlerStub = {
  Gesture: {
    Pan: () => recordGesture('pan'),
    Tap: () => recordGesture('tap'),
    LongPress: () => recordGesture('hold'),
    Race: (...all: { recorded: RecordedGesture }[]) => all.map((g) => g.recorded),
  },
  GestureDetector: ({ children, gesture }: P & { gesture: unknown }) => (
    <View testID="gestures" {...{ gestures: Array.isArray(gesture) ? gesture : [] }}>
      {children}
    </View>
  ),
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
