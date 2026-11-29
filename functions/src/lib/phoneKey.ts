import { createHmac } from 'node:crypto';

/**
 * phoneKey = hex HMAC-SHA256 of the E.164 number with a server secret.
 * Plain hashes of phone numbers are trivially reversible (the space is
 * small), so the key must never be computable without the secret.
 */
export function phoneKey(e164: string, secret: string): string {
  if (!secret) throw new Error('phoneKey needs a secret');
  return createHmac('sha256', secret).update(e164, 'utf8').digest('hex');
}
