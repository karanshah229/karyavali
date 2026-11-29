import { useAuthStore } from '@/stores/auth';

import { useLocalProfile } from '../stores/local-profile';

/** Photo to show: a local file while it uploads (or failed), else the profile URL. */
export function useOwnAvatar(): string | null {
  const url = useAuthStore((s) => s.profile?.avatarUrl ?? null);
  const local = useLocalProfile((s) => s.localAvatarUri);
  return local ?? url;
}
