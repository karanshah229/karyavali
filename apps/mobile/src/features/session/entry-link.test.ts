import {
  captureEntryLink,
  dropEntryLink,
  entryPathFromUrl,
  pathOnly,
  resetEntryLinkForTests,
  takeEntryLink,
} from './entry-link';

describe('web links', () => {
  it('opens links to the web app and ignores other sites', () => {
    expect(entryPathFromUrl('https://karyavali-dev.web.app/project/p1/task/t1')).toBe(
      '/project/p1/task/t1',
    );
    expect(entryPathFromUrl('https://karyavali-dev.web.app/')).toBeNull();
    expect(entryPathFromUrl('https://example.com/project/p1')).toBeNull();
  });
});

describe('entryPathFromUrl', () => {
  it('reads app paths from karyavali:// links', () => {
    expect(entryPathFromUrl('karyavali:///profile/appearance')).toBe('/profile/appearance');
    expect(entryPathFromUrl('karyavali://profile/appearance/')).toBe('/profile/appearance');
    expect(entryPathFromUrl('karyavali:///project/p1/task/t1?c=2#x')).toBe(
      '/project/p1/task/t1?c=2',
    );
  });

  it('ignores the home URL, auth screens, other schemes and nothing', () => {
    expect(entryPathFromUrl('karyavali:///')).toBeNull();
    expect(entryPathFromUrl('karyavali://')).toBeNull();
    expect(entryPathFromUrl('karyavali:///welcome')).toBeNull();
    expect(entryPathFromUrl('karyavali:///create-profile')).toBeNull();
    expect(entryPathFromUrl('exp+karyavali://expo-development-client/?url=x')).toBeNull();
    expect(entryPathFromUrl('https://example.com/profile')).toBeNull();
    expect(entryPathFromUrl(null)).toBeNull();
  });

  it('pathOnly drops the query', () => {
    expect(pathOnly('/project/p1?c=2')).toBe('/project/p1');
    expect(pathOnly('/projects')).toBe('/projects');
  });
});

describe('launch link', () => {
  beforeEach(() => resetEntryLinkForTests());

  it('is taken once', async () => {
    captureEntryLink(async () => 'karyavali:///profile/about');
    await expect(takeEntryLink()).resolves.toBe('/profile/about');
    await expect(takeEntryLink()).resolves.toBeNull();
  });

  it('is captured only at the first call', async () => {
    captureEntryLink(async () => 'karyavali:///profile/about');
    captureEntryLink(async () => 'karyavali:///profile/edit');
    await expect(takeEntryLink()).resolves.toBe('/profile/about');
  });

  it('is dropped by a signed-out launch, even if the URL resolves later', async () => {
    let resolve: (url: string) => void = () => undefined;
    captureEntryLink(() => new Promise<string>((r) => (resolve = r)));
    const taken = takeEntryLink();
    dropEntryLink();
    resolve('karyavali:///profile/about');
    await expect(taken).resolves.toBeNull();
  });

  it('is null without a launch URL or when reading it fails', async () => {
    captureEntryLink(async () => null);
    await expect(takeEntryLink()).resolves.toBeNull();
    resetEntryLinkForTests();
    captureEntryLink(() => Promise.reject(new Error('x')));
    await expect(takeEntryLink()).resolves.toBeNull();
  });
});
