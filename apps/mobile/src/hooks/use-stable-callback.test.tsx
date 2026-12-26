import { act, renderHook } from '@testing-library/react-native';

import { useStableCallback } from './use-stable-callback';

it('keeps its identity and runs the newest function (KD-92)', async () => {
  const { result, rerender } = await renderHook(
    ({ n }: { n: number }) => useStableCallback((add: number) => n + add),
    { initialProps: { n: 1 } },
  );
  const first = result.current;
  await act(async () => rerender({ n: 10 }));
  expect(result.current).toBe(first);
  expect(first(5)).toBe(15);
});
