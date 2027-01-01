import { act, renderHook } from '@testing-library/react-native';

import { useAuthStore } from '@/stores/auth';

import { useTimeAgo, useTimeStyleStore } from './index';

const NOW = new Date(2026, 11, 31, 17, 20).getTime();
const THEN = NOW - 9 * 3_600_000;

beforeEach(async () => {
  await act(async () => {
    useTimeStyleStore.getState().reset();
    useAuthStore.setState({ pid: 'me' });
  });
});

it('shows the time passed until Date and time is chosen, and changes at once (KD-98)', async () => {
  const { result } = await renderHook(() => useTimeAgo());
  expect(result.current(THEN, NOW)).toBe('9 h ago');
  expect(result.current(THEN, NOW, () => '9h')).toBe('9h');
  await act(async () => useTimeStyleStore.getState().follow('me', 'date'));
  expect(result.current(THEN, NOW)).toMatch(/^31 Dec 0?8:20/);
  expect(result.current(THEN, NOW, () => '9h')).toMatch(/^31 Dec 0?8:20/);
  await act(async () => useTimeStyleStore.getState().follow('me', 'ago'));
  expect(result.current(THEN, NOW)).toBe('9 h ago');
});

it("never uses someone else's choice", async () => {
  useTimeStyleStore.getState().follow('amit', 'date');
  const { result } = await renderHook(() => useTimeAgo());
  expect(result.current(THEN, NOW)).toBe('9 h ago');
});
