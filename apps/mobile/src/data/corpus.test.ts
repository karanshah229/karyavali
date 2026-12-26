import {
  corpusBoardTasks,
  corpusListenerCount,
  corpusTasks,
  registerCorpusConsumer,
  type CorpusScope,
} from './corpus';

const mockUnsubs: jest.Mock[] = [];
const mockNexts = new Map<string, (snap: unknown) => void>();

jest.mock('@react-native-firebase/firestore', () => ({
  onSnapshot: (query: { key: string }, _opts: unknown, next: (snap: unknown) => void) => {
    const u = jest.fn();
    mockUnsubs.push(u);
    mockNexts.set(query.key, next);
    return u;
  },
}));

const makeQuery = (projectId: string, scope: CorpusScope) => ({
  key: `${scope}:${projectId}`,
});

const snap = (ids: string[], fromCache = true) => ({
  metadata: { fromCache },
  docs: ids.map((id) => ({
    id,
    data: () => ({ title: id }),
    metadata: { hasPendingWrites: false, fromCache: true },
  })),
});

describe('shared search corpus listeners', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUnsubs.length = 0;
    mockNexts.clear();
  });
  afterEach(() => jest.useRealTimers());

  it('adding a project attaches only its two listeners and keeps the others (regression)', () => {
    const c = registerCorpusConsumer(makeQuery);
    c.update(['a', 'b', 'c']);
    expect(corpusListenerCount()).toBe(6);
    const before = mockUnsubs.length;
    c.update(['a', 'b', 'c', 'new']);
    expect(mockUnsubs.length - before).toBe(2);
    expect(mockUnsubs.slice(0, before).every((u) => u.mock.calls.length === 0)).toBe(true);
    c.release();
    expect(corpusListenerCount()).toBe(0);
  });

  it("no tasks in this phone's cache is not an answer yet (KD-66)", () => {
    const c = registerCorpusConsumer(makeQuery);
    c.update(['a']);
    mockNexts.get('board:a')?.(snap([]));
    expect(corpusBoardTasks('a')).toBeNull();
    mockNexts.get('board:a')?.(snap([], false));
    expect(corpusBoardTasks('a')).toEqual([]);
    c.release();
  });

  it('is shared between consumers and torn down with the last one', () => {
    const search = registerCorpusConsumer(makeQuery);
    const projects = registerCorpusConsumer(makeQuery);
    search.update(['a', 'b']);
    projects.update(['a', 'b']);
    expect(corpusListenerCount()).toBe(4);
    search.release();
    expect(corpusListenerCount()).toBe(4);
    projects.release();
    expect(corpusListenerCount()).toBe(0);
  });

  it('collects live and archived tasks per project', () => {
    const c = registerCorpusConsumer(makeQuery);
    c.update(['a']);
    mockNexts.get('board:a')?.(snap(['t1', 't2']));
    mockNexts.get('archived:a')?.(snap(['t3']));
    expect(corpusTasks(['a']).map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(corpusTasks(['a'])[0]?.projectId).toBe('a');
    c.release();
  });

  it('the Projects list asks for live tasks only: one listener per open project', () => {
    const projects = registerCorpusConsumer(makeQuery);
    projects.update(['a', 'b'], ['board']);
    expect(corpusListenerCount()).toBe(2);
    expect([...mockNexts.keys()]).toEqual(['board:a', 'board:b']);
    const search = registerCorpusConsumer(makeQuery);
    search.update(['a', 'b', 'archived-project']);
    expect(corpusListenerCount()).toBe(6);
    search.release();
    expect(corpusListenerCount()).toBe(2);
    projects.release();
    expect(corpusListenerCount()).toBe(0);
  });

  it('hands J3 the live tasks it already has, and nothing before the first snapshot', () => {
    const c = registerCorpusConsumer(makeQuery);
    c.update(['a'], ['board']);
    expect(corpusBoardTasks('a')).toBeNull();
    mockNexts.get('board:a')?.(snap(['t1']));
    expect(corpusBoardTasks('a')?.map((t) => t.id)).toEqual(['t1']);
    expect(corpusBoardTasks('other')).toBeNull();
    c.release();
    expect(corpusBoardTasks('a')).toBeNull();
  });
});
