import { renderHook } from '@testing-library/react-native';

import { requestSearchFocus, useSearchFocusRequest } from './focus-request';

describe('search focus request (F-6)', () => {
  it('focuses the mounted search box on request', async () => {
    const focus = jest.fn();
    const ref = { current: { focus } };
    const { unmount } = await renderHook(() => useSearchFocusRequest(ref));
    requestSearchFocus();
    expect(focus).toHaveBeenCalledTimes(1);
    await unmount();
    requestSearchFocus();
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no search box is mounted', () => {
    expect(() => requestSearchFocus()).not.toThrow();
  });
});
