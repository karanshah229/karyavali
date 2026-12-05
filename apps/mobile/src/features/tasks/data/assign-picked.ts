import type { AssignOptions } from '@/data/collab-mutations';
import { runMemberCall } from '@/data/member-ops';
import type { TaskDoc } from '@/data/types';
import type { ResolvedPerson } from '@/features/members/data/invites';
import type { PickedPerson } from '@/features/members/domain/picker';

export type AssignPickedResult = {
  selected: readonly PickedPerson[];
  added: readonly PickedPerson[];
  alsoAddToProject: boolean;
};

export type AssignPickedDeps = {
  /** Writes the assignees (task-actions `setAssignees`: History records each change). */
  setAssignees(task: TaskDoc, assigneeIds: readonly string[], opts: AssignOptions): void;
  /** Gets personIds for numbers the server doesn't know yet (`resolvePeople`; needs a connection). */
  resolve(people: readonly PickedPerson[]): Promise<ResolvedPerson[]>;
  /** The task as it is now, read when a queued person resolves (it may have changed meanwhile). */
  latestTask(): Promise<TaskDoc | null>;
  /** Queue that retries on reconnect (`runMemberCall`). */
  queue?: typeof runMemberCall;
};

/** Key of a queued dormant assignee: one per task and number. */
export const assignOpKey = (taskId: string, personKey: string) => `assign:${taskId}/${personKey}`;

/**
 * T10 Done in Assign mode (ux-spec 12.5, F2). People with a personId are written at once (works
 * offline: a plain Firestore write). Numbers not on the server yet need `ensureDormantPerson`, so
 * each is queued: offline it stays pending (clock badge, "Adds when you're online") and when the
 * phone is online it is created and added to the task as it is then, with its project
 * membership when "Also add to project" was on.
 */
export function assignPicked(
  task: TaskDoc,
  memberIds: readonly string[],
  result: AssignPickedResult,
  deps: AssignPickedDeps,
): void {
  const queue = deps.queue ?? runMemberCall;
  const members = new Set(memberIds);
  const addedKeys = new Set(result.added.map((p) => p.key));
  const known = result.selected.filter(
    (p): p is PickedPerson & { personId: string } => !!p.personId && !!p.state,
  );
  const unknown = result.selected.filter((p) => !(p.personId && p.state) && p.phoneE164);

  deps.setAssignees(
    task,
    known.map((p) => p.personId),
    {
      addToProject: result.alsoAddToProject
        ? known
            .filter((p) => addedKeys.has(p.key) && !members.has(p.personId))
            .map((p) => ({ personId: p.personId, state: p.state ?? 'active' }))
        : [],
    },
  );

  for (const p of unknown) {
    queue(
      {
        key: assignOpKey(task.id, p.key),
        projectId: task.projectId,
        personId: p.key,
        name: p.name,
        taskId: task.id,
      },
      async () => {
        const [resolved] = await deps.resolve([p]);
        if (!resolved) return;
        const latest = (await deps.latestTask()) ?? task;
        if (latest.deletedAt) return;
        const ids = latest.assigneeIds ?? [];
        const addToProject =
          result.alsoAddToProject && !members.has(resolved.personId)
            ? [{ personId: resolved.personId, state: resolved.state }]
            : [];
        if (ids.includes(resolved.personId) && addToProject.length === 0) return;
        deps.setAssignees(
          latest,
          ids.includes(resolved.personId) ? ids : [...ids, resolved.personId],
          { addToProject },
        );
      },
    );
  }
}
