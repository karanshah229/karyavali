import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { ATTACHMENT_MAX_BYTES } from '@karyavali/shared';

import * as media from '@/features/media-edit';

import { chooseFiles, prepareFiles } from './attachment-files';

jest.mock('@/features/media-edit', () => ({
  compressPhoto: jest.fn(),
  stripGifFile: jest.fn(),
  pictureKind: jest.fn(),
  fileSize: jest.fn(),
  discardCopy: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Paths: { document: 'doc', cache: 'cache' },
  Directory: jest.fn(() => ({ exists: true })),
  File: jest.fn((...parts: unknown[]) => ({
    uri: `file:///outbox/${String(parts[parts.length - 1])}`,
    copySync: jest.fn(),
  })),
}));

const compress = jest.mocked(media.compressPhoto);
const kind = jest.mocked(media.pictureKind);
const made = {
  uri: 'made',
  thumbUri: 'thumb',
  mime: 'image/jpeg' as const,
  bytes: 1000,
  width: 1600,
  height: 1200,
};
const file = (name: string | null, mime: string | null, size = 10) => ({
  uri: `file:///cache/${name ?? 'x'}`,
  name,
  mime,
  size,
});

beforeEach(() => {
  jest.clearAllMocks();
  compress.mockResolvedValue(made);
  kind.mockResolvedValue('jpeg');
});

it('only chooses: nothing is prepared before "Add"', async () => {
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cam.jpg', width: 4032, height: 3024, mimeType: 'image/jpeg' }],
  } as never);
  const { picked } = await chooseFiles('camera', 1);
  expect(picked).toMatchObject([{ uri: 'file:///cam.jpg', width: 4032, mime: 'image/jpeg' }]);
  expect(compress).not.toHaveBeenCalled();
});

it('says when the camera is off, and nothing when it was closed', async () => {
  jest
    .mocked(ImagePicker.launchCameraAsync)
    .mockResolvedValue({ canceled: true, assets: null } as never);
  expect(await chooseFiles('camera', 1)).toEqual({ picked: [] });
  jest
    .mocked(ImagePicker.requestCameraPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never);
  expect(await chooseFiles('camera', 1)).toEqual({ picked: [], cameraDenied: true });
  expect(await chooseFiles('photos', 0)).toEqual({ picked: [] });
});

it('makes each photo smaller with its edits, hands it over, and deletes the chosen copy', async () => {
  const edit = { crop: { x: 0, y: 0, w: 1, h: 0.5 }, turns: 1 as const };
  const onFile = jest.fn();
  const photo = { ...file('IMG 1.HEIC', 'image/heic'), edit };
  const { files, rejected } = await prepareFiles([photo], onFile);
  expect(compress).toHaveBeenCalledWith(photo, edit);
  expect(rejected).toEqual([]);
  expect(files).toMatchObject([
    { name: 'IMG 1.jpg', mime: 'image/jpeg', size: 1000, width: 1600, height: 1200 },
  ]);
  expect(files[0]!.uri).toMatch(/^file:\/\/\/outbox\/.*IMG_1\.jpg$/);
  expect(onFile).toHaveBeenCalledWith(files[0]);
  expect(media.discardCopy).toHaveBeenCalledWith(photo.uri);
});

it('prepares a photo from "Choose file" too, even without a type or a name that says so', async () => {
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
    canceled: false,
    assets: [
      { uri: 'file:///cache/a', name: 'a.jpg', mimeType: 'application/octet-stream' },
      { uri: 'file:///cache/b', name: 'download', mimeType: 'application/octet-stream' },
    ],
  } as never);
  const { picked } = await chooseFiles('file');
  const { files } = await prepareFiles(picked);
  expect(compress).toHaveBeenCalledTimes(2);
  expect(files.map((f) => f.name)).toEqual(['a.jpg', 'download.jpg']);
});

it('leaves documents as they are', async () => {
  kind.mockResolvedValue(null);
  const { files } = await prepareFiles([file('bill.pdf', 'application/pdf')]);
  expect(files).toMatchObject([{ name: 'bill.pdf', mime: 'application/pdf', thumbUri: null }]);
  expect(compress).not.toHaveBeenCalled();
});

it('keeps GIFs moving, unless one was cropped after all', async () => {
  kind.mockResolvedValue('gif');
  jest.mocked(media.stripGifFile).mockResolvedValue({ ...made, mime: 'image/gif' });
  const gif = file('a.gif', 'image/gif');
  expect((await prepareFiles([gif])).files[0]!.mime).toBe('image/gif');
  await prepareFiles([{ ...gif, edit: { crop: { x: 0, y: 0, w: 1, h: 0.5 }, turns: 0 } }]);
  expect(compress).toHaveBeenCalledTimes(1);
});

it('refuses a photo it can not prepare, never uploads it as it is, and goes on', async () => {
  compress.mockRejectedValueOnce(new Error('out of memory'));
  const { files, rejected } = await prepareFiles([
    file('bad.jpg', 'image/jpeg'),
    file('good.jpg', 'image/jpeg'),
  ]);
  expect(rejected).toEqual([{ name: 'bad.jpg', reason: 'failed' }]);
  expect(files.map((f) => f.name)).toEqual(['good.jpg']);
});

it('refuses what is still over 10 MB, and videos', async () => {
  compress.mockResolvedValueOnce({ ...made, bytes: ATTACHMENT_MAX_BYTES + 1 });
  const { files, rejected } = await prepareFiles([
    file('huge.png', 'image/png'),
    file('clip.mp4', 'video/mp4'),
  ]);
  expect(files).toEqual([]);
  expect(rejected.map((r) => r.reason)).toEqual(['too_big', 'video']);
});
