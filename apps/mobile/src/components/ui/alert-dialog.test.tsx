import { PortalHost } from '@rn-primitives/portal';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  ALERT_OVERLAY_TEST_ID,
} from './alert-dialog';
import { ConfirmDialog } from './confirm-dialog';

// A scrim whose fade never ran (stuck at opacity 0), as seen on the emulator.
jest.mock('./overlay-scrim', () => {
  const { View: V } = jest.requireActual('react-native');
  return { OverlayScrim: () => <V testID="scrim" style={{ opacity: 0 }} /> };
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

describe('AlertDialogOverlay', () => {
  it('keeps the alert visible when the scrim fade stalls: no faded or animated ancestor', async () => {
    await render(withHost(<Gate log={[]} />));
    const overlay = screen.getByTestId(ALERT_OVERLAY_TEST_ID);
    // The stalled scrim is hidden (opacity 0) and sits beside the alert, not around it.
    expect(screen.getByTestId('scrim', { includeHiddenElements: true }).parent).toBe(overlay);
    // Default queries skip anything under opacity 0, so finding the buttons proves they show.
    let node = screen.getByTestId('ok').parent;
    while (node) {
      const style = StyleSheet.flatten(node.props.style) as { opacity?: number } | undefined;
      expect(style?.opacity ?? 1).toBe(1);
      expect(node.props.entering).toBeUndefined();
      node = node.parent;
    }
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
