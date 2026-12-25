/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Image } from 'expo-image';
import * as React from 'react';
import { StyleSheet } from 'react-native';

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
/** Storage URLs known so far; the viewer sees null for the others. */
const mockUrls: Record<string, string> = {};
jest.mock('@/data/attachment-urls', () => ({
  useStorageUrl: (path: string | null, localUri?: string | null) => ({
    url: localUri ?? (path ? (mockUrls[path] ?? null) : null),
    missing: false,
  }),
  storageUrl: (path: string) => Promise.resolve(`https://files/${path}`),
}));
/** Whether this device shows PDFs in the viewer: browsers with a PDF view, never phones. */
let mockCanShowPdf = false;
jest.mock('./pdf-slide', () => {
  const { View } = require('react-native');
  return {
    canShowPdf: () => mockCanShowPdf,
    PdfSlide: (props: object) => <View testID="viewer.pdf" {...props} />,
  };
});
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: Object.assign(View, { prefetch: jest.fn(() => Promise.resolve(true)) }) };
});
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

const pdf = {
  ...photo,
  id: 'a2',
  name: 'invoice.pdf',
  mime: 'application/pdf',
  size: 2_400_000,
  storagePath: 'attachments/home/t1/a2/file',
  thumbPath: null,
} as unknown as AttachmentDoc;

const zip = {
  ...photo,
  id: 'a3',
  name: 'plans.zip',
  mime: 'application/zip',
  size: 5000,
  storagePath: 'attachments/home/t1/a3/file',
  thumbPath: null,
} as unknown as AttachmentDoc;

type ViewerProps = React.ComponentProps<typeof AttachmentViewer>;

async function renderViewer(overrides: Partial<ViewerProps> = {}) {
  const props: ViewerProps = {
    items: [photo],
    startId: 'a1',
    coverId: null,
    outbox: {},
    directory: { person: () => ({ name: 'Karan' }) } as never,
    viewerId: 'me',
    canSetCover: false,
    canDelete: () => false,
    saveLabel: 'Save to Photos',
    online: true,
    opening: null,
    notes: {},
    onClose: jest.fn(),
    onOpenFile: jest.fn(),
    onShare: jest.fn(),
    onSave: jest.fn(),
    onToggleCover: jest.fn(),
    onDelete: jest.fn(),
    onShowComment: jest.fn(),
    ...overrides,
  };
  return { props, view: await render(<AttachmentViewer {...props} />) };
}

const counter = () => screen.getByTestId(TestIds.viewer.counter).props.children;
const disabled = (testID: string) =>
  !!screen.getByTestId(testID).props.accessibilityState?.disabled;

describe('AttachmentViewer ⋯ → Delete (F-4d vii)', () => {
  it('opens the delete alert inside the viewer Modal, above the photo', async () => {
    const onDelete = jest.fn();
    // No root PortalHost here: an alert sent to the app root would not render at all.
    await renderViewer({ canDelete: () => true, onDelete });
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
    await renderViewer({ onSave });
    expect(insideViewerModal(screen.getByTestId(`toaster-${VIEWER_TOASTER}`))).toBe(true);
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.viewer.save));
    });
    expect(onSave).toHaveBeenCalledWith(photo);
    expect(toast).toHaveBeenCalledWith('Saved', { toasterId: VIEWER_TOASTER });
  });
});

describe('AttachmentViewer slideshow (KD-33)', () => {
  it('pages through photos and files in order with the arrows, dimmed at the ends', async () => {
    await renderViewer({ items: [photo, pdf, zip] });
    expect(counter()).toBe('1 of 3');
    expect(disabled(TestIds.viewer.previous)).toBe(true);
    expect(disabled(TestIds.viewer.next)).toBe(false);

    await fireEvent.press(screen.getByTestId(TestIds.viewer.next));
    expect(counter()).toBe('2 of 3');
    expect(screen.getByTestId(TestIds.viewer.file)).toBeTruthy();
    expect(screen.getByText('invoice.pdf')).toBeTruthy();
    expect(screen.getByText('2.3 MB')).toBeTruthy();
    expect(disabled(TestIds.viewer.previous)).toBe(false);

    await fireEvent.press(screen.getByTestId(TestIds.viewer.next));
    expect(counter()).toBe('3 of 3');
    expect(screen.getByText('plans.zip')).toBeTruthy();
    expect(disabled(TestIds.viewer.next)).toBe(true);

    // At the end the arrow does nothing.
    await fireEvent.press(screen.getByTestId(TestIds.viewer.next));
    expect(counter()).toBe('3 of 3');

    await fireEvent.press(screen.getByTestId(TestIds.viewer.previous));
    await fireEvent.press(screen.getByTestId(TestIds.viewer.previous));
    expect(counter()).toBe('1 of 3');
    expect(screen.queryByTestId(TestIds.viewer.file)).toBeNull();
  });

  it('labels the arrows for screen readers', async () => {
    await renderViewer({ items: [photo, pdf] });
    expect(screen.getByLabelText('Next attachment')).toBeTruthy();
    expect(screen.getByLabelText('Previous attachment')).toBeTruthy();
  });

  it('has no arrows with a single attachment', async () => {
    await renderViewer({ items: [pdf], startId: 'a2' });
    expect(counter()).toBe('1 of 1');
    expect(screen.queryByTestId(TestIds.viewer.next)).toBeNull();
    expect(screen.queryByTestId(TestIds.viewer.previous)).toBeNull();
  });

  it('starts at the attachment that was tapped, a file too', async () => {
    await renderViewer({ items: [photo, pdf, zip], startId: 'a2' });
    expect(counter()).toBe('2 of 3');
    expect(screen.getByText('invoice.pdf')).toBeTruthy();
  });

  it('opens a file through the existing open path', async () => {
    const { props } = await renderViewer({ items: [pdf], startId: 'a2' });
    await fireEvent.press(screen.getByTestId(TestIds.viewer.open));
    expect(props.onOpenFile).toHaveBeenCalledWith(pdf);
  });

  it('describes a file card with its name, size, uploader and position', async () => {
    await renderViewer({ items: [photo, pdf], startId: 'a2' });
    expect(
      screen.getByLabelText(/^invoice\.pdf, 2\.3 MB, added by You on .*, 2 of 2$/),
    ).toBeTruthy();
  });

  it('shows the upload state instead of Open while a file waits to upload', async () => {
    await renderViewer({
      items: [pdf],
      startId: 'a2',
      online: false,
      outbox: { a2: { id: 'a2', state: 'waiting', progress: 0 } as never },
    });
    expect(screen.queryByTestId(TestIds.viewer.open)).toBeNull();
    expect(screen.getByText('Waiting to upload')).toBeTruthy();
  });

  it('shows the offline line under a file that could not be opened', async () => {
    await renderViewer({
      items: [pdf],
      startId: 'a2',
      notes: { a2: 'Connect to the internet to open this file.' },
    });
    expect(screen.getByText('Connect to the internet to open this file.')).toBeTruthy();
    // Labelled itself, so Android does not describe it as just "busy" after a try (KD-33).
    expect(screen.getByTestId(TestIds.viewer.open).props.accessibilityLabel).toBe('Open');
  });

  it('offers Save and Set as cover for photos only', async () => {
    await renderViewer({ items: [photo, pdf], canSetCover: true });
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    expect(screen.getByTestId(TestIds.viewer.save)).toBeTruthy();
    expect(screen.getByTestId(TestIds.viewer.setCover)).toBeTruthy();
  });

  it("leaves Save and Set as cover out of a file's ⋯", async () => {
    await renderViewer({ items: [photo, pdf], startId: 'a2', canSetCover: true });
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    expect(screen.getByTestId(TestIds.viewer.share)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.viewer.save)).toBeNull();
    expect(screen.queryByTestId(TestIds.viewer.setCover)).toBeNull();
  });

  it('moves to the next attachment when the one on screen is deleted, and closes after the last', async () => {
    const { props, view } = await renderViewer({ items: [photo, pdf, zip], startId: 'a2' });
    await view.rerender(<AttachmentViewer {...props} items={[photo, zip]} />);
    expect(counter()).toBe('2 of 2');
    expect(screen.getByText('plans.zip')).toBeTruthy();
    await view.rerender(<AttachmentViewer {...props} items={[]} />);
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe('AttachmentViewer photo while it loads (KD-55)', () => {
  const sized = { ...photo, width: 2000, height: 1000 } as AttachmentDoc;
  const image = () => screen.getByTestId(TestIds.viewer.photo).props;
  const size = () => {
    const { width, height } = StyleSheet.flatten(image().style);
    return { width, height };
  };
  beforeEach(() => {
    for (const key of Object.keys(mockUrls)) delete mockUrls[key];
    jest.mocked(Image.prefetch).mockClear();
  });

  it.each([
    ['with a stored size', sized, 'fill'],
    ['without one', { ...photo, width: null, height: null } as AttachmentDoc, 'contain'],
  ])('keeps one size from nothing to thumbnail to full file, %s', async (_, item, fit) => {
    const { props, view } = await renderViewer({ items: [item] });
    const before = size();
    expect(before.width).toBeGreaterThan(0);

    mockUrls[item.thumbPath as string] = 'https://files/thumb';
    await view.rerender(<AttachmentViewer {...props} />);
    // A placeholder, never the source; its fit is explicit (expo-image's default shrinks it).
    expect(image().source).toBeNull();
    expect(image().placeholder).toEqual({ uri: 'https://files/thumb' });
    expect(image().placeholderContentFit).toBe(fit);
    expect(size()).toEqual(before);

    mockUrls[item.storagePath] = 'https://files/full';
    await view.rerender(<AttachmentViewer {...props} />);
    expect(image().source).toEqual({ uri: 'https://files/full' });
    expect(image().placeholder).toEqual({ uri: 'https://files/thumb' });
    expect(image().placeholderContentFit).toBe(fit);
    expect(size()).toEqual(before);
  });

  it('fetches the next and previous photos: thumbnails at once, files after this one', async () => {
    const other = (id: string) =>
      ({ ...sized, id, storagePath: `${id}/file`, thumbPath: `${id}/thumb` }) as AttachmentDoc;
    const items = [other('b1'), other('b2'), other('b3'), other('b4')];
    mockUrls['b2/file'] = 'https://files/b2/file';
    await renderViewer({ items, startId: 'b2' });
    const fetched = () => jest.mocked(Image.prefetch).mock.calls.map(([url]) => url);
    expect(fetched()).toEqual(['https://files/b3/thumb', 'https://files/b1/thumb']);

    await act(async () => image().onLoadEnd());
    expect(fetched().slice(2)).toEqual(['https://files/b3/file', 'https://files/b1/file']);
  });

  it('fetches a photo next to a file card, never the file or one still uploading', async () => {
    const waiting = { ...sized, id: 'a9', storagePath: 'a9/file', thumbPath: 'a9/thumb' };
    await renderViewer({
      items: [sized, pdf, zip, waiting as AttachmentDoc],
      startId: 'a2',
    });
    expect(jest.mocked(Image.prefetch).mock.calls.map(([url]) => url)).toEqual([
      `https://files/${sized.thumbPath}`,
      `https://files/${sized.storagePath}`,
    ]);

    jest.mocked(Image.prefetch).mockClear();
    await screen.unmount();
    await renderViewer({
      items: [zip, waiting as AttachmentDoc],
      startId: 'a3',
      outbox: { a9: { id: 'a9', state: 'waiting', progress: 0, fileUri: 'blob:9' } as never },
    });
    expect(Image.prefetch).not.toHaveBeenCalled();
  });
});

describe('AttachmentViewer PDF on the web (KD-33)', () => {
  const pdfSlide = () => screen.getByTestId(TestIds.viewer.pdf).props;
  beforeEach(() => {
    mockCanShowPdf = true;
    jest.mocked(Image.prefetch).mockClear();
  });
  afterEach(() => {
    mockCanShowPdf = false;
  });

  it('shows a PDF itself, named for screen readers; other files keep the card', async () => {
    await renderViewer({ items: [photo, pdf, zip], startId: 'a2' });
    expect(pdfSlide().label).toMatch(/^invoice\.pdf, 2\.3 MB, added by You on .*, 2 of 3$/);
    expect(pdfSlide().storagePath).toBe(pdf.storagePath);
    expect(screen.queryByTestId(TestIds.viewer.file)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.viewer.next));
    expect(screen.queryByTestId(TestIds.viewer.pdf)).toBeNull();
    expect(screen.getByTestId(TestIds.viewer.file)).toBeTruthy();
  });

  it('offers Open in ⋯, since there is no card with it', async () => {
    const { props } = await renderViewer({ items: [pdf], startId: 'a2' });
    await fireEvent.press(screen.getByTestId(TestIds.viewer.more));
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.viewer.menuOpen));
    });
    expect(props.onOpenFile).toHaveBeenCalledWith(pdf);
  });

  it('falls back to the card when the PDF cannot be shown', async () => {
    await renderViewer({ items: [photo, pdf], startId: 'a2' });
    await act(async () => pdfSlide().onFailed());
    expect(screen.queryByTestId(TestIds.viewer.pdf)).toBeNull();
    expect(screen.getByTestId(TestIds.viewer.open)).toBeTruthy();
  });

  it('keeps the card, with the upload state, while the PDF waits to upload', async () => {
    await renderViewer({
      items: [pdf],
      startId: 'a2',
      online: false,
      outbox: { a2: { id: 'a2', state: 'waiting', progress: 0 } as never },
    });
    expect(screen.queryByTestId(TestIds.viewer.pdf)).toBeNull();
    expect(screen.getByText('Waiting to upload')).toBeTruthy();
  });

  it('fetches the full photos next to it only after the PDF has loaded', async () => {
    await renderViewer({ items: [photo, pdf], startId: 'a2' });
    const fetched = () => jest.mocked(Image.prefetch).mock.calls.map(([url]) => url);
    expect(fetched()).toEqual([`https://files/${photo.thumbPath}`]);
    await act(async () => pdfSlide().onLoaded());
    expect(fetched().slice(1)).toEqual([`https://files/${photo.storagePath}`]);
  });
});
