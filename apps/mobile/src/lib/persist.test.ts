import { savesChangesOnly } from './persist';

type State = { matches: object; at: number };
const make = () => {
  const setItem = jest.fn(() => Promise.resolve());
  const removeItem = jest.fn(() => Promise.resolve());
  const storage = savesChangesOnly<State>({ getItem: () => null, setItem, removeItem });
  if (!storage) throw new Error('no storage');
  return { storage, setItem };
};

describe('savesChangesOnly (KD-97)', () => {
  const matches = {};

  it('saves the first time and after each change, not in between', async () => {
    const { storage, setItem } = make();
    await storage.setItem('k', { state: { matches, at: 1 }, version: 0 });
    await storage.setItem('k', { state: { matches, at: 1 }, version: 0 });
    expect(setItem).toHaveBeenCalledTimes(1);
    await storage.setItem('k', { state: { matches, at: 2 }, version: 0 });
    await storage.setItem('k', { state: { matches: {}, at: 2 }, version: 0 });
    expect(setItem).toHaveBeenCalledTimes(3);
  });

  it('saves again after the saved copy was removed or a save failed', async () => {
    const { storage, setItem } = make();
    const value = { state: { matches, at: 1 }, version: 0 };
    await storage.setItem('k', value);
    await storage.removeItem('k');
    await storage.setItem('k', value);
    expect(setItem).toHaveBeenCalledTimes(2);

    setItem.mockRejectedValueOnce(new Error('full'));
    const next = { state: { matches, at: 2 }, version: 0 };
    await expect(storage.setItem('k', next)).rejects.toThrow('full');
    await storage.setItem('k', next);
    expect(setItem).toHaveBeenCalledTimes(4);
  });
});
