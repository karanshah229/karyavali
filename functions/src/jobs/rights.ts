/** What a person may see and do, as the rules have it: the server checks it for each task of a job. */
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { COL, paths, taskAccess, type Role } from '@karyavali/shared';
import { MoveError } from '../tasks/move';

export interface ProjectFor {
  data: DocumentData;
  name: string;
  key: string;
  role: Role | null;
}

/** These projects and this person's role in each. A project that is gone is left out. */
export async function projectsFor(
  db: Firestore,
  personId: string,
  projectIds: readonly string[],
): Promise<Map<string, ProjectFor>> {
  if (projectIds.length === 0) return new Map();
  const refs = projectIds.map((id) => db.doc(paths.project(id)));
  const snaps = await db.getAll(
    ...refs,
    ...refs.map((r) => r.collection(COL.members).doc(personId)),
  );
  const out = new Map<string, ProjectFor>();
  for (const [i, id] of projectIds.entries()) {
    const data = snaps[i]?.data();
    if (!data) continue;
    const role = snaps[projectIds.length + i]?.get('role') as Role | undefined;
    out.set(id, {
      data,
      name: String(data.name ?? ''),
      key: String(data.key ?? ''),
      role: role ?? null,
    });
  }
  return out;
}

export const seesTask = (role: Role | null, task: DocumentData, personId: string): boolean =>
  taskAccess(role, task, personId) !== 'none';

/** Throws unless this person can add tasks to the project. */
export function requireTarget(target: ProjectFor | undefined): ProjectFor {
  if (!target) throw new MoveError('not_found', 'Project not found');
  if (target.role !== 'owner' && target.role !== 'member')
    throw new MoveError('target_not_editor', 'You can only add tasks to your projects');
  if (target.data.archived === true)
    throw new MoveError('target_archived', 'That project is archived');
  return target;
}

/** The project a job adds to, checked before anything starts. */
export async function checkTarget(
  db: Firestore,
  { personId, toProjectId }: { personId: string; toProjectId: string },
): Promise<{ to: string }> {
  const target = requireTarget((await projectsFor(db, personId, [toProjectId])).get(toProjectId));
  return { to: target.name };
}
