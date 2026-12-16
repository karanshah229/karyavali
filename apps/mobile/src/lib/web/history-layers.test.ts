import { createHistoryLayers } from './history-layers';

/** A browser history with synchronous popstate events. */
function fakeWindow() {
  const entries: { state: unknown }[] = [{ state: null }];
  let at = 0;
  const listeners: ((e: unknown) => void)[] = [];
  const routerSaw: unknown[] = [];
  const win = {
    history: {
      get state() {
        return entries[at]?.state ?? null;
      },
      pushState(state: unknown) {
        entries.splice(at + 1);
        entries.push({ state });
        at += 1;
      },
      replaceState(state: unknown) {
        entries[at] = { state };
      },
      go(delta = 0) {
        const next = Math.max(0, Math.min(entries.length - 1, at + delta));
        if (next === at) return;
        at = next;
        let stopped = false;
        const event = {
          state: entries[at]?.state ?? null,
          stopImmediatePropagation: () => (stopped = true),
        };
        for (const fn of listeners) fn(event);
        if (!stopped) routerSaw.push((event.state as { page?: string } | null)?.page ?? 'first');
      },
    },
    addEventListener: (_type: string, fn: (e: unknown) => void) => listeners.push(fn),
  };
  // The real Back button, not a call through history.go.
  const userBack = win.history.go.bind(win.history, -1);
  const page = () => (win.history.state as { page?: string } | null)?.page ?? 'first';
  return { win: win as unknown as Window, userBack, routerSaw, page };
}

describe('browser Back layers', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('closes the open layer and stays on the page', () => {
    const { win, userBack, routerSaw, page } = fakeWindow();
    const layers = createHistoryLayers(win);
    win.history.pushState({ page: 'project' }, '');
    let release = () => {};
    const onBack = jest.fn(() => release());
    release = layers.open(onBack);
    userBack();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(page()).toBe('project');
    expect(routerSaw).toEqual([]);
    jest.runAllTimers();
    userBack();
    expect(routerSaw).toEqual(['first']);
  });

  it('skips a layer that was closed another way', () => {
    const { win, userBack, routerSaw } = fakeWindow();
    const layers = createHistoryLayers(win);
    win.history.pushState({ page: 'project' }, '');
    layers.open(jest.fn())();
    userBack();
    expect(routerSaw).toEqual(['first']);
  });

  it('asks again while an unsaved form stays open', () => {
    const { win, userBack, routerSaw } = fakeWindow();
    const layers = createHistoryLayers(win);
    win.history.pushState({ page: 'form' }, '');
    const onBack = jest.fn();
    layers.open(onBack);
    userBack();
    jest.runAllTimers();
    userBack();
    jest.runAllTimers();
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(routerSaw).toEqual([]);
  });

  it('closes nested layers from the top', () => {
    const { win, userBack } = fakeWindow();
    const layers = createHistoryLayers(win);
    const calls: string[] = [];
    const releases: Record<string, () => void> = {};
    for (const name of ['sheet', 'alert'])
      releases[name] = layers.open(() => {
        calls.push(name);
        releases[name]?.();
      });
    userBack();
    userBack();
    expect(calls).toEqual(['alert', 'sheet']);
  });

  it("lets the app's own Back leave the page in one step", () => {
    const { win, routerSaw } = fakeWindow();
    const layers = createHistoryLayers(win);
    win.history.pushState({ page: 'form' }, '');
    layers.open(jest.fn())();
    win.history.go(-1);
    expect(routerSaw).toEqual(['first']);
  });
});
