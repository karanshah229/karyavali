/* Small pure helpers across features. */
import { initialsOf } from '@/components/person-avatar';
import { buildPeopleItems } from '@/features/contacts/components/people-list';
import type { PersonRow } from '@/features/contacts/domain/people';
import { cleanName } from '@/features/profile/data/save-profile';
import { signOutBlocker } from '@/features/profile/domain/sign-out';
import { toProjectItems } from '@/features/projects/data/use-projects';
import { projectInitials } from '@/features/projects/screens/projects-screen';
import { fmt } from '@/i18n';
import { relativeTime } from '@/lib/time';
import { trackWrite, usePendingWrites } from '@/stores/pending-writes';

jest.mock('expo-router', () => ({}));
jest.mock('@/lib/firebase', () => ({}));
jest.mock('@/lib/firebase/callables', () => ({ updateProfile: jest.fn(), MATCH_BATCH_MAX: 500 }));
jest.mock('@react-native-firebase/firestore', () => ({}));
jest.mock('@react-native-firebase/storage', () => ({}));
jest.mock('@react-native-firebase/auth', () => ({}));
jest.mock('expo-contacts/legacy', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-image-picker', () => ({}));

const row = (name: string, on: boolean): PersonRow => ({
  phoneE164: `+91${name.length}${name}`,
  localName: name,
  numberLabel: null,
  source: 'device',
  sourceId: name,
  displayName: name,
  match: null,
  onKaryavali: on,
  avatarUrl: null,
});

describe('people list items', () => {
  it('shows skeletons under "On Karyavali" while checking with no matches yet', () => {
    const items = buildPeopleItems([row('Zed', false)], true);
    expect(items.map((i) => i.type)).toEqual([
      'section',
      'checking',
      'skeleton',
      'skeleton',
      'skeleton',
      'section',
      'person',
    ]);
  });

  it('lists both sections with counts', () => {
    const items = buildPeopleItems([row('Amit', true), row('Bea', false), row('Cy', true)], false);
    const sections = items.filter((i) => i.type === 'section');
    expect(sections.map((s) => (s.type === 'section' ? [s.title, s.count] : null))).toEqual([
      ['On Karyavali', 2],
      ['Not on Karyavali yet', 1],
    ]);
  });
});

describe('sign-out blockers (P1)', () => {
  it('blocks with pending changes, then offline', () => {
    expect(signOutBlocker(true, 3)).toBe(
      "You have 3 changes that haven't synced yet. Connect to the internet, then sign out.",
    );
    expect(signOutBlocker(false, 1)).toBe(
      "You have 1 change that hasn't synced yet. Connect to the internet, then sign out.",
    );
    expect(signOutBlocker(false, 0)).toBe('Connect to the internet to sign out.');
    expect(signOutBlocker(true, 0)).toBeNull();
  });
});

describe('pending writes', () => {
  it('counts until the server acknowledges', async () => {
    let resolve: () => void = () => {};
    const write = trackWrite(new Promise<void>((r) => (resolve = r)));
    expect(usePendingWrites.getState().count).toBe(1);
    resolve();
    await write;
    expect(usePendingWrites.getState().count).toBe(0);
    await expect(trackWrite(Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(usePendingWrites.getState().count).toBe(0);
  });
});

describe('projects', () => {
  it('puts Personal first, hides archived, newest next', () => {
    const ts = (ms: number) => ({ toMillis: () => ms });
    const items = toProjectItems([
      { id: 'a', data: { name: 'Old', key: 'OLD', archived: false, updatedAt: ts(1) } },
      { id: 'b', data: { name: 'New', key: 'NEW', archived: false, updatedAt: ts(5) } },
      { id: 'personal_p1', data: { name: 'Personal', key: 'ME', archived: false } },
      { id: 'c', data: { name: 'Gone', key: 'GONE', archived: true } },
    ]);
    expect(items.map((i) => i.name)).toEqual(['Personal', 'New', 'Old']);
    expect(items[0]?.personal).toBe(true);
  });

  it('makes tile initials', () => {
    expect(projectInitials('Personal')).toBe('PE');
    expect(projectInitials('Home setup')).toBe('HS');
    expect(projectInitials('')).toBe('?');
  });
});

describe('formatting', () => {
  it('relative time', () => {
    const now = new Date(2026, 10, 29, 12).getTime();
    expect(relativeTime(now - 10_000, now)).toBe('just now');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(relativeTime(now - 26 * 3_600_000, now)).toBe('yesterday');
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe('3 days ago');
    expect(relativeTime(now - 30 * 86_400_000, now)).toMatch(/\d/);
  });

  it('initials, names and placeholders', () => {
    expect(initialsOf('asha rao kumar')).toBe('AR');
    expect(initialsOf('  ')).toBeNull();
    expect(cleanName('  Asha   Rao ')).toBe('Asha Rao');
    expect(fmt('Hi {name} {missing}', { name: 'A' })).toBe('Hi A {missing}');
  });
});
