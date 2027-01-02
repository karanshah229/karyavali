import { isVoiceNote } from '@karyavali/shared';

import { voiceSupported } from '@/features/voice';

/** Plays in its row (KD-87). Without a player in this app it stays a file that another app opens. */
export function playsInPlace(a: { mime: string; durationMs?: number | null }): boolean {
  return isVoiceNote(a) && voiceSupported();
}
