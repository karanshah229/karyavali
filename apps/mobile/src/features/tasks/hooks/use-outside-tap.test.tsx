import { renderHook } from '@testing-library/react-native';

import { reportTap, useFocusRegion, useOutsideTapReporter } from './use-outside-tap';

import type * as React from 'react';
import type { GestureResponderEvent, View } from 'react-native';

type Node = React.ComponentRef<typeof View>;

/** A region whose box is x 10–110, y 20–70 on the page. */
const regionRef = () =>
  ({
    current: {
      measure: (cb: (...n: number[]) => void) => cb(0, 0, 100, 50, 10, 20),
    },
  }) as unknown as React.RefObject<Node | null>;

const touch = (pageX: number, pageY: number) =>
  ({ nativeEvent: { pageX, pageY } }) as unknown as GestureResponderEvent;

describe('outside tap (F-4d ix b, xii)', () => {
  it('calls onOutside only for taps outside the active region', async () => {
    const onOutside = jest.fn();
    const ref = regionRef();
    const hook = await renderHook(({ on }: { on: boolean }) => useFocusRegion(on, ref, onOutside), {
      initialProps: { on: true },
    });
    reportTap(50, 40);
    expect(onOutside).not.toHaveBeenCalled();
    reportTap(200, 40);
    expect(onOutside).toHaveBeenCalledTimes(1);
    await hook.rerender({ on: false });
    reportTap(200, 40);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('reports taps, not drags', async () => {
    const onOutside = jest.fn();
    await renderHook(() => useFocusRegion(true, regionRef(), onOutside));
    const { result } = await renderHook(() => useOutsideTapReporter());
    result.current.onTouchStart(touch(300, 300));
    result.current.onTouchEnd(touch(300, 360));
    expect(onOutside).not.toHaveBeenCalled();
    result.current.onTouchStart(touch(300, 300));
    result.current.onTouchEnd(touch(302, 301));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});
