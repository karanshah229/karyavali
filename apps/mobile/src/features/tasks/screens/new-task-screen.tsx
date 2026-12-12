import * as React from 'react';

import { personalProjectId } from '@karyavali/shared';

import {
  createTask,
  fetchTask,
  orderAtEnd,
  useBoardTasks,
  useProjectAccess,
  useProjectRole,
  useProjects,
  useTask,
} from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import type { PeoplePickerResult } from '@/features/members/components/people-picker';
import { resolvePeople } from '@/features/members/data/invites';
import { requestPriming } from '@/features/notifications/priming';
import { useAuthStore } from '@/stores/auth';

import { TaskDetail, type TaskDraftController } from './task-detail-screen';
import { assignPicked } from '../data/assign-picked';
import * as actions from '../data/task-actions';
import {
  canAddTasks,
  draftColumn,
  draftProjectChoices,
  draftCreateInput,
  draftTask,
  initialDraft,
  withProject,
  type TaskDraftFields,
} from '../domain/task-draft';

import type { NewTaskContext } from '../new-task';

type Created = { projectId: string; taskId: string; task: TaskDoc };

/**
 * New task (D7/D8, F-4d i–ii; replaces T2 Quick add): T3 opened as a draft with the title focused.
 * Nothing is written until the title has text and the user pauses ~1 s or leaves the title (or
 * the screen); then the task is created once, with the fields set so far, and the screen goes on
 * as an ordinary T3 (autosave; another project is a Move). Leaving with no title writes nothing.
 * "+" in the header (after creation) starts the next new task in the same context.
 */
export function NewTaskScreen({ context }: { context: NewTaskContext }) {
  const [round, setRound] = React.useState(0);
  return <NewTaskDraft key={round} context={context} onAddAnother={() => setRound((r) => r + 1)} />;
}

function NewTaskDraft({
  context,
  onAddAnother,
}: {
  context: NewTaskContext;
  onAddAnother(): void;
}) {
  const pid = useAuthStore((s) => s.pid);
  const [fields, setFields] = React.useState<TaskDraftFields>(() => initialDraft(context));
  const [nowMs] = React.useState(() => Date.now());
  const projectId = fields.projectId ?? (pid ? personalProjectId(pid) : null);
  const access = useProjectAccess(projectId);
  const project = access.project;
  const column = project ? draftColumn(project, fields.columnId) : undefined;
  const boardTasks = useBoardTasks(project?.id ?? null).data;
  const projects = useProjects().data;

  const [created, setCreated] = React.useState<Created | null>(null);
  const live = useTask(created?.projectId, created?.taskId).data;

  // Read by `create`, which can run from the title's unmount flush (leaving the screen).
  // Viewers can't add tasks: nothing is written in a project where you are one (12.1).
  const canAdd = canAddTasks(project, access.role);
  const latest = React.useRef({ fields, project, column, boardTasks, pid, canAdd });
  React.useLayoutEffect(() => {
    latest.current = { fields, project, column, boardTasks, pid, canAdd };
  });
  // Projects where you can add tasks (the same role check that hides "+" for Viewers).
  const [editable, setEditable] = React.useState<Record<string, boolean>>({});
  const reportEditable = React.useCallback(
    (id: string, ok: boolean) => setEditable((e) => (e[id] === ok ? e : { ...e, [id]: ok })),
    [],
  );
  const createdRef = React.useRef<Created | null>(null);
  const waitingTitle = React.useRef<string | null>(null);

  /** Writes the task once (a second trigger renames it instead). False when not ready yet. */
  const create = React.useCallback((title: string): boolean => {
    if (createdRef.current) {
      actions.renameTask(createdRef.current.task, title);
      return true;
    }
    const {
      fields: f,
      project: p,
      column: c,
      boardTasks: siblings,
      pid: me,
      canAdd: ok,
    } = latest.current;
    if (!p || !c || !me || !ok) return false;
    const taskId = createTask(
      draftCreateInput({
        fields: f,
        project: p,
        column: c,
        title,
        order: orderAtEnd(siblings.filter((t) => t.columnId === c.id)),
      }),
    );
    const task = draftTask({
      fields: f,
      project: p,
      column: c,
      pid: me,
      id: taskId,
      title: title.trim(),
      nowMs: Date.now(),
    });
    createdRef.current = { projectId: p.id, taskId, task };
    if (f.assignees) {
      assignPicked(task, p.memberIds, f.assignees, {
        setAssignees: actions.setAssignees,
        resolve: resolvePeople,
        latestTask: () => fetchTask(p.id, taskId),
      });
    }
    setCreated(createdRef.current);
    return true;
  }, []);

  // A title saved before the project had loaded is written as soon as it has.
  React.useEffect(() => {
    if (waitingTitle.current && project && column && canAdd && create(waitingTitle.current))
      waitingTitle.current = null;
  }, [project, column, canAdd, create]);

  const controller: TaskDraftController = {
    saveTitle: (title) => {
      if (!create(title)) waitingTitle.current = title;
    },
    set: (patch) => setFields((f) => ({ ...f, ...patch })),
    setProject: (id) => setFields((f) => withProject(f, id)),
    pickAssignees: (result: PeoplePickerResult) => {
      if (result.mode !== 'assign') return;
      setFields((f) => ({ ...f, assignees: result }));
      const other = result.added.find((p) => p.personId !== pid);
      if (other) requestPriming('assign', other.name);
    },
    projects: draftProjectChoices(projects, editable, projectId ?? ''),
  };

  if (!project || !pid) return null;
  const task =
    live ?? created?.task ?? draftTask({ fields, project, column, pid, id: '', title: '', nowMs });
  return (
    <>
      <TaskDetail
        task={task}
        project={project}
        role={access.role}
        draft={created ? null : controller}
        onAddAnother={onAddAnother}
      />
      {created
        ? null
        : projects.map((p) => <EditableProbe key={p.id} project={p} onChange={reportEditable} />)}
    </>
  );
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
  const ok = !loading && !project.archived && permissions.editTasks;
  React.useEffect(() => onChange(project.id, ok), [project.id, ok, onChange]);
  return null;
}
