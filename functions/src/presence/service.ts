/**
 * Presence access lists in the Realtime Database (M3, ux-spec E55,
 * decisions-log 2026-12-05): `/taskAccess/{presenceKey}/{pid}: true` for
 * everyone who may see a task's presence. RTDB rules can't read Firestore,
 * so presence rules read this list. onTaskWrite does the rest of its work also
 * when this fails, and is then called again.
 */
import { logger } from 'firebase-functions';
import { getDatabase, type Database } from 'firebase-admin/database';
import type { Firestore } from 'firebase-admin/firestore';
import { COL, presenceKey, presencePaths, taskAccessList } from '@karyavali/shared';
import { adminApp } from '../lib/admin';
import type { DocData } from '../audit/diff';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

let rtdb: Database | null = null;
function database(): Database {
  rtdb ??= getDatabase(adminApp());
  return rtdb;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** The access map for a task doc (null = remove the list). */
export function accessValue(
  task: DocData | null,
  memberIds: readonly string[],
): Record<string, true> | null {
  if (!task || isSet(task.movedTo)) return null;
  const ids = taskAccessList({
    kind: typeof task.kind === 'string' ? task.kind : null,
    memberIds,
    assigneeIds: strings(task.assigneeIds),
    deleted: isSet(task.deletedAt),
  });
  if (ids.length === 0) return null;
  return Object.fromEntries(ids.map((id) => [id, true as const]));
}

/** Does this task write change who may see its presence? */
export function accessChanged(before: DocData | null, after: DocData | null): boolean {
  if (!before || !after) return true;
  if (isSet(before.deletedAt) !== isSet(after.deletedAt)) return true;
  if (isSet(before.movedTo) !== isSet(after.movedTo)) return true;
  const b = [...strings(before.assigneeIds)].sort().join();
  const a = [...strings(after.assigneeIds)].sort().join();
  return a !== b;
}

/** Rewrite one task's list. */
export async function writeTaskAccess(
  projectId: string,
  taskId: string,
  task: DocData | null,
  memberIds: readonly string[],
): Promise<void> {
  await database()
    .ref(presencePaths.access(presenceKey(projectId, taskId)))
    .set(accessValue(task, memberIds));
}

/**
 * The same from the task as it is now, not as an event has it: a late event must not let someone
 * back in who was unassigned since.
 */
export async function refreshTaskAccess(
  db: Firestore,
  projectId: string,
  taskId: string,
  memberIds: readonly string[],
): Promise<void> {
  const task = await db
    .collection(COL.projects)
    .doc(projectId)
    .collection(COL.tasks)
    .doc(taskId)
    .get();
  await writeTaskAccess(projectId, taskId, task.data() ?? null, memberIds);
}

/** A project's members changed: rewrite the list of every task in it (live and archived). */
export async function writeProjectTaskAccess(
  db: Firestore,
  projectId: string,
  memberIds: readonly string[],
): Promise<number> {
  const snap = await db
    .collection(COL.projects)
    .doc(projectId)
    .collection(COL.tasks)
    .where('deletedAt', '==', null)
    .select('kind', 'assigneeIds', 'deletedAt', 'movedTo')
    .get();
  const updates: Record<string, Record<string, true> | null> = {};
  for (const d of snap.docs)
    updates[presencePaths.access(presenceKey(projectId, d.id))] = accessValue(d.data(), memberIds);
  const entries = Object.entries(updates);
  try {
    for (let i = 0; i < entries.length; i += 500)
      await database()
        .ref()
        .update(Object.fromEntries(entries.slice(i, i + 500)));
  } catch (err) {
    logger.error('project taskAccess fan-out failed', { projectId, error: String(err) });
  }
  return entries.length;
}
