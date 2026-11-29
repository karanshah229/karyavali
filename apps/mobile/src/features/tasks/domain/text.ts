/** Lower-case and strip accents, for case- and accent-insensitive matching (X1, T7). */
export function foldText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
