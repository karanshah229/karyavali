import { httpsCallable } from '@react-native-firebase/functions';

import {
  DELETE_ACCOUNT_CALLABLE,
  DELETE_ACCOUNT_CONFIRM,
  type DeleteAccountPlan,
  type DeleteAccountRequest,
  type DeleteAccountResult,
} from '@karyavali/shared';

import { functions } from '@/lib/firebase';

import { deleteErrorKind, type DeleteErrorKind } from '../domain/delete-account';

/** Runs on native and web (metro maps the module to firebase/functions on web). */
export class DeleteAccountError extends Error {
  constructor(readonly kind: DeleteErrorKind) {
    super(kind);
    this.name = 'DeleteAccountError';
  }
}

async function call(request: DeleteAccountRequest): Promise<DeleteAccountResult> {
  const fn = httpsCallable<DeleteAccountRequest, DeleteAccountResult>(
    functions(),
    DELETE_ACCOUNT_CALLABLE,
  );
  try {
    return (await fn(request)).data;
  } catch (error) {
    throw new DeleteAccountError(deleteErrorKind(error));
  }
}

/** What deleting the account will do (P17). Throws DeleteAccountError. */
export async function previewAccountDeletion(): Promise<DeleteAccountPlan> {
  return (await call({ preview: true })).plan;
}

/** Deletes the account and its data; the caller signs out afterwards. Throws DeleteAccountError. */
export async function deleteAccountNow(): Promise<void> {
  await call({ confirm: DELETE_ACCOUNT_CONFIRM });
}
