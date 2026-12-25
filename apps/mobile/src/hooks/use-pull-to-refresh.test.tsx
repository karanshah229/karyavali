import { act, renderHook } from '@testing-library/react-native';

import { toast } from '@/components/ui/toast';
import { refreshFromServer } from '@/data/refresh';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { isOnlineNow } from './use-network';
import { MIN_SPIN_MS, usePullToRefresh } from './use-pull-to-refresh';

jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('@/data/refresh', () => ({ refreshFromServer: jest.fn() }));
jest.mock('./use-network', () => ({ isOnlineNow: jest.fn() }));

const refresh = jest.mocked(refreshFromServer);
const online = jest.mocked(isOnlineNow);

async function pull() {
  const { result } = await renderHook(() => usePullToRefresh());
  await act(async () => {
    result.current?.props.onRefresh();
  });
  const during = result.current?.props.refreshing;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(MIN_SPIN_MS);
  });
  return { during, after: result.current?.props.refreshing };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
});
afterEach(() => jest.useRealTimers());

describe('usePullToRefresh', () => {
  it('spins, checks with the server and stops', async () => {
    online.mockResolvedValue(true);
    refresh.mockResolvedValue();
    expect(await pull()).toEqual({ during: true, after: false });
    expect(refresh).toHaveBeenCalledWith('me');
    expect(toast).not.toHaveBeenCalled();
  });

  it('says so when offline, without waiting for the server', async () => {
    online.mockResolvedValue(false);
    expect(await pull()).toEqual({ during: true, after: false });
    expect(refresh).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(S.common.refreshFailed);
  });
});
