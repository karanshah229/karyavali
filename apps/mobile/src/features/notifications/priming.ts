import { shouldPrime, type PrimingReason } from './domain/push-logic';
import { useNotifyLocal } from './stores/notify-local';

/**
 * Asks for the priming card (F6): right after the first assignment of someone else ("Get notified
 * when Amit replies?") or the first time the Inbox has an item. Once per reason, only while the
 * system has never asked. The system dialog follows only after "Turn on notifications".
 */
export function requestPriming(reason: PrimingReason, name: string | null = null): void {
  const s = useNotifyLocal.getState();
  if (s.priming || !shouldPrime(s.permission, s.primingShown, reason)) return;
  s.set({ priming: { reason, name }, primingShown: { ...s.primingShown, [reason]: true } });
}

/** Opens the priming card from "Turn on" (Inbox row, P7 card) whatever was shown before. */
export function openPriming(reason: PrimingReason): void {
  useNotifyLocal.getState().set({ priming: { reason, name: null } });
}
