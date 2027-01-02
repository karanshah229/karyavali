/** The quietest sound that still moves a bar, in dBFS (0 is the loudest a microphone gives). */
const QUIET_DB = -50;
/** How many bars the recorder shows: the last 4 seconds at 10 a second. */
export const BAR_COUNT = 40;

/** Loudness in dBFS as 0 to 1. */
export function levelOf(db: number | null | undefined): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db - QUIET_DB) / -QUIET_DB));
}

/** Loudness in dBFS of samples between -1 and 1. */
export function decibels(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return 10 * Math.log10(sum / Math.max(1, samples.length) || 1e-16);
}

/** The newest bar comes in at the end. */
export function pushLevel(levels: readonly number[], level: number): number[] {
  return [...levels, level].slice(-BAR_COUNT);
}
