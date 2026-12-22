import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  DELETE_ACCOUNT_CONFIRM,
  normalizePhone,
  type DeleteAccountRequest,
  type DeleteAccountResult,
} from '@karyavali/shared';
import { PHONE_HMAC_SECRET, phoneHmacSecret } from '../config';
import { auth, db, storage } from '../lib/admin';
import { phoneKey } from '../lib/phoneKey';
import { AccountDeletionError, deleteAccount as runDeletion, loadPlan } from '../account/service';
import { requirePid } from './people';

/**
 * Delete account (KD-36, Settings › Delete account). `{ preview: true }`
 * returns what will happen; `{ confirm: 'DELETE' }` deletes everything the
 * caller owns, then the Auth user. A failed step keeps the Auth user, so the
 * app can call it again.
 */
export const deleteAccount = onCall(
  { secrets: [PHONE_HMAC_SECRET], timeoutSeconds: 540, memory: '512MiB' },
  async (request): Promise<DeleteAccountResult> => {
    const pid = requirePid(request);
    const uid = request.auth?.uid ?? '';
    const data = (request.data ?? {}) as DeleteAccountRequest;
    const firestore = db();
    if (data.preview === true) return { ok: true, plan: (await loadPlan(firestore, pid)).plan };
    if (data.confirm !== DELETE_ACCOUNT_CONFIRM)
      throw new HttpsError('invalid-argument', 'Type DELETE to confirm');
    const token = request.auth?.token as { phone_number?: unknown } | undefined;
    const phone =
      typeof token?.phone_number === 'string' ? normalizePhone(token.phone_number) : null;
    const secret = phoneHmacSecret();
    try {
      const { plan, deleted } = await runDeletion(
        {
          db: firestore,
          deleteFiles: (prefix) => storage().bucket().deleteFiles({ prefix, force: true }),
          deleteAuthUser: async (id) => {
            try {
              await auth().deleteUser(id);
            } catch (err) {
              if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
            }
          },
          phoneKeyOf: (e164) => phoneKey(e164, secret),
        },
        { pid, uid, phone },
      );
      return { ok: true, plan, deleted };
    } catch (err) {
      if (err instanceof AccountDeletionError)
        throw new HttpsError(
          'internal',
          "Some of your data couldn't be deleted. Try deleting your account again.",
          { code: 'partial', failed: err.failed.length },
        );
      logger.error('deleteAccount failed', { pid, error: String(err) });
      throw new HttpsError('internal', "Your account couldn't be deleted. Try again.");
    }
  },
);
