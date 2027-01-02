/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { addAttachment, type AttachmentDoc, type PreparedFile } from '@/data/attachments';
import { discardCopy } from '@/features/media-edit';

import { AttachmentsSection as Section } from './attachments-section';
import { useAttachmentPicker, type AttachmentPicker } from './use-attachment-picker';
import { makeTask } from '../../__fixtures__/tasks';
import { chooseFiles, prepareFiles } from '../../data/attachment-files';

import type { AttachmentsController } from './use-attachments-controller';
import type { PickedFile, Rejection } from '../../domain/attachments';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('../../__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/data/attachments', () => ({ addAttachment: jest.fn(() => 'new') }));
jest.mock('@/data/attachment-urls', () => ({
  useStorageUrl: () => ({ url: null, missing: false }),
}));
jest.mock('../../data/attachment-files', () => ({
  chooseFiles: jest.fn(),
  prepareFiles: jest.fn(),
}));
// The preview has its own tests: here it only has "Add" (the first photos), "+" and "Close".
jest.mock('@/features/media-edit', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    discardCopy: jest.fn(),
    // No type and no ending: known by its first bytes.
    pictureKind: jest.fn(async (uri: string) => (uri === 'bytes-say-photo' ? 'jpeg' : null)),
    MediaPreview: (p: {
      photos: { uri: string }[];
      max: number;
      onAdd(photos: object[]): void;
      onMore(room: number): Promise<object[]>;
      onClose(): void;
    }) => (
      <>
        <Text testID="preview-photos">{`${p.photos.map((f) => f.uri).join()} of ${p.max}`}</Text>
        <Text testID="preview-add" onPress={() => p.onAdd(p.photos)} />
        <Text testID="preview-more" onPress={() => void p.onMore(9)} />
        <Text testID="preview-close" onPress={p.onClose} />
      </>
    ),
  };
});

/** Chosen in the picker, then made ready one after the other. */
function picks(files: PreparedFile[], rejected: Rejection[] = []) {
  jest.mocked(chooseFiles).mockResolvedValue({ picked: files });
  jest.mocked(prepareFiles).mockImplementation(async (_picked, onFile) => {
    files.forEach((file) => onFile?.(file));
    return { files, rejected };
  });
}

function att(id: string, mime = 'image/jpeg', name = `${id}.jpg`): AttachmentDoc {
  return {
    id,
    uploaderId: 'me',
    name,
    mime,
    size: 2_400_000,
    storagePath: `attachments/home/t1/${id}/file`,
    thumbPath: mime.startsWith('image/') ? `attachments/home/t1/${id}/thumb` : null,
    width: null,
    height: null,
    commentId: null,
    createdAt: null,
    deletedAt: null,
    updatedAt: null,
    lastModifiedBy: 'me',
    createdAtMs: 1,
    pending: false,
    fromCache: false,
  } as unknown as AttachmentDoc;
}

function controller(attachments: AttachmentDoc[], extra: Partial<AttachmentsController> = {}) {
  return {
    attachments,
    loading: false,
    outbox: {},
    online: true,
    coverId: null,
    notes: {},
    opening: null,
    press: jest.fn(),
    longPress: jest.fn(),
    openViewer: jest.fn(),
    context: {} as AttachmentsController['context'],
    elements: null,
    ...extra,
  } as AttachmentsController;
}

/** The section measures its width before laying out tiles. */
async function layout() {
  let node = screen.getByTestId(TestIds.attachments.header).parent;
  while (node && !node.props.onLayout) node = node.parent;
  await act(async () => {
    node?.props.onLayout({ nativeEvent: { layout: { width: 358, height: 400 } } });
  });
}

const directory = {
  person: (id: string) => ({ label: id === 'asha' ? 'Asha' : 'Someone' }),
} as unknown as PeopleDirectory;

let mockVoice = true;
jest.mock('@/features/voice', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    VS: jest.requireActual('@/features/voice/strings').VS,
    voiceSupported: () => mockVoice,
    voiceFileName: () => 'Voice note.m4a',
    VoiceRecorder: (p: { onDone(recording: object | null): void }) => (
      <>
        <Text
          testID="voice-add"
          onPress={() => p.onDone({ uri: 'v', mime: 'audio/mp4', durationMs: 23_000 })}
        />
        <Text testID="voice-close" onPress={() => p.onDone(null)} />
      </>
    ),
    VoicePlayer: (p: { title: string; note: string | null; trailing: React.ReactNode }) => (
      <>
        <Text>{p.title}</Text>
        <Text>{p.note}</Text>
        {p.trailing}
      </>
    ),
  };
});

let picker: AttachmentPicker;
/** The task screen owns the picker. */
function AttachmentsSection(
  props: Omit<React.ComponentProps<typeof Section>, 'picker' | 'directory' | 'viewerId'>,
) {
  const own = useAttachmentPicker();
  React.useEffect(() => {
    picker = own;
  });
  return <Section {...props} picker={own} directory={directory} viewerId="me" />;
}

const task = makeTask({ id: 't1', projectId: 'home' });
const idle = { adding: false, onAddingChange: () => {} };
const FILE = {
  name: 'photo.jpg',
  mime: 'image/jpeg',
  size: 10,
  uri: 'u',
  thumbUri: 't',
  width: 1,
  height: 1,
};

/** The task screen's side: "Add details" → "Attachment" sets adding; the section clears it. */
async function renderAdding(initial: AttachmentDoc[]) {
  let setList: (list: AttachmentDoc[]) => void = () => {};
  let start: () => void = () => {};
  const onAddingChange = jest.fn();
  function Host() {
    const [adding, setAdding] = React.useState(false);
    const [list, set] = React.useState(initial);
    React.useEffect(() => {
      setList = set;
      start = () => setAdding(true);
    }, []);
    const change = React.useCallback((next: boolean) => {
      onAddingChange(next);
      setAdding(next);
    }, []);
    return (
      <AttachmentsSection
        task={task}
        controller={controller(list)}
        canAdd
        adding={adding}
        onAddingChange={change}
      />
    );
  }
  await render(<Host />);
  await act(async () => start());
  return {
    onAddingChange,
    setList: async (list: AttachmentDoc[]) => {
      await act(async () => setList(list));
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockVoice = true;
});

describe('AttachmentsSection (12.4.5)', () => {
  it('is absent without attachments until "Add details" asks for it', async () => {
    const { rerender } = await render(
      <AttachmentsSection task={task} controller={controller([])} canAdd {...idle} />,
    );
    expect(screen.queryByTestId(TestIds.attachments.header)).toBeNull();
    await rerender(
      <AttachmentsSection
        task={task}
        controller={controller([])}
        canAdd
        adding
        onAddingChange={jest.fn()}
      />,
    );
    expect(screen.getByTestId(TestIds.attachments.header)).toHaveTextContent('Attachments');
  });

  it('backs out when the Add menu closes without a choice (F-4d vi)', async () => {
    const harness = await renderAdding([]);
    expect(screen.getByTestId(TestIds.attachments.header)).toBeTruthy();
    await act(async () => {
      fireEvent(screen.getByLabelText('Add attachment'), 'requestClose');
    });
    expect(harness.onAddingChange).toHaveBeenCalledWith(false);
    expect(screen.queryByTestId(TestIds.attachments.header)).toBeNull();
  });

  it('backs out when the picker returns no file (F-4d vi)', async () => {
    picks([]);
    const harness = await renderAdding([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addFile));
    });
    expect(addAttachment).not.toHaveBeenCalled();
    expect(harness.onAddingChange).toHaveBeenCalledWith(false);
    expect(screen.queryByTestId(TestIds.attachments.header)).toBeNull();
  });

  it('keeps showing after a pick until the file is listed, then stops adding', async () => {
    picks([FILE]);
    const harness = await renderAdding([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addFile));
    });
    expect(addAttachment).toHaveBeenCalledWith(task, FILE);
    expect(harness.onAddingChange).not.toHaveBeenCalled();
    expect(screen.getByTestId(TestIds.attachments.header)).toBeTruthy();
    await harness.setList([att('new')]);
    expect(harness.onAddingChange).toHaveBeenCalledWith(false);
    expect(screen.getByTestId(TestIds.attachments.header)).toHaveTextContent('Attachments · 1');
  });

  it('hides once the last attachment is deleted (F-4d xi)', async () => {
    const harness = await renderAdding([]);
    await harness.setList([att('a1')]);
    await layout();
    expect(screen.getByTestId(TestIds.attachments.add)).toBeTruthy();
    await harness.setList([]);
    expect(screen.queryByTestId(TestIds.attachments.header)).toBeNull();
    expect(screen.queryByTestId(TestIds.attachments.add)).toBeNull();
  });

  it('shows the first 6 tiles, then "Show all ({n})" expands in place', async () => {
    const list = Array.from({ length: 8 }, (_, i) => att(`a${i}`));
    await render(<AttachmentsSection task={task} controller={controller(list)} canAdd {...idle} />);
    await layout();
    expect(screen.getByTestId(TestIds.attachments.header)).toHaveTextContent('Attachments · 8');
    expect(screen.queryByTestId(TestIds.attachments.tile('a6'))).toBeNull();
    expect(screen.queryByTestId(TestIds.attachments.add)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.attachments.showAll));
    expect(screen.getByTestId(TestIds.attachments.tile('a7'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.attachments.add)).toBeTruthy();
  });

  it('hides the Add tile from people who cannot add', async () => {
    await render(
      <AttachmentsSection
        task={task}
        controller={controller([att('a1')])}
        canAdd={false}
        {...idle}
      />,
    );
    await layout();
    expect(screen.getByTestId(TestIds.attachments.tile('a1'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.attachments.add)).toBeNull();
  });

  it('passes taps and long-presses to the controller and labels file tiles', async () => {
    const c = controller([att('f1', 'application/pdf', 'report.pdf')]);
    await render(<AttachmentsSection task={task} controller={c} canAdd {...idle} />);
    await layout();
    const tile = screen.getByTestId(TestIds.attachments.tile('f1'));
    expect(tile.props.accessibilityLabel).toBe('report.pdf, 2.3 MB');
    await fireEvent.press(tile);
    await fireEvent(tile, 'longPress');
    expect(c.press).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }));
    expect(c.longPress).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }));
  });

  it('shows upload states and "Waiting to upload"', async () => {
    const c = controller([att('a1'), att('a2')], {
      outbox: {
        a1: { state: 'waiting', progress: 0 },
        a2: { state: 'uploading', progress: 0.5 },
      } as unknown as AttachmentsController['outbox'],
    });
    await render(<AttachmentsSection task={task} controller={c} canAdd {...idle} />);
    await layout();
    expect(screen.getByText('Waiting to upload')).toBeTruthy();
    expect(screen.getByTestId(TestIds.attachments.tile('a2')).props.accessibilityLabel).toContain(
      'Uploading, 50 percent',
    );
  });

  it('adds picked files and lists refused ones under the grid', async () => {
    const file = {
      name: 'photo.jpg',
      mime: 'image/jpeg',
      size: 10,
      uri: 'u',
      thumbUri: 't',
      width: 1,
      height: 1,
    };
    picks(
      [file],
      [
        { name: 'clip.mp4', reason: 'video' },
        { name: 'big.pdf', reason: 'too_big' },
      ],
    );
    await render(
      <AttachmentsSection task={task} controller={controller([att('a1')])} canAdd {...idle} />,
    );
    await layout();
    await fireEvent.press(screen.getByTestId(TestIds.attachments.add));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addPhotos));
    });
    expect(chooseFiles).toHaveBeenCalledWith('photos', undefined);
    // Nothing is added before "Add" in the preview (KD-87).
    expect(prepareFiles).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-add'));
    });
    expect(addAttachment).toHaveBeenCalledWith(task, file);
    expect(screen.getByTestId(TestIds.attachments.error)).toHaveTextContent(
      "Videos can't be attached.big.pdf is over 10 MB.",
    );
  });

  it('adds nothing when the preview is closed', async () => {
    picks([FILE]);
    const harness = await renderAdding([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addPhotos));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-close'));
    });
    expect(prepareFiles).not.toHaveBeenCalled();
    expect(addAttachment).not.toHaveBeenCalled();
    expect(discardCopy).toHaveBeenCalledWith(FILE.uri);
    expect(harness.onAddingChange).toHaveBeenCalledWith(false);
  });

  it('deletes the copies of photos that were left out', async () => {
    picks([FILE]);
    await renderAdding([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addPhotos));
    });
    jest.mocked(discardCopy).mockClear();
    jest.mocked(chooseFiles).mockResolvedValue({ picked: [{ ...FILE, uri: 'left-out' }] });
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-more'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-add'));
    });
    expect(jest.mocked(discardCopy).mock.calls).toEqual([['left-out']]);
  });
});

describe('pasted and dropped files (KD-87)', () => {
  const file = (uri: string, mime: string | null, name = uri): PickedFile => ({
    uri,
    name,
    mime,
    size: 10,
  });
  const photo = (uri: string) => file(uri, 'image/png', `${uri}.png`);
  const pdf = (uri: string) => file(uri, 'application/pdf', `${uri}.pdf`);
  /** What was made ready, in order. */
  const prepared = () =>
    jest.mocked(prepareFiles).mock.calls.map(([files]) => files.map(({ uri }) => uri).join());
  const add = jest.fn();

  async function take(files: PickedFile[], more: { max?: number; preview?: boolean } = {}) {
    const done = picker.take(files, {
      room: () => more.max ?? 10,
      tooMany: 'Too many.',
      onFile: add,
      preview: more.preview,
    });
    await act(async () => {
      await Promise.resolve();
    });
    return done;
  }

  beforeEach(async () => {
    jest.mocked(prepareFiles).mockImplementation(async (files, onFile) => {
      const made = files.map((f) => ({ ...FILE, uri: f.uri }));
      made.forEach((f) => onFile?.(f));
      return { files: made, rejected: [] };
    });
    await render(
      <AttachmentsSection task={task} controller={controller([att('a1')])} canAdd {...idle} />,
    );
  });

  it('adds documents at once and photos after the preview', async () => {
    void take([photo('a'), pdf('b'), file('bytes-say-photo', null), photo('c')]);
    await screen.findByText('a,bytes-say-photo,c of 9');
    expect(prepared()).toEqual(['b']);
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-add'));
    });
    expect(prepared()).toEqual(['b', 'a,bytes-say-photo,c']);
    expect(add).toHaveBeenCalledTimes(4);
  });

  it('keeps the documents when the preview is closed', async () => {
    void take([photo('a'), pdf('b')]);
    await screen.findByTestId('preview-close');
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-close'));
    });
    expect(prepared()).toEqual(['b']);
    expect(jest.mocked(discardCopy).mock.calls).toEqual([['a']]);
  });

  it('takes as many as there is room for, and says so', async () => {
    await act(async () => void (await take([pdf('a'), pdf('b'), pdf('c')], { max: 2 })));
    expect(prepared()).toEqual(['a,b']);
    expect(discardCopy).toHaveBeenCalledWith('c');
    expect(screen.getByTestId(TestIds.attachments.error)).toHaveTextContent('Too many.');
    jest.mocked(prepareFiles).mockClear();
    await act(async () => void (await take([photo('d')], { max: 0 })));
    expect(prepared()).toEqual([]);
    expect(screen.queryByTestId('preview-add')).toBeNull();
  });

  it('opens no preview for videos, which are refused', async () => {
    await act(async () => void (await take([file('v', 'video/mp4', 'v.mp4')])));
    expect(prepared()).toEqual(['v']);
  });

  it('adds photos directly where there is no preview (phones)', async () => {
    await act(async () => void (await take([photo('a')], { preview: false })));
    expect(prepared()).toEqual(['a']);
  });

  it('lets a second paste wait for the first', async () => {
    void take([photo('a')]);
    await screen.findByText('a of 10');
    void take([photo('b')]);
    expect(screen.getByText('a of 10')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId('preview-add'));
    });
    await screen.findByText('b of 10');
    expect(prepared()).toEqual(['a']);
  });
});

describe('voice notes (KD-87)', () => {
  const voice = (id: string, uploaderId = 'asha') => ({
    ...att(id, 'audio/mp4', 'Voice note.m4a'),
    uploaderId,
    durationMs: 23_000,
  });
  const show = async (list: AttachmentDoc[], extra?: Partial<AttachmentsController>) => {
    const own = controller(list, extra);
    await render(<AttachmentsSection task={task} controller={own} canAdd {...idle} />);
    await layout();
    return own;
  };

  it('are rows with a name and a menu, not tiles', async () => {
    const own = await show([att('a1'), voice('v1'), voice('v2', 'me')]);
    expect(screen.getByText('Voice note from Asha')).toBeTruthy();
    expect(screen.getByText('Your voice note')).toBeTruthy();
    expect(screen.queryByTestId(TestIds.attachments.tile('v1'))).toBeNull();
    expect(screen.getByTestId(TestIds.attachments.header)).toHaveTextContent('Attachments · 3');
    fireEvent.press(screen.getByTestId(TestIds.voice.more('v1')));
    expect(own.longPress).toHaveBeenCalledWith(own.attachments[1]);
  });

  it('say how the upload is going', async () => {
    const entry = { id: 'v1', state: 'waiting', progress: 0, fileUri: 'v' };
    await show([voice('v1', 'me')], { outbox: { v1: entry } as never, online: false });
    expect(screen.getAllByText('Waiting to upload').length).toBeGreaterThan(0);
  });

  it('shows three, and the rest with "Show all"', async () => {
    await show(['v1', 'v2', 'v3', 'v4'].map((id) => voice(id)));
    expect(screen.queryByTestId(TestIds.voice.row('v4'))).toBeNull();
    await act(async () => void fireEvent.press(screen.getByTestId(TestIds.attachments.showAll)));
    expect(screen.getByTestId(TestIds.voice.row('v4'))).toBeTruthy();
  });

  it('stay files in an app that cannot play them', async () => {
    mockVoice = false;
    await show([voice('v1')]);
    expect(screen.getByTestId(TestIds.attachments.tile('v1'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.attachments.addVoice)).toBeNull();
  });

  it('are recorded from the Add menu and added with their length', async () => {
    jest.mocked(prepareFiles).mockImplementation(async (picked, onFile) => {
      const files = picked.map((p) => ({ ...FILE, ...p }) as PreparedFile);
      files.forEach((file) => onFile?.(file));
      return { files, rejected: [] };
    });
    await renderAdding([]);
    await act(async () => void fireEvent.press(screen.getByTestId(TestIds.attachments.addVoice)));
    await act(async () => void fireEvent.press(screen.getByTestId('voice-add')));
    expect(addAttachment).toHaveBeenCalledWith(
      task,
      expect.objectContaining({ uri: 'v', mime: 'audio/mp4', durationMs: 23_000 }),
    );
    expect(chooseFiles).not.toHaveBeenCalled();
  });

  it('nothing is added when the recorder is closed', async () => {
    const { onAddingChange } = await renderAdding([]);
    await act(async () => void fireEvent.press(screen.getByTestId(TestIds.attachments.addVoice)));
    await act(async () => void fireEvent.press(screen.getByTestId('voice-close')));
    expect(addAttachment).not.toHaveBeenCalled();
    expect(onAddingChange).toHaveBeenLastCalledWith(false);
  });
});
