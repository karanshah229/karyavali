import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { COL, normalizePhone } from '@karyavali/shared';
import { PHONE_HMAC_SECRET, phoneHmacSecret } from '../config';
import { db } from '../lib/admin';
import { phoneKey } from '../lib/phoneKey';
import { ensureDormant, lookupByKeys, type ContactMatch } from '../people/service';
import { parseMatchContacts, parsePhoneArg, parseProfileUpdate } from '../people/validate';

/** The caller's personId from the `pid` claim set at sign-up. */
export function requirePid(request: Pick<CallableRequest, 'auth'>): string {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const pid = request.auth.token.pid as unknown;
  if (typeof pid !== 'string' || !pid)
    throw new HttpsError('failed-precondition', 'Account is not set up yet; sign in again');
  return pid;
}

/** Which of these numbers belong to people on Karyavali (active or dormant). Matches only. */
export const matchContacts = onCall(
  { secrets: [PHONE_HMAC_SECRET] },
  async (request): Promise<{ matches: ContactMatch[] }> => {
    requirePid(request);
    const phones = parseMatchContacts(request.data);
    const secret = phoneHmacSecret();
    const entries: { phone: string; phoneE164: string; key: string }[] = [];
    for (const phone of phones) {
      const e164 = normalizePhone(phone);
      if (e164) entries.push({ phone, phoneE164: e164, key: phoneKey(e164, secret) });
    }
    return { matches: await lookupByKeys(db(), entries) };
  },
);

/** personId for a number, creating a dormant person ("Not on Karyavali yet") if needed. */
export const ensureDormantPerson = onCall({ secrets: [PHONE_HMAC_SECRET] }, async (request) => {
  const pid = requirePid(request);
  const e164 = parsePhoneArg(request.data);
  const res = await ensureDormant(db(), {
    phoneE164: e164,
    phoneKey: phoneKey(e164, phoneHmacSecret()),
    createdBy: pid,
  });
  return { personId: res.personId, state: res.state };
});

/** Update the caller's own profile; onPersonWritten refreshes peoplePublic. */
export const updateProfile = onCall(async (request) => {
  const pid = requirePid(request);
  const update = parseProfileUpdate(request.data);
  const ref = db().collection(COL.people).doc(pid);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Profile not found');
  await ref.update({ ...update });
  return { ok: true };
});
