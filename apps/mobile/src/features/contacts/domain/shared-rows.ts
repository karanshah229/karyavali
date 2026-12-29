/**
 * The people list, worked out once and shared (KD-97). Every facepile, task row and picker asks for
 * it; with 2,000 contacts each used to read all numbers again. The results hang on the lists they
 * come from (WeakMap), so they go when the address book does, at sign-out too.
 */
import {
  buildEntries,
  sameMatch,
  toRows,
  type DeviceContact,
  type ManualContactEntry,
  type MatchInfo,
  type PersonEntry,
  type PersonRow,
} from './people';

type Entries = {
  manual: readonly ManualContactEntry[];
  callingCode: string;
  own: string | null;
  entries: PersonEntry[];
};
const entriesByDevice = new WeakMap<readonly DeviceContact[], Entries>();

/** `buildEntries`, once for the same address book. */
export function sharedEntries(
  device: DeviceContact[],
  manual: ManualContactEntry[],
  callingCode: string,
  own: string | null,
): PersonEntry[] {
  const known = entriesByDevice.get(device);
  if (known?.manual === manual && known.callingCode === callingCode && known.own === own)
    return known.entries;
  const entries = buildEntries(device, manual, callingCode, own);
  entriesByDevice.set(device, { manual, callingCode, own, entries });
  return entries;
}

type Rows = { matches: Record<string, MatchInfo>; rows: PersonRow[] };
const rowsByEntries = new WeakMap<readonly PersonEntry[], Rows>();

/**
 * `toRows`, once for the same people. After a check with the server, rows whose answer stayed the
 * same are the same objects, so lists don't draw them again.
 */
export function sharedRows(
  entries: PersonEntry[],
  matches: Record<string, MatchInfo>,
): PersonRow[] {
  const known = rowsByEntries.get(entries);
  if (known?.matches === matches) return known.rows;
  const rows = toRows(entries, matches).map((row, i) => {
    const before = known?.rows[i];
    return before && sameMatch(before.match, row.match) ? before : row;
  });
  rowsByEntries.set(entries, { matches, rows });
  return rows;
}
