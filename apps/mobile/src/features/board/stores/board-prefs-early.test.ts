import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_FILTERS } from '@/data/board';
import { whenHydrated } from '@/lib/persist';

const KEY = 'karyavali.board-prefs';

/** What the phone has from an earlier start. */
const SAVED = {
  p1: {
    view: 'table',
    filters: { ...DEFAULT_FILTERS, sort: 'due' },
    collapsed: ['done'],
    touched: ['done'],
  },
  p2: { view: 'calendar', filters: DEFAULT_FILTERS, collapsed: [], touched: [] },
};

/** The store as the app starts: made, and still reading what the phone has. */
function startStore() {
  let store!: typeof import('./board-prefs').useBoardPrefs;
  jest.isolateModules(() => {
    // The same storage as this test's, not a fresh one per module registry.
    jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh store per test
    store = require('./board-prefs').useBoardPrefs;
  });
  expect(store.persist.hasHydrated()).toBe(false);
  return store;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function onPhone() {
  await settle();
  return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}').state?.byProject;
}

describe('choices made before the saved ones are read', () => {
  beforeEach(async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ state: { byProject: SAVED }, version: 2 }));
  });

  it('keeps the view, and everything else that was saved', async () => {
    const store = startStore();
    store.getState().setView('p1', 'board');
    store.getState().setView('new', 'swimlanes');
    await whenHydrated(store);

    const expected = {
      p1: { ...SAVED.p1, view: 'board' },
      p2: SAVED.p2,
      new: { view: 'swimlanes', filters: DEFAULT_FILTERS, collapsed: [], touched: [] },
    };
    expect(store.getState().byProject).toEqual(expected);
    // Also after the next start: the early write had put only the new choices there.
    expect(await onPhone()).toEqual(expected);
  });

  it('adds a section folded early to the ones folded before', async () => {
    const store = startStore();
    store.getState().toggleSection('p1', 'todo', true);
    await whenHydrated(store);
    expect(store.getState().byProject.p1).toEqual({
      ...SAVED.p1,
      collapsed: ['done', 'todo'],
      touched: ['done', 'todo'],
    });
  });

  it('keeps an early choice when nothing was saved', async () => {
    await AsyncStorage.removeItem(KEY);
    const store = startStore();
    store.getState().setView('p1', 'board');
    await whenHydrated(store);
    expect(store.getState().byProject.p1?.view).toBe('board');
    expect((await onPhone()).p1.view).toBe('board');
  });

  it('loads the saved ones as they are when nothing was chosen, and later choices win', async () => {
    const store = startStore();
    await whenHydrated(store);
    expect(store.getState().byProject).toEqual(SAVED);
    store.getState().setView('p1', 'board');
    expect((await onPhone()).p1.view).toBe('board');
  });
});
