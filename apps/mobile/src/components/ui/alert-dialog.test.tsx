import { PortalHost } from '@rn-primitives/portal';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text, View } from 'react-native';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
} from './alert-dialog';
import { ConfirmDialog } from './confirm-dialog';

jest.mock('react-native-reanimated', () => {
  const anim: Record<string, unknown> = new Proxy({}, { get: () => () => anim });
  return { __esModule: true, FadeIn: anim, FadeOut: anim, ReduceMotion: { System: 0 } };
});
jest.mock('./native-only-animated-view', () => {
  const { View: V } = jest.requireActual('react-native');
  return { NativeOnlyAnimatedView: ({ children }: { children?: unknown }) => <V>{children}</V> };
});

/** A pending request cleared on close, like the completion gate's (T13). */
function Gate({ log }: { log: string[] }) {
  const pending = React.useRef<string | null>('task-1');
  const [open, setOpen] = React.useState(true);
  const close = () => {
    if (pending.current) log.push(`cancel ${pending.current}`);
    pending.current = null;
    setOpen(false);
  };
  const confirm = () => {
    if (pending.current) log.push(`confirm ${pending.current}`);
    pending.current = null;
    setOpen(false);
  };
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && close()}>
      <AlertDialogContent>
        <AlertDialogFooter>
          <AlertDialogCancel testID="cancel" onPress={close}>
            <Text>Cancel</Text>
          </AlertDialogCancel>
          <AlertDialogAction testID="ok" onPress={confirm}>
            <Text>Complete anyway</Text>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const withHost = (ui: React.ReactElement) => (
  <View>
    {ui}
    <PortalHost />
  </View>
);

describe('AlertDialogAction', () => {
  it('runs onPress before the dialog reports closed, so the pending action is still there', async () => {
    const log: string[] = [];
    await render(withHost(<Gate log={log} />));
    fireEvent.press(screen.getByTestId('ok'));
    expect(log).toEqual(['confirm task-1']);
  });

  it('Cancel still cancels once', async () => {
    const log: string[] = [];
    await render(withHost(<Gate log={log} />));
    fireEvent.press(screen.getByTestId('cancel'));
    expect(log).toEqual(['cancel task-1']);
  });
});

describe('ConfirmDialog', () => {
  it('calls onClose once, then onConfirm', async () => {
    const log: string[] = [];
    await render(
      withHost(
        <ConfirmDialog
          open
          onClose={() => log.push('close')}
          onConfirm={() => log.push('confirm')}
          title="Archive project?"
          confirmLabel="Archive"
          confirmTestID="ok"
        />,
      ),
    );
    fireEvent.press(screen.getByTestId('ok'));
    expect(log).toEqual(['close', 'confirm']);
  });
});
