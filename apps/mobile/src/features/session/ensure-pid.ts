/**
 * Waits for the `pid` custom claim. The blocking beforeUserCreated function sets it at sign-up,
 * but the first ID token can be minted before the claim is visible, so the token is refreshed
 * with backoff until the claim shows up or the time budget runs out.
 */
export type ClaimsReader = (forceRefresh: boolean) => Promise<{ claims: Record<string, unknown> }>;

export type EnsurePidOptions = {
  /** Total time budget. */
  timeoutMs?: number;
  /** Delays between forced refreshes; the last one repeats. */
  backoffMs?: number[];
  /** pid remembered for this uid, used only when the token cannot be read (offline). */
  fallbackPid?: string | null;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export class PidMissingError extends Error {
  constructor() {
    super('pid claim missing');
    this.name = 'PidMissingError';
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function pidFrom(claims: Record<string, unknown>): string | null {
  const pid = claims.pid;
  return typeof pid === 'string' && pid.length > 0 ? pid : null;
}

export async function ensurePid(
  read: ClaimsReader,
  options: EnsurePidOptions = {},
): Promise<string> {
  const {
    timeoutMs = 10_000,
    backoffMs = [400, 800, 1600, 2400, 3200],
    fallbackPid = null,
    sleep = defaultSleep,
    now = Date.now,
  } = options;
  const start = now();

  try {
    const first = pidFrom((await read(false)).claims);
    if (first) return first;
  } catch (error) {
    // Offline with an expired token: trust the pid we saw for this uid before.
    if (fallbackPid) return fallbackPid;
    throw error;
  }

  for (let attempt = 0; ; attempt += 1) {
    const delay = backoffMs[Math.min(attempt, backoffMs.length - 1)] ?? 1000;
    const remaining = timeoutMs - (now() - start);
    if (remaining <= 0) break;
    await sleep(Math.min(delay, remaining));
    try {
      const pid = pidFrom((await read(true)).claims);
      if (pid) return pid;
    } catch {
      // Transient refresh failure: keep trying until the budget runs out.
    }
    if (now() - start >= timeoutMs) break;
  }
  throw new PidMissingError();
}
