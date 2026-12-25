/**
 * Triggers that must not lose an event (KD-48): deployed with `retry: true`, so an event is
 * delivered again (after 10 seconds, later up to 10 minutes) when the function fails, runs out
 * of memory or gets no instance. The id stays the same, and other events may have come between,
 * so a handler has to give the same result when it runs twice or late.
 */
import { logger } from 'firebase-functions';

/** An event is not tried again after this long. */
export const EVENT_MAX_AGE_MS = 60 * 60_000;

/**
 * gRPC codes that say the request itself is wrong: invalid argument, permission denied, failed
 * precondition, out of range, not implemented. The same call fails again.
 */
const PERMANENT = new Set([3, 7, 9, 11, 12]);

/** May the same work succeed later? Unknown errors count as yes: EVENT_MAX_AGE_MS ends it. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof RangeError || err instanceof ReferenceError || err instanceof SyntaxError)
    return false;
  // A failed network request is a TypeError too, with the reason as its cause.
  if (err instanceof TypeError) return err.cause !== undefined;
  return !PERMANENT.has((err as { code?: unknown } | null | undefined)?.code as number);
}

interface TriggerEvent {
  id: string;
  time: string;
}

/** Wrap a handler: old events end, and only errors that may pass are thrown (and so retried). */
export function retried<E extends TriggerEvent>(
  name: string,
  handler: (event: E) => Promise<void>,
): (event: E) => Promise<void> {
  return async (event) => {
    const ageMs = Date.now() - Date.parse(event.time);
    if (ageMs > EVENT_MAX_AGE_MS) {
      logger.error('event given up', { name, eventId: event.id, ageMs });
      return;
    }
    try {
      await handler(event);
    } catch (err) {
      if (isRetryable(err)) throw err;
      logger.error('event failed for good', { name, eventId: event.id, error: String(err) });
    }
  };
}

/**
 * Steps of one event that don't need each other: one that fails doesn't stop the rest, and
 * `finish` throws afterwards, so the event comes again if that may help.
 */
export class Steps {
  private readonly errors: unknown[] = [];
  constructor(private readonly info: Record<string, unknown>) {}

  async run(step: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (err) {
      logger.error('step failed', { ...this.info, step, error: String(err) });
      this.errors.push(err);
    }
  }

  finish(): void {
    if (this.errors.length) throw this.errors.find(isRetryable) ?? this.errors[0];
  }
}

/**
 * Repeat `work` until it changes nothing. For totals that are counted first and written after:
 * of two runs at once the older count may be written last, and counting again puts it right.
 */
export async function untilSettled(work: () => Promise<boolean>): Promise<boolean> {
  let changed = false;
  for (let i = 0; i < 10; i++) {
    if (!(await work())) return changed;
    changed = true;
  }
  return changed;
}
