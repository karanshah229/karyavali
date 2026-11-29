import { ensurePid, PidMissingError, type ClaimsReader } from './ensure-pid';

function clock() {
  let t = 0;
  return {
    now: () => t,
    sleep: (ms: number) => {
      t += ms;
      return Promise.resolve();
    },
  };
}

describe('ensurePid', () => {
  it('returns the claim from the cached token without refreshing', async () => {
    const read = jest.fn<ReturnType<ClaimsReader>, [boolean]>(async () => ({
      claims: { pid: 'p1' },
    }));
    await expect(ensurePid(read)).resolves.toBe('p1');
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(false);
  });

  it('refreshes with backoff until the claim appears', async () => {
    const c = clock();
    let calls = 0;
    const read: ClaimsReader = async () => {
      calls += 1;
      return { claims: calls >= 3 ? { pid: 'p2' } : {} };
    };
    await expect(ensurePid(read, { ...c, backoffMs: [100, 200] })).resolves.toBe('p2');
    expect(calls).toBe(3);
    expect(c.now()).toBe(300);
  });

  it('gives up after the time budget', async () => {
    const c = clock();
    const read = jest.fn<ReturnType<ClaimsReader>, [boolean]>(async () => ({ claims: {} }));
    await expect(
      ensurePid(read, { ...c, timeoutMs: 1000, backoffMs: [300] }),
    ).rejects.toBeInstanceOf(PidMissingError);
    expect(c.now()).toBe(1000);
    expect(read.mock.calls.slice(1).every(([force]) => force)).toBe(true);
  });

  it('keeps trying through refresh failures', async () => {
    const c = clock();
    let calls = 0;
    const read: ClaimsReader = async (force) => {
      calls += 1;
      if (!force) return { claims: {} };
      if (calls === 2) throw new Error('flaky');
      return { claims: { pid: 'p3' } };
    };
    await expect(ensurePid(read, { ...c, backoffMs: [100] })).resolves.toBe('p3');
  });

  it('uses the remembered pid when the token cannot be read', async () => {
    const read: ClaimsReader = async () => {
      throw new Error('offline');
    };
    await expect(ensurePid(read, { fallbackPid: 'known' })).resolves.toBe('known');
    await expect(ensurePid(read)).rejects.toThrow('offline');
  });

  it('ignores an empty pid', async () => {
    const c = clock();
    const read: ClaimsReader = async () => ({ claims: { pid: '' } });
    await expect(ensurePid(read, { ...c, timeoutMs: 200 })).rejects.toBeInstanceOf(PidMissingError);
  });
});
