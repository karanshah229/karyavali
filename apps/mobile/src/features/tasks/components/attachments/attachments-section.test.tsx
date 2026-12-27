/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { addAttachment, type AttachmentDoc } from '@/data/attachments';

import { AttachmentsSection } from './attachments-section';
import { makeTask } from '../../__fixtures__/tasks';
import { pickAttachments } from '../../data/attachment-files';

import type { AttachmentsController } from './use-attachments-controller';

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
jest.mock('../../data/attachment-files', () => ({ pickAttachments: jest.fn() }));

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
    setList = set;
    start = () => setAdding(true);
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

beforeEach(() => jest.clearAllMocks());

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
    jest.mocked(pickAttachments).mockResolvedValue({ files: [], rejected: [] });
    const harness = await renderAdding([]);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addFile));
    });
    expect(addAttachment).not.toHaveBeenCalled();
    expect(harness.onAddingChange).toHaveBeenCalledWith(false);
    expect(screen.queryByTestId(TestIds.attachments.header)).toBeNull();
  });

  it('keeps showing after a pick until the file is listed, then stops adding', async () => {
    jest.mocked(pickAttachments).mockResolvedValue({ files: [FILE], rejected: [] });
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
    jest.mocked(pickAttachments).mockResolvedValue({
      files: [file],
      rejected: [
        { name: 'clip.mp4', reason: 'video' },
        { name: 'big.pdf', reason: 'too_big' },
      ],
    });
    await render(
      <AttachmentsSection task={task} controller={controller([att('a1')])} canAdd {...idle} />,
    );
    await layout();
    await fireEvent.press(screen.getByTestId(TestIds.attachments.add));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.attachments.addPhotos));
    });
    expect(pickAttachments).toHaveBeenCalledWith('photos', undefined, undefined);
    expect(addAttachment).toHaveBeenCalledWith(task, file);
    expect(screen.getByTestId(TestIds.attachments.error)).toHaveTextContent(
      "Videos can't be attached.big.pdf is over 10 MB.",
    );
  });
});
