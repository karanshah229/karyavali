import { act, renderHook } from '@testing-library/react-native';

import { useGrowingCount } from './use-growing-count';

it('starts with a screenful and grows to all items (KD-92)', async () => {
  const seen: number[] = [];
  const { result, rerender } = await renderHook(
    ({ total }: { total: number }) => {
      const n = useGrowingCount(total);
      seen.push(n);
      return n;
    },
    { initialProps: { total: 100 } },
  );
  expect(seen[0]).toBe(15);
  expect(result.current).toBe(100);
  await act(async () => rerender({ total: 101 }));
  expect(result.current).toBe(101);
  await act(async () => rerender({ total: 3 }));
  expect(result.current).toBe(3);
});
