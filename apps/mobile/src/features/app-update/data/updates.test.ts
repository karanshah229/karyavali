import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

import { downloadCriticalUpdate } from './updates';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock('expo-updates', () => ({
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
}));

const check = Updates.checkForUpdateAsync as jest.Mock;
const fetchUpdate = Updates.fetchUpdateAsync as jest.Mock;
const manifest = (criticalUpdate?: number) => ({
  extra: { expoClient: { extra: { criticalUpdate } } },
});
const running = (criticalUpdate?: number) =>
  Object.assign(Constants.expoConfig as object, { extra: { criticalUpdate } });
const published = (n?: number) => {
  check.mockResolvedValue({ isAvailable: true, manifest: manifest(n) });
  fetchUpdate.mockResolvedValue({ isNew: true, manifest: manifest(n) });
};

beforeEach(() => {
  jest.clearAllMocks();
  running(1);
});

it('no update, or a normal one: nothing to ask and nothing extra downloaded', async () => {
  check.mockResolvedValue({ isAvailable: false });
  await expect(downloadCriticalUpdate()).resolves.toBe(false);
  published(1);
  await expect(downloadCriticalUpdate()).resolves.toBe(false);
  expect(fetchUpdate).not.toHaveBeenCalled();
});

it('a critical update, also when the running build has no number yet', async () => {
  published(2);
  await expect(downloadCriticalUpdate()).resolves.toBe(true);
  running(undefined);
  published(1);
  await expect(downloadCriticalUpdate()).resolves.toBe(true);
});

it('a normal update after a missed critical one (it carries the raised number)', async () => {
  running(0);
  published(1);
  await expect(downloadCriticalUpdate()).resolves.toBe(true);
});

it('the downloaded update decides, not the one the check saw', async () => {
  published(2);
  fetchUpdate.mockResolvedValue({ isNew: true, manifest: manifest(1) });
  await expect(downloadCriticalUpdate()).resolves.toBe(false);
  fetchUpdate.mockResolvedValue({ isNew: false, isRollBackToEmbedded: true });
  await expect(downloadCriticalUpdate()).resolves.toBe(false);
});

it('a failed download rejects', async () => {
  published(2);
  fetchUpdate.mockRejectedValue(new Error('offline'));
  await expect(downloadCriticalUpdate()).rejects.toThrow('offline');
});
