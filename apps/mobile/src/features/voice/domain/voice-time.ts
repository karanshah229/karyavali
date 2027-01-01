import { VOICE_MAX_MS } from '@karyavali/shared';

import { fmt, plural } from '@/i18n';

import { VS } from '../strings';

/** "0:18", "5:00". */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A length as people write it: 0.6 seconds is "0:01", never "0:00". */
export function lengthClock(ms: number): string {
  return clock(Math.max(1000, Math.round(ms / 1000) * 1000));
}

/** "1 minute 5 seconds", for screen readers ("1:05" is read as a time of day). */
export function spokenTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const parts = [
    ...(minutes > 0 ? [plural(minutes, VS.time.minutes)] : []),
    ...(seconds > 0 || minutes === 0 ? [plural(seconds, VS.time.seconds)] : []),
  ];
  return parts.join(' ');
}

/** In the last 30 seconds: how many are left, else null. */
export function secondsLeft(ms: number, max = VOICE_MAX_MS): number | null {
  const left = Math.ceil((max - ms) / 1000);
  return left <= 30 ? Math.max(0, left) : null;
}

/** "Voice note 2027-01-01 1504.m4a", in the language of whoever records it. */
export function voiceFileName(now: Date, mime: string): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const ending = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : 'm4a';
  const time = `${two(now.getHours())}${two(now.getMinutes())}`;
  return `${fmt(VS.fileName, { date: day, time })}.${ending}`;
}
