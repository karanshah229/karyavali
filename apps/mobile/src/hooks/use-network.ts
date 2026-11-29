import NetInfo, { useNetInfo } from '@react-native-community/netinfo';

/**
 * True when the phone has a connection. Unknown (null, at start-up) counts as online so
 * nothing flashes an offline message before NetInfo has answered.
 */
export function useIsOnline(): boolean {
  const { isConnected, isInternetReachable } = useNetInfo();
  return isConnected !== false && isInternetReachable !== false;
}

/** One-off check, for actions (sign out). */
export async function isOnlineNow(): Promise<boolean> {
  const state = await NetInfo.fetch();
  return state.isConnected !== false && state.isInternetReachable !== false;
}
