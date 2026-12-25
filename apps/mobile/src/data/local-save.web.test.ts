import { guardUntilSaved } from './local-save.web';

const reads: { resolve(): void; reject(): void }[] = [];
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  getDocFromCache: () =>
    new Promise<void>((resolve, reject) => {
      reads.push({ resolve, reject: () => reject(new Error('not in the cache')) });
    }),
}));
jest.mock('@/lib/firebase', () => ({ db: jest.fn() }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('guardUntilSaved (KD-70)', () => {
  const listeners = new Set<(event: { preventDefault(): void }) => void>();
  const original = { add: window.addEventListener, remove: window.removeEventListener };

  beforeAll(() => {
    window.addEventListener = ((_: string, fn: never) => listeners.add(fn)) as never;
    window.removeEventListener = ((_: string, fn: never) => listeners.delete(fn)) as never;
  });
  afterAll(() => {
    window.addEventListener = original.add;
    window.removeEventListener = original.remove;
  });

  it('asks before leaving until every write is stored', async () => {
    guardUntilSaved();
    guardUntilSaved();
    expect(listeners.size).toBe(1);
    const preventDefault = jest.fn();
    listeners.forEach((fn) => fn({ preventDefault }));
    expect(preventDefault).toHaveBeenCalled();

    reads[0]?.resolve();
    await flush();
    expect(listeners.size).toBe(1);
    // A read of a document that is not in the cache fails, and still means the write is stored.
    reads[1]?.reject();
    await flush();
    expect(listeners.size).toBe(0);
  });
});
