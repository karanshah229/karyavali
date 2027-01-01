import { act, renderHook } from '@testing-library/react-native';

import type { ListState, TaskDoc } from '@/data/types';

import { SHARE_SUBTASKS_MS, useShareSubtasks } from './use-share-subtasks';
import { makeTask } from '../__fixtures__/tasks';

let mockAll: ListState<TaskDoc>;
let mockShared: ListState<TaskDoc>;
let mockOnline = true;
const mockAsked = jest.fn();
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/data', () => ({
  useSubtasks: (_: string, id: string | null) => {
    mockAsked('all', id);
    return mockAll;
  },
  useSubtasksSharedWithMe: (_: string, id: string, on: boolean) => {
    mockAsked('shared', on ? id : null);
    return mockShared;
  },
}));

const sub = (title: string, patch: Partial<TaskDoc> = {}) =>
  makeTask({ id: title, title, parentId: 't1', ...patch });
const parent = (subtaskCount?: number) => makeTask({ id: 't1', subtaskCount });
const none: ListState<TaskDoc> = { data: [], loading: true, error: null };
const wait = () => act(async () => jest.advanceTimersByTime(SHARE_SUBTASKS_MS));

beforeEach(() => {
  jest.useFakeTimers();
  mockAsked.mockClear();
  mockOnline = true;
  mockAll = none;
  mockShared = none;
});
afterEach(() => jest.useRealTimers());

it('gives the open ones in their order', async () => {
  mockAll = {
    data: [
      sub('B'),
      sub('Done', { statusCategory: 'done' }),
      sub('Old', { archived: true }),
      sub('A', { statusCategory: 'in_progress' }),
    ],
    loading: false,
    error: null,
    answered: true,
  };
  const { result } = await renderHook(() => useShareSubtasks(parent(4), false));
  expect(result.current).toEqual({ titles: ['B', 'A'], waiting: false, incomplete: false });
  expect(mockAsked).toHaveBeenCalledWith('all', 't1');
  expect(mockAsked).toHaveBeenCalledWith('shared', null);
});

it('outside the project it reads only what is shared with me', async () => {
  mockShared = { data: [sub('Mine')], loading: false, error: null, answered: true };
  const { result } = await renderHook(() => useShareSubtasks(parent(3), true));
  expect(result.current).toEqual({ titles: ['Mine'], waiting: false, incomplete: false });
  expect(mockAsked).toHaveBeenCalledWith('all', null);
});

it('waits while some are missing here, then says so, and still takes a late answer', async () => {
  mockAll = { data: [sub('A')], loading: false, error: null };
  const { result, rerender } = await renderHook(() => useShareSubtasks(parent(2), false));
  expect(result.current.waiting).toBe(true);
  await wait();
  expect(result.current).toEqual({ titles: ['A'], waiting: false, incomplete: true });
  mockAll = { data: [sub('A'), sub('B')], loading: false, error: null, answered: true };
  await rerender(undefined);
  expect(result.current).toEqual({ titles: ['A', 'B'], waiting: false, incomplete: false });
});

it('does not wait when all are stored here, or offline', async () => {
  mockAll = { data: [sub('A'), sub('B')], loading: false, error: null };
  const { result, rerender } = await renderHook(
    ({ n }: { n: number }) => useShareSubtasks(parent(n), false),
    { initialProps: { n: 2 } },
  );
  expect(result.current).toMatchObject({ waiting: false, incomplete: false });
  mockOnline = false;
  await rerender({ n: 3 });
  expect(result.current).toMatchObject({ waiting: false, incomplete: true });
});
