import { Stack } from 'expo-router';
import { FolderClock, FolderX } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { personalProjectId } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import {
  createTask,
  fetchTask,
  orderAtEnd,
  roleOf,
  unarchiveProject,
  useAllProjects,
  useBoardTasks,
  useProjectAccess,
  useProjects,
  useTask,
} from '@/data';
import type { TaskDoc } from '@/data/types';
import { BS } from '@/features/board/strings';
import type { PeoplePickerResult } from '@/features/members/components/people-picker';
import { resolvePeople } from '@/features/members/data/invites';
import { requestPriming } from '@/features/notifications/priming';
import { fmt } from '@/i18n';
import { useInProgress } from '@/lib/in-progress';
import { useAuthStore } from '@/stores/auth';

import { DetailSkeleton, TaskDetail, type TaskDraftController } from './task-detail-screen';
import { assignPicked } from '../data/assign-picked';
import * as actions from '../data/task-actions';
import {
  canAddTasks,
  draftColumn,
  draftCreateInput,
  draftDefaultAssignee,
  draftTask,
  initialDraft,
  withProject,
  type TaskDraftFields,
} from '../domain/task-draft';
import { useProjectChoices } from '../hooks/use-project-choices';
import { useDefaultProject } from '../stores/default-project';
import { taskStrings as T } from '../strings';

import type { NewTaskContext } from '../new-task';

type Created = { projectId: string; taskId: string; task: TaskDoc };

/**
 * New task (D7/D8, F-4d i–ii; replaces T2 Quick add): T3 opened as a draft with the title focused.
 * Nothing is written until the title has text and the user pauses ~1 s or leaves the title (or
 * the screen); then the task is created once, with the fields set so far, and the screen goes on
 * as an ordinary T3 (autosave; another project is a Move). Leaving with no title writes nothing.
 * While the Project menu is open the write waits, so the menu stays up and its choice is the
 * project the task is created in (KD-2).
 * Opened outside a project it starts in the Default project (KD-101). That is settled once: until it
 * is known there is nothing to type in, and a later change of the setting leaves this draft alone.
 * Nothing can be written in an archived project (Personal too, A2): a notice says so and offers
 * Unarchive, which writes the waiting title; leaving without it says the title was not saved.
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
  const personalId = pid ? personalProjectId(pid) : null;
  const defaultProject = useDefaultProject();
  const defaultId = defaultProject.loading ? null : (defaultProject.id ?? personalId);
  const [startId, setStartId] = React.useState(defaultId);
  const projectId = fields.projectId ?? startId;
  const access = useProjectAccess(projectId);
  const projectList = useProjects();
  // The list often has the project first: a project just picked, or Personal made just after
  // sign-up, when the project's own listener has been refused and is waiting or gave up (KD-2).
  // All projects: an archived one is only missing from the list, not still being made.
  const listed = useAllProjects().data.find((p) => p.id === projectId) ?? null;
  const project = access.project ?? listed;
  const ownRole = access.project
    ? access.role
    : listed
      ? (roleOf(pid, listed, null) ?? 'viewer')
      : null;
  // Tasks can be added in the Default project: no read-only page while its role loads here.
  const role =
    project && project.id === defaultProject.id && ownRole !== 'owner' ? 'member' : ownRole;
  const column = project ? draftColumn(project, fields.columnId) : undefined;
  const boardTasks = useBoardTasks(project?.id ?? null).data;

  const [created, setCreated] = React.useState<Created | null>(null);
  // Nothing is written before the first title.
  useInProgress(!created);
  const live = useTask(created?.projectId, created?.taskId).data;

  // Read by `create`, which can run from the title's unmount flush (leaving the screen).
  // Viewers can't add tasks: nothing is written in a project where you are one (12.1).
  const canAdd = canAddTasks(project, role);
  // The Default project has become known; or it can't take tasks any more (archived, left, Viewer
  // now) before this one is written, so the draft goes on in Personal, with statuses and tags anew.
  const lost = startId !== personalId && !access.loading && !canAdd;
  if (
    !fields.projectId &&
    !created &&
    defaultId &&
    defaultId !== startId &&
    (startId === null || lost)
  ) {
    setStartId(defaultId);
    if (startId !== null) setFields((f) => ({ ...f, columnId: null, tagIds: [] }));
  }
  const [menu, setMenu] = React.useState<'closed' | 'open' | 'closing'>('closed');
  const held = menu !== 'closed';
  const latest = React.useRef({ fields, project, column, boardTasks, pid, canAdd, held });
  React.useLayoutEffect(() => {
    latest.current = { fields, project, column, boardTasks, pid, canAdd, held };
  });
  const createdRef = React.useRef<Created | null>(null);
  const waitingTitle = React.useRef<string | null>(null);
  /** The waiting title on screen (the editor shows the task's title once it loses focus). */
  const [shownTitle, setShownTitle] = React.useState('');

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
      held: wait,
    } = latest.current;
    if (!p || !c || !me || !ok || wait) return false;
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
    // Assignees follow the write as their own change (History, notifications). The task was
    // written with none, so that is what they are compared with.
    const written: TaskDoc = { ...task, assigneeIds: [] };
    const fallback = draftDefaultAssignee(f, p, me);
    if (f.assignees) {
      assignPicked(written, p.memberIds, f.assignees, {
        setAssignees: actions.setAssignees,
        resolve: resolvePeople,
        latestTask: () => fetchTask(p.id, taskId),
      });
    } else if (fallback) {
      // KD-41: nothing picked, so the project's Default assignee.
      actions.setAssignees(written, [fallback]);
    }
    setCreated(createdRef.current);
    return true;
  }, []);

  // A title saved before the project had loaded, or with the Project menu open, is written as
  // soon as it can be.
  React.useEffect(() => {
    if (waitingTitle.current && project && column && canAdd && create(waitingTitle.current))
      waitingTitle.current = null;
  }, [project, column, canAdd, held, create]);

  // Leaving with the Project menu open (a link, browser history) still creates the task. A title
  // that can't be written, the project being archived, is reported instead of dropped in silence.
  const left = React.useRef(false);
  const reportLost = React.useCallback((title: string) => {
    const p = latest.current.project;
    if (p?.archived)
      toast(fmt(T.newTask.notSaved, { title, project: p.name }), { id: 'new-task-not-saved' });
  }, []);
  React.useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      latest.current = { ...latest.current, held: false };
      if (!waitingTitle.current) return;
      if (create(waitingTitle.current)) waitingTitle.current = null;
      else reportLost(waitingTitle.current);
    };
  }, [create, reportLost]);

  const setProjectMenuOpen = React.useCallback((open: boolean) => {
    if (open) {
      setMenu('open');
      return;
    }
    setMenu((m) => (m === 'open' ? 'closing' : m));
    // A choice is applied once the sheet has closed; writing waits for it.
    runAfterSheetsClose(() => setMenu((m) => (m === 'closing' ? 'closed' : m)));
  }, []);
  const choices = useProjectChoices(projectId ?? '', !created);
  const archivedText = project?.archived
    ? fmt(T.newTask.archivedNotice, { project: project.name })
    : null;

  const controller: TaskDraftController = {
    saveTitle: (title) => {
      if (create(title)) return;
      // Typed just before leaving: the title editor saves while the screen goes away.
      if (left.current) {
        reportLost(title);
        return;
      }
      waitingTitle.current = title;
      setShownTitle(title);
    },
    set: (patch) => setFields((f) => ({ ...f, ...patch })),
    setProject: (id) => setFields((f) => withProject(f, id)),
    pickAssignees: (result: PeoplePickerResult) => {
      if (result.mode !== 'assign') return;
      setFields((f) => ({ ...f, assignees: result }));
      const other = result.added.find((p) => p.personId !== pid);
      if (other) requestPriming('assign', other.name);
    },
    projects: choices.projects,
    projectsNote: [archivedText, choices.note].filter(Boolean).join(' ') || null,
    projectMenuOpen: menu === 'open',
    setProjectMenuOpen,
    archived:
      project && archivedText
        ? {
            text: archivedText,
            unarchive: role === 'owner' ? () => unarchiveProject(project.id) : null,
          }
        : null,
  };

  if (!pid) return null;
  if (!projectId) return <DetailSkeleton />;
  if (!project) {
    // Personal is made by the server just after sign-up: say so once the list has come without it.
    const personal = projectId === personalId;
    const loading = access.loading && (!personal || projectList.data.length > 0);
    if (projectList.loading || loading) return <DetailSkeleton />;
    return <NoProjectYet personal={personal} />;
  }
  const task =
    live ??
    created?.task ??
    draftTask({ fields, project, column, pid, id: '', title: shownTitle, nowMs });
  return (
    <>
      <TaskDetail
        task={task}
        project={project}
        role={role}
        draft={created ? null : controller}
        onAddAnother={onAddAnother}
      />
      {choices.probes}
    </>
  );
}

/** No project to write in: Personal is still being made, or the given project can't be seen. */
function NoProjectYet({ personal }: { personal: boolean }) {
  return (
    <View testID={TestIds.newTask.notReady} className="flex-1 bg-background">
      <Stack.Screen options={{ title: '', headerShown: true }} />
      <EmptyState
        icon={personal ? FolderClock : FolderX}
        title={personal ? T.newTask.notReadyTitle : BS.unavailable.title}
        body={personal ? T.newTask.notReadyBody : BS.unavailable.body}
      />
    </View>
  );
}
