import { flushPendingShares, logShare, logShares, usePendingShares } from './share';

jest.mock('@react-native-firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('@/lib/firebase', () => ({ functions: jest.fn() }));

const record = { projectId: 'p1', taskId: 't1', personIds: ['amit'] };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('share records', () => {
  beforeEach(() => usePendingShares.getState().reset());

  it('sends at once and queues on failure', async () => {
    const ok = jest.fn(() => Promise.resolve());
    logShare(record, ok);
    await flush();
    expect(ok).toHaveBeenCalledWith(record);
    expect(usePendingShares.getState().pending).toHaveLength(0);

    logShare(record, () => Promise.reject(new Error('offline')));
    await flush();
    expect(usePendingShares.getState().pending).toEqual([record]);
  });

  it('skips empty shares', () => {
    const send = jest.fn(() => Promise.resolve());
    logShare({ ...record, personIds: [] }, send);
    expect(send).not.toHaveBeenCalled();
  });

  it('flushes queued records, keeping network failures and dropping refusals', async () => {
    const a = { ...record, taskId: 'a' };
    const b = { ...record, taskId: 'b' };
    const c = { ...record, taskId: 'c' };
    for (const r of [a, b, c]) usePendingShares.getState().add(r);
    const send = jest.fn((r: typeof record) =>
      r.taskId === 'a'
        ? Promise.resolve()
        : Promise.reject(
            Object.assign(new Error('x'), {
              code: r.taskId === 'b' ? 'functions/unavailable' : 'functions/permission-denied',
            }),
          ),
    );
    await flushPendingShares(send);
    expect(usePendingShares.getState().pending.map((r) => r.taskId)).toEqual(['b']);
  });

  it('keeps every record of a share of many tasks, and those that waited before it', async () => {
    usePendingShares.getState().add(record);
    const many = Array.from({ length: 120 }, (_, i) => ({ ...record, taskId: `m${i}` }));
    logShares(many, () => Promise.reject(new Error('offline')));
    expect(usePendingShares.getState().pending).toEqual([record, ...many]);
    await flush();
    expect(usePendingShares.getState().pending).toEqual([record, ...many]);

    const send = jest.fn(() => Promise.resolve());
    await flushPendingShares(send);
    expect(send).toHaveBeenCalledTimes(121);
    expect(usePendingShares.getState().pending).toHaveLength(0);
  });

  it('sends no record twice when two flushes meet, and what came meanwhile too', async () => {
    const sent: string[] = [];
    const send = (r: typeof record) => {
      sent.push(r.taskId);
      return flush().then(() => undefined);
    };
    logShares([record, { ...record, taskId: 't2' }], send);
    void flushPendingShares(send);
    logShares([{ ...record, taskId: 't3' }], send);
    await flushPendingShares(send);
    expect(sent.sort()).toEqual(['t1', 't2', 't3']);
    expect(usePendingShares.getState().pending).toHaveLength(0);
  });
});
