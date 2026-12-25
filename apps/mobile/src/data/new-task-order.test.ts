import { orderAtEnd } from './board';
import { appendOrder } from './new-task-order';

describe('appendOrder (KD-84)', () => {
  it('keeps the order of tasks added before the list shows them', () => {
    const keys = ['a', 'b', 'c'].map(() => appendOrder('p1/todo', orderAtEnd([])));
    expect(new Set(keys).size).toBe(3);
    expect([...keys].sort()).toEqual(keys);
  });

  it('uses the place after the last task the screen can see', () => {
    const seen = [{ order: 'a0' }, { order: 'a5' }];
    const order = orderAtEnd(seen);
    expect(appendOrder('p2/todo', order)).toBe(order);
    // The list has not caught up with the task just added.
    expect(appendOrder('p2/todo', order) > order).toBe(true);
  });

  it('keeps statuses, parents and projects apart', () => {
    const first = orderAtEnd([]);
    expect(appendOrder('p3/todo', first)).toBe(first);
    expect(appendOrder('p3/doing', first)).toBe(first);
    expect(appendOrder('p4/todo', first)).toBe(first);
  });
});
