import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { pickAttachments } from './attachment-files';

const mockSave = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  ImageManipulator: { manipulate: jest.fn() },
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system', () => ({
  Paths: { document: 'doc', cache: 'cache' },
  Directory: jest.fn(() => ({ exists: true })),
  File: jest.fn((...parts: unknown[]) => ({
    uri: `file:///${String(parts[parts.length - 1])}`,
    size: 1000,
    copySync: jest.fn(),
  })),
}));

const rendered = { saveAsync: mockSave };
const manipulate = ImageManipulator.manipulate as jest.Mock;
const camera = ImagePicker.launchCameraAsync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  manipulate.mockReturnValue({ renderAsync: async () => rendered });
  mockSave
    .mockResolvedValueOnce({ uri: 'file:///big.jpg', width: 1536, height: 2048 })
    .mockResolvedValueOnce({ uri: 'file:///small.jpg', width: 384, height: 512 });
  camera.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cam.jpg', width: 4032, height: 3024, mimeType: 'image/jpeg' }],
  });
});

it('decodes a camera photo once, at the size it is kept, and the thumbnail from that', async () => {
  const onPicked = jest.fn(() => expect(manipulate).not.toHaveBeenCalled());
  const { files, rejected } = await pickAttachments('camera', 1, onPicked);
  expect(rejected).toEqual([]);
  expect(onPicked).toHaveBeenCalledTimes(1);
  expect(manipulate.mock.calls).toEqual([
    ['file:///cam.jpg', { maxWidth: 2048, maxHeight: 2048 }],
    [rendered, { maxWidth: 512, maxHeight: 512 }],
  ]);
  // The size as it is shown: the camera reports a photo held upright as lying down.
  expect(files[0]).toMatchObject({ width: 1536, height: 2048 });
});

it('says nothing was chosen when the camera was closed', async () => {
  camera.mockResolvedValue({ canceled: true, assets: null });
  const onPicked = jest.fn();
  expect(await pickAttachments('camera', 1, onPicked)).toEqual({ files: [], rejected: [] });
  expect(onPicked).not.toHaveBeenCalled();
});

it('reports a photo that could not be prepared', async () => {
  manipulate.mockReturnValue({ renderAsync: () => Promise.reject(new Error('out of memory')) });
  const { files, rejected } = await pickAttachments('camera', 1);
  expect(files).toEqual([]);
  expect(rejected).toMatchObject([{ reason: 'failed' }]);
});
