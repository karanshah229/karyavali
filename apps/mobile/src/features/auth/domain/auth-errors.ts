import { fmt, S } from '@/i18n';

/** What went wrong in phone sign-in, in product terms (ux-spec O2 and O4 states). */
export type AuthProblem =
  | { kind: 'wrongCode' }
  | { kind: 'expired' }
  | { kind: 'tooMany'; minutes: number | null }
  | { kind: 'offline' }
  | { kind: 'invalidNumber' }
  | { kind: 'smsFailed' }
  | { kind: 'unknown' };

function field(error: unknown, key: 'code' | 'message'): string {
  if (error && typeof error === 'object' && key in error) {
    const value = (error as Record<string, unknown>)[key];
    if (typeof value === 'string') return value;
  }
  return '';
}

/**
 * Minutes to wait, only when the auth service says so (ux-spec: never hard-coded). Firebase rarely
 * includes one; then the copy says "Try again later".
 */
export function retryMinutes(message: string): number | null {
  const minutes = /(\d+)\s*(?:minutes?|mins?)\b/i.exec(message);
  if (minutes?.[1]) return Math.max(1, parseInt(minutes[1], 10));
  const seconds = /(\d+)\s*(?:seconds?|secs?)\b/i.exec(message);
  if (seconds?.[1]) return Math.max(1, Math.ceil(parseInt(seconds[1], 10) / 60));
  return null;
}

/** Maps a Firebase Auth error to a product problem. */
export function classifyAuthError(error: unknown): AuthProblem {
  switch (field(error, 'code').replace(/^auth\//, '')) {
    case 'invalid-verification-code':
    case 'missing-verification-code':
      return { kind: 'wrongCode' };
    case 'session-expired':
    case 'code-expired':
    case 'invalid-verification-id':
      return { kind: 'expired' };
    case 'too-many-requests':
      return { kind: 'tooMany', minutes: retryMinutes(field(error, 'message')) };
    case 'network-request-failed':
      return { kind: 'offline' };
    case 'invalid-phone-number':
    case 'missing-phone-number':
      return { kind: 'invalidNumber' };
    case 'quota-exceeded':
    case 'app-not-authorized':
    case 'captcha-check-failed':
    case 'missing-client-identifier':
      return { kind: 'smsFailed' };
    default:
      return { kind: 'unknown' };
  }
}

/** Error line on O2 Phone number. */
export function phoneErrorMessage(problem: AuthProblem): string {
  switch (problem.kind) {
    case 'offline':
      return S.phone.offline;
    case 'tooMany':
      return problem.minutes
        ? fmt(S.phone.rateLimited, { n: problem.minutes })
        : S.phone.rateLimitedLater;
    case 'invalidNumber':
      return S.phone.invalid;
    default:
      return S.phone.smsFailed;
  }
}

/** Status line on O4 Enter code. */
export function codeErrorMessage(problem: AuthProblem): string {
  switch (problem.kind) {
    case 'wrongCode':
      return S.code.wrong;
    case 'expired':
      return S.code.expired;
    case 'tooMany':
      return problem.minutes ? fmt(S.code.tooMany, { n: problem.minutes }) : S.code.tooManyLater;
    case 'offline':
      return S.code.offline;
    default:
      return S.code.failed;
  }
}
