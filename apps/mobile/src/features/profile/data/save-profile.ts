import { refreshProfileStatus } from '@/features/session/session-controller';
import { updateProfile } from '@/lib/firebase/callables';

import { removeAvatar, uploadAvatar } from './avatar';
import { useLocalProfile } from '../stores/local-profile';

export const NAME_MAX = 40;

/** Collapses whitespace; the server applies the same rule. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export type PhotoChange = { kind: 'keep' } | { kind: 'set'; uri: string } | { kind: 'remove' };

let flushing: Promise<void> | null = null;

/** Sends a name saved on this phone to the server. Safe to call repeatedly (on reconnect). */
export function flushPendingName(): Promise<void> {
  const name = useLocalProfile.getState().pendingName;
  if (!name || flushing) return flushing ?? Promise.resolve();
  flushing = updateProfile({ displayName: name })
    .then(() => {
      if (useLocalProfile.getState().pendingName === name) {
        useLocalProfile.getState().setPendingName(null);
      }
    })
    .catch(() => {
      // Offline or server error: stays pending; retried on the next reconnect or launch.
    })
    .finally(() => {
      flushing = null;
    });
  return flushing;
}

/** Uploads a photo in the background; failures leave a "Photo didn't upload" state. */
export async function uploadPhotoInBackground(pid: string, uri: string): Promise<void> {
  const local = useLocalProfile.getState();
  local.setPhoto(uri, 'uploading');
  try {
    await uploadAvatar(pid, uri);
    useLocalProfile.getState().setPhoto(null, 'idle');
  } catch {
    useLocalProfile.getState().setPhoto(uri, 'failed');
  }
}

/**
 * Saves name and photo (O5 Done, P2 Save). The name is saved on the phone first, so the app moves
 * on at once even offline (ux-spec O5 "Offline: allowed"); the photo uploads in the background.
 */
export async function saveProfile(pid: string, name: string, photo: PhotoChange): Promise<void> {
  const displayName = cleanName(name).slice(0, NAME_MAX);
  if (displayName) {
    useLocalProfile.getState().setPendingName(displayName);
    refreshProfileStatus();
    void flushPendingName();
  }
  if (photo.kind === 'set') {
    void uploadPhotoInBackground(pid, photo.uri);
  } else if (photo.kind === 'remove') {
    useLocalProfile.getState().setPhoto(null, 'idle');
    await removeAvatar(pid).catch(() => undefined);
  }
}
