import * as React from 'react';

import { useProjectRole } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { canWorkOn } from '@/features/board/domain/card';

/**
 * Which tasks of several projects I may change (KD-68). Assigned to me, or in a project of mine: no
 * role is needed. For the others my role is read, once per project, while `roleReaders` is drawn
 * with that project.
 */
export function useWorkRights({
  projectsById,
  taskOnly,
  pid,
}: {
  projectsById: ReadonlyMap<string, ProjectDoc>;
  /** Projects where I only have single tasks: no role there. */
  taskOnly: ReadonlySet<string>;
  pid: string | null;
}) {
  const [editors, setEditors] = React.useState<ReadonlyMap<string, boolean>>(new Map());
  const onRole = React.useCallback(
    (projectId: string, canEdit: boolean) =>
      setEditors((m) => (m.get(projectId) === canEdit ? m : new Map(m).set(projectId, canEdit))),
    [],
  );
  const workWithoutRole = (t: TaskDoc) => {
    const project = projectsById.get(t.projectId) ?? null;
    const mine = !!project && !project.archived && !!pid && project.ownerId === pid;
    return canWorkOn(t, project, mine, pid);
  };
  return {
    needsRole: (t: TaskDoc) => !taskOnly.has(t.projectId) && !workWithoutRole(t),
    /** False until a needed role is known. */
    canWork: (t: TaskDoc) => workWithoutRole(t) || editors.get(t.projectId) === true,
    roleReaders: (projectIds: Iterable<string>) =>
      [...new Set(projectIds)].map((id) => (
        <RoleReader key={id} project={projectsById.get(id) ?? null} onRole={onRole} />
      )),
  };
}

function RoleReader({
  project,
  onRole,
}: {
  project: ProjectDoc | null;
  onRole(projectId: string, canEdit: boolean): void;
}) {
  const { permissions, loading } = useProjectRole(project);
  const canEdit = !!project && !project.archived && permissions.editTasks;
  const id = project?.id;
  React.useEffect(() => {
    if (id && !loading) onRole(id, canEdit);
  }, [id, loading, canEdit, onRole]);
  return null;
}
