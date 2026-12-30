import * as React from 'react';

import { useProjectRole, useProjects } from '@/data';
import type { ProjectDoc } from '@/data/types';
import { S } from '@/i18n';

import { draftProjectChoices, draftProjectsNote } from '../domain/task-draft';
import { taskStrings as T } from '../strings';

/**
 * The projects a Project menu offers for new tasks (New task, and Settings › Default project,
 * KD-101): live ones where you can add tasks, plus the current one. `note` says that they are still
 * loading or that there is no other. Render `probes`: they read your role in each project, only
 * while `active`.
 */
export function useProjectChoices(
  currentId: string,
  active: boolean,
): { projects: ProjectDoc[]; note: string | null; probes: React.ReactNode } {
  const list = useProjects();
  // The same role check that hides "+" for Viewers; no entry while a role is loading.
  const [editable, setEditable] = React.useState<Record<string, boolean>>({});
  const report = React.useCallback(
    (id: string, ok: boolean) => setEditable((e) => (e[id] === ok ? e : { ...e, [id]: ok })),
    [],
  );
  const note = draftProjectsNote(list, editable, currentId);
  return {
    projects: draftProjectChoices(list.data, editable, currentId),
    note:
      note === 'loading' ? S.projects.loading : note === 'none' ? T.newTask.noOtherProjects : null,
    probes: active
      ? list.data.map((p) => <EditableProbe key={p.id} project={p} onChange={report} />)
      : null,
  };
}

/** Reports whether you can add tasks in `project` (useProjectRole: Owner or Member). */
function EditableProbe({
  project,
  onChange,
}: {
  project: ProjectDoc;
  onChange(projectId: string, editable: boolean): void;
}) {
  const { permissions, loading } = useProjectRole(project);
  const ok = !project.archived && permissions.editTasks;
  React.useEffect(() => {
    if (!loading) onChange(project.id, ok);
  }, [project.id, loading, ok, onChange]);
  return null;
}
