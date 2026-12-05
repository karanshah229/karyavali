/**
 * Phone number change (L7; ux-spec F9, 12.12 P8; data-model "Phone number
 * change"). The app detects a changed number in the same device-contact slot
 * and calls `reassignPerson` (asia-south1):
 *
 * - `scope: 'all_mine'` ("Move my tasks to the new number"): every live task
 *   the caller created that is assigned to the old person moves to the person
 *   for the new number (created dormant if needed); their part done moves
 *   too. Memberships the caller added (as the project's Owner) move as well.
 *   Each task's History: "{actor} moved this from {name}'s old number to the
 *   new one" (`person_reassigned`).
 * - `scope: 'keep_history'` ("Keep as is"): nothing moves; the result gives
 *   the person for the new number, to use for new tasks.
 * - Old number dormant and created by the caller, new number unknown: the
 *   dormant record itself takes the new number (`mode: 'updated_dormant'`),
 *   so nothing needs to move and no prompt is needed.
 */
import type { PersonId } from './types';

export const REASSIGN_SCOPES = ['all_mine', 'keep_history'] as const;
export type ReassignScope = (typeof REASSIGN_SCOPES)[number];

export interface ReassignPersonRequest {
  fromPersonId: PersonId;
  /** The new number, E.164 (the app normalises with `normalizePhone`). */
  toPhoneE164: string;
  scope: ReassignScope;
}

export interface ReassignPersonResult {
  mode: 'moved' | 'kept' | 'updated_dormant';
  /** The person for the new number (same as fromPersonId for updated_dormant). */
  toPersonId: PersonId;
  /** Is that person on Karyavali (P8: "Rajesh is on Karyavali with this number.")? */
  toActive: boolean;
  movedOpen: number;
  movedDone: number;
  movedMemberships: number;
  /** M3: groups of the caller where the old person was swapped for the new one. */
  movedGroups?: number;
}

export type ReassignErrorCode = 'same_person' | 'same_number' | 'not_found';

export const NUMBER_CHANGE_CALLABLES = { reassignPerson: 'reassignPerson' } as const;

/** P8 counts on the device from cache: tasks I created that are assigned to the old person. */
export function reassignCounts(
  tasks: readonly {
    creatorId: PersonId;
    assigneeIds: readonly PersonId[];
    statusCategory: string;
    deletedAt?: unknown;
  }[],
  me: PersonId,
  fromPersonId: PersonId,
): { open: number; done: number } {
  let open = 0;
  let done = 0;
  for (const t of tasks) {
    if (t.deletedAt != null || t.creatorId !== me || !t.assigneeIds.includes(fromPersonId))
      continue;
    if (t.statusCategory === 'done') done++;
    else open++;
  }
  return { open, done };
}

/** Assignees after the move: the old id replaced in place, no duplicates. */
export function replaceAssignee(
  assigneeIds: readonly PersonId[],
  fromPersonId: PersonId,
  toPersonId: PersonId,
): PersonId[] {
  const out: PersonId[] = [];
  for (const id of assigneeIds) {
    const next = id === fromPersonId ? toPersonId : id;
    if (!out.includes(next)) out.push(next);
  }
  return out;
}
