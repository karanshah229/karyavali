import { act, render } from '@testing-library/react-native';
import * as React from 'react';

import { isInProgress } from '@/lib/in-progress';

import { useAttachmentPicker } from './use-attachment-picker';

/** What the open preview or recorder was given: closing it ends the picking. */
let mockClose: () => void = () => undefined;
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/features/media-edit', () => ({
  discardCopy: jest.fn(),
  MediaPreview: ({ onClose }: { onClose(): void }) => {
    mockClose = onClose;
    return null;
  },
}));
jest.mock('@/features/voice', () => ({
  voiceFileName: () => 'Voice note',
  VoiceRecorder: ({ onDone }: { onDone(made: null): void }) => {
    mockClose = () => onDone(null);
    return null;
  },
}));
jest.mock('../../data/attachment-files', () => ({
  chooseFiles: jest.fn(async () => ({
    picked: [{ uri: 'file:///a.jpg', name: 'a.jpg', mime: 'image/jpeg', size: 1 }],
  })),
  prepareFiles: jest.fn(),
}));

let picker: ReturnType<typeof useAttachmentPicker>;
function Host() {
  const own = useAttachmentPicker();
  React.useEffect(() => {
    picker = own;
  });
  return own.element;
}

/** KD-87: a language from another device waits for these, or it would throw them away. */
describe('what is open counts as in progress', () => {
  it.each(['photos', 'voice'] as const)('%s, until it is closed', async (source) => {
    await render(<Host />);
    expect(isInProgress()).toBe(false);
    await act(async () => void picker.pick(source));
    expect(isInProgress()).toBe(true);
    await act(async () => mockClose());
    expect(isInProgress()).toBe(false);
  });
});
