import {
  classifyAuthError,
  codeErrorMessage,
  phoneErrorMessage,
  retryMinutes,
} from './auth-errors';

const err = (code: string, message = '') => Object.assign(new Error(message), { code });

describe('classifyAuthError', () => {
  it.each([
    ['auth/invalid-verification-code', 'wrongCode'],
    ['auth/session-expired', 'expired'],
    ['auth/code-expired', 'expired'],
    ['auth/network-request-failed', 'offline'],
    ['auth/invalid-phone-number', 'invalidNumber'],
    ['auth/quota-exceeded', 'smsFailed'],
    ['auth/something-else', 'unknown'],
  ])('%s → %s', (code, kind) => {
    expect(classifyAuthError(err(code)).kind).toBe(kind);
  });

  it('reads minutes from the service message only', () => {
    expect(classifyAuthError(err('auth/too-many-requests', 'Try again in 5 minutes'))).toEqual({
      kind: 'tooMany',
      minutes: 5,
    });
    expect(classifyAuthError(err('auth/too-many-requests', 'blocked'))).toEqual({
      kind: 'tooMany',
      minutes: null,
    });
  });

  it('handles non-errors', () => {
    expect(classifyAuthError(null).kind).toBe('unknown');
    expect(classifyAuthError('x').kind).toBe('unknown');
  });
});

describe('retryMinutes', () => {
  it('rounds seconds up to minutes', () => {
    expect(retryMinutes('wait 90 seconds')).toBe(2);
    expect(retryMinutes('wait 1 min')).toBe(1);
    expect(retryMinutes('nothing')).toBeNull();
  });
});

describe('messages', () => {
  it('uses the spec copy on Phone number', () => {
    expect(phoneErrorMessage({ kind: 'offline' })).toBe(
      "You're offline. Connect to the internet to get a code.",
    );
    expect(phoneErrorMessage({ kind: 'tooMany', minutes: 3 })).toBe(
      'Too many tries. Try again in 3 minutes.',
    );
    expect(phoneErrorMessage({ kind: 'tooMany', minutes: null })).toBe(
      'Too many tries. Try again later.',
    );
    expect(phoneErrorMessage({ kind: 'invalidNumber' })).toBe('Check the number.');
    expect(phoneErrorMessage({ kind: 'unknown' })).toBe("We couldn't send the code. Try again.");
  });

  it('uses the spec copy on Enter code', () => {
    expect(codeErrorMessage({ kind: 'wrongCode' })).toBe(
      "That code didn't work. Check it and try again.",
    );
    expect(codeErrorMessage({ kind: 'expired' })).toBe('This code has expired.');
    expect(codeErrorMessage({ kind: 'tooMany', minutes: 10 })).toBe(
      'Too many wrong codes. Try again in 10 minutes.',
    );
    expect(codeErrorMessage({ kind: 'tooMany', minutes: null })).toBe(
      'Too many wrong codes. Try again later.',
    );
    expect(codeErrorMessage({ kind: 'offline' })).toBe(
      "You're offline. Connect to check the code.",
    );
    expect(codeErrorMessage({ kind: 'smsFailed' })).toBe("That didn't work. Try again.");
  });
});
