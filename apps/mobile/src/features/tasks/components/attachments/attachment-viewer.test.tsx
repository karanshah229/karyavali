/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import type { AttachmentDoc } from '@/data/attachments';

import { AttachmentViewer, VIEWER_TOASTER } from './attachment-viewer';

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('@/components/ui/toast', () => {
  const { View } = require('react-native');
  return {
    toast: jest.fn(),
    Toaster: ({ id }: { id?: string }) => <View testID={`toaster-${id ?? 'root'}`} />,
  };
});
jest.mock('@/data/attachment-urls', () => ({
  useStorageUrl: () => ({ url: null, missing: false }),
}));
jest.mock('expo-image', () => ({ Image: require('react-native').View }));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const value = <T,>(v: T) => ({ get: () => v, set: () => undefined, value: v });
  return {
    __esModule: true,
    default: { View },
    useSharedValue: value,
    useAnimatedStyle: () => ({}),
    withTiming: <T,>(v: T) => v,
    ReduceMotion: { System: 'system' },
  };
});
jest.mock('react-native-gesture-handler', () => {
  const { View } = require('react-native');
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain }) as Record<
    string,
    unknown
  >;
  return {
    GestureHandlerRootView: View,
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: {
      Pan: () => chain,
      Pinch: () => chain,
      Tap: () => chain,
      Race: () => chain,
      Simultaneous: () => chain,
      Exclusive: () => chain,
    },
  };
});

const insideViewerModal = (el: { parent: unknown }) => {
  let node = el.parent as { props: Record<string, unknown>; parent: unknown } | null;
  while (node && node.props.presentationStyle !== 'fullScreen') node = node.parent as never;
  return !!node;
};

const photo = {
  id: 'a1',
  uploaderId: 'me',
  name: 'photo.jpg',
  mime: 'image/jpeg',
  size: 10,
  storagePath: 'attachments/home/t1/a1/file',
  thumbPath: 'attachments/home/t1/a1/thumb',
  commentId: null,
  createdAtMs: 1,
} as unknown as AttachmentDoc;

describe('AttachmentViewer ⋯ → Delete (F-4d vii)', () => {
  it('opens the delete alert inside the viewer Modal, above the photo', async () => {
    const onDelete = jest.fn();
    // No root PortalHost here: an alert sent to the app root would not render at all.
    await render(
      <AttachmentViewer
        images={[photo]}
        startId="a1"
        coverId={null}
        outbox={{}}
        directory={{ person: () => ({ name: 'Karan' }) } as never}
        viewerId="me"
        canSetCover={false}
        canDelete={() => true}
        saveLabel="Save to Photos"
        onClose={jest.fn()}
        onShare={jest.fn()}
        onSave={jest.fn()}
        onToggleCover={jest.fn()}
        onDelete={onDelete}
        onShowComment={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.viewer.delete));
    });

    const confirm = screen.getByTestId(TestIds.attachments.deleteConfirm);
    // Rendered inside the viewer's full-screen Modal window, not beneath it.
    let node = confirm.parent;
    while (node && node.props.presentationStyle !== 'fullScreen') node = node.parent;
    expect(node).toBeTruthy();

    await fireEvent.press(confirm);
    expect(onDelete).toHaveBeenCalledWith(photo);
  });
});

describe('AttachmentViewer ⋯ → Save to Photos', () => {
  it('shows "Saved to Photos" on the viewer\'s own Toaster, inside the Modal', async () => {
    const onSave = jest.fn().mockResolvedValue('saved');
    await render(
      <AttachmentViewer
        images={[photo]}
        startId="a1"
        coverId={null}
        outbox={{}}
        directory={{ person: () => ({ name: 'Karan' }) } as never}
        viewerId="me"
        canSetCover={false}
        canDelete={() => false}
        saveLabel="Save to Photos"
        onClose={jest.fn()}
        onShare={jest.fn()}
        onSave={onSave}
        onToggleCover={jest.fn()}
        onDelete={jest.fn()}
        onShowComment={jest.fn()}
      />,
    );
    expect(insideViewerModal(screen.getByTestId(`toaster-${VIEWER_TOASTER}`))).toBe(true);
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.viewer.save));
    });
    expect(onSave).toHaveBeenCalledWith(photo);
    expect(toast).toHaveBeenCalledWith('Saved', { toasterId: VIEWER_TOASTER });
  });
});
