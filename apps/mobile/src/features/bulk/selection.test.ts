import { createSelection } from './selection';

const keys = ['p/a', 'p/b', 'p/c', 'p/d', 'p/e'];
const ticked = (s: ReturnType<typeof createSelection>) => [...s.store.getState().ids];

function setup() {
  const s = createSelection();
  s.setShown(keys);
  return s;
}

describe('selection (KD-48)', () => {
  it('starts with the held task ticked; holding another while selecting just ticks it', () => {
    const s = setup();
    s.start('p/b');
    expect(s.store.getState().active).toBe(true);
    s.start('p/d');
    s.start('p/d');
    expect(ticked(s)).toEqual(['p/b', 'p/d']);
  });

  it('starts empty from the Select button and stays on when the last task is unticked', () => {
    const s = setup();
    s.start();
    expect(s.store.getState()).toMatchObject({ active: true, shownCount: 5 });
    s.toggle('p/a');
    s.toggle('p/a');
    expect(ticked(s)).toEqual([]);
    expect(s.store.getState().active).toBe(true);
    s.stop();
    expect(s.store.getState().active).toBe(false);
  });

  it('Shift ticks the rows between the last ticked one and this, in both directions', () => {
    const s = setup();
    s.start();
    s.toggle('p/b');
    s.toggle('p/d', true);
    expect(ticked(s)).toEqual(['p/b', 'p/c', 'p/d']);
    s.toggle('p/a', true);
    expect(ticked(s).sort()).toEqual(['p/a', 'p/b', 'p/c', 'p/d']);
  });

  it('Shift without an earlier tick, or from a folded row, ticks only this one', () => {
    const s = createSelection();
    s.setShown(keys, ['p/a', 'p/d', 'p/e']);
    s.start();
    s.toggle('p/e', true);
    expect(ticked(s)).toEqual(['p/e']);
    s.stop();
    s.start('p/b');
    s.toggle('p/e', true);
    expect(ticked(s)).toEqual(['p/b', 'p/e']);
  });

  it('selects everything the filter shows, and a task that leaves the filter leaves the selection', () => {
    const s = setup();
    s.selectAll();
    expect(ticked(s)).toEqual(keys);
    s.setShown(['p/a', 'p/c']);
    expect(ticked(s)).toEqual(['p/a', 'p/c']);
    expect(s.store.getState().shownCount).toBe(2);
  });

  it('"Try again" selects exactly the given tasks that are still shown', () => {
    const s = setup();
    s.start('p/a');
    s.select(['p/c', 'p/gone']);
    expect(ticked(s)).toEqual(['p/c']);
    expect(s.store.getState().active).toBe(true);
  });

  it('does not notify rows when nothing they read changed', () => {
    const s = setup();
    const seen = jest.fn();
    s.store.subscribe(seen);
    s.setShown([...keys]);
    expect(seen).not.toHaveBeenCalled();
  });

  describe('while only this device has answered (KD-58)', () => {
    const stored = (...has: string[]) => new Set(has);

    it('a tick comes back with its task, also when the server answers with it', () => {
      const s = setup();
      s.select(['p/a', 'p/b']);
      s.setShown(['p/b'], undefined, stored('p/b'));
      expect(ticked(s)).toEqual(['p/b']);
      s.setShown(keys);
      expect(ticked(s).sort()).toEqual(['p/a', 'p/b']);
    });

    it('forgets it when the server says it is gone, and when selecting stops', () => {
      const s = setup();
      s.select(['p/a', 'p/b']);
      s.setShown(['p/b'], undefined, stored('p/b'));
      s.setShown(['p/b']);
      s.setShown(keys);
      expect(ticked(s)).toEqual(['p/b']);

      s.setShown([], undefined, stored());
      s.stop();
      s.setShown(keys);
      expect(s.store.getState()).toMatchObject({ active: false });
      expect(ticked(s)).toEqual([]);
    });

    it('a task the filter hides stays unticked', () => {
      const s = setup();
      s.select(['p/a', 'p/b']);
      s.setShown(['p/b'], undefined, stored(...keys));
      s.setShown(keys, undefined, stored(...keys));
      expect(ticked(s)).toEqual(['p/b']);
    });
  });
});
