import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import {
  COL,
  DEFAULT_ASSIGNEE_CREATOR,
  fieldOptions,
  liveFieldDef,
  MIRROR_PROJECT_FIELDS,
} from '@karyavali/shared';
import { projectGoing } from '../account/service';
import type { Actor } from '../audit/diff';
import { db } from '../lib/admin';
import { retried, Steps, untilSettled } from '../lib/events';
import { fallbackColumn, planProjectChanges, projectInfo } from '../tasks/integrity';
import { moveTasksOutOfColumn, removeTagFromTasks, retypeColumnTasks } from '../tasks/service';
import { writeProjectAuditEvents } from '../audit/service';
import { syncOwnerApprover } from '../approval/account';
import { APPROVER_FIELDS, settleApprover, settleWaitingFor } from '../approval/service';
import { syncMemberIds } from '../projects/service';
import { cardSourceChanged } from '../collab/plan';
import { refreshProjectCard } from '../collab/service';
import { valuesEqual } from '../lib/equality';
import { refreshMirrorsOfProject } from '../mirrors/service';
import { writeProjectTaskAccess } from '../presence/service';
import {
  clearFieldValues,
  defsOf,
  fieldDefAuditDrafts,
  planFieldDefChanges,
  removedFieldRefs,
  type FieldDefChanges,
} from '../fields/service';
import { pauseRulesFor } from '../automation/service';

/**
 * Project settings writes that affect tasks:
 * - a deleted Status: its name is kept in `deletedColumns` (first, so task
 *   History can name it), then its tasks move to the target from
 *   `columnMoves` (or the fallback), attributed to the owner; `columnMoves`
 *   is cleared;
 * - a Status that changed type: its tasks get the new statusCategory;
 * - a deleted tag: kept in `deletedTags`, removed from every task.
 * M2: keeps projectCards/{projectId} in step (E13) and writes
 * `default_completion_changed` in the project History (E26); KD-41
 * `default_assignee_changed` too.
 * M3: members changed → presence access lists of every task (E55) and the
 * access of Linked tasks of its tasks (A46); name, colour, key, archived or
 * Statuses changed → those Linked tasks refresh (E49).
 * M4: custom field definitions: project History, the type backstop, values
 * cleared from every task when a field or option is deleted (History per
 * task, bulk origin); rules that use a deleted status, tag, field or option
 * pause (E66, E75).
 * KD-48: History says what the event changed; everything else follows the project as it is now,
 * so an event that comes twice or late does not undo a newer change.
 */
export const onProjectWrite = onDocumentWritten(
  { document: 'projects/{projectId}', retry: true },
  retried('onProjectWrite', async (event) => {
    const { projectId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    if (before && after && !changesSettings(before, after)) return;
    const firestore = db();
    const steps = new Steps({ projectId, eventId: event.id });
    await steps.run('card', async () => {
      if (cardSourceChanged(before, after)) await refreshProjectCard(firestore, projectId);
    });
    const now = (await firestore.collection(COL.projects).doc(projectId).get()).data();
    if (!after || !now || projectGoing(now)) {
      steps.finish();
      return;
    }

    const membersChanged = !valuesEqual(before?.memberIds ?? null, after.memberIds ?? null);
    await steps.run('presence', async () => {
      if (!membersChanged) return;
      await withCurrent(projectId, ['memberIds'], async (project) => {
        const memberIds = Array.isArray(project.memberIds) ? (project.memberIds as string[]) : [];
        const n = await writeProjectTaskAccess(firestore, projectId, memberIds);
        logger.debug('task access lists', { projectId, n });
      });
    });
    if (!before) {
      // KD-94: however it was made (the app, a template, an import), its Owner's account counts.
      await steps.run('approver', () => syncOwnerApprover(firestore, projectId, true));
      steps.finish();
      return;
    }

    await steps.run('linked tasks', async () => {
      if (!membersChanged && !MIRROR_PROJECT_FIELDS.some((f) => !valuesEqual(before[f], after[f])))
        return;
      await withCurrent(projectId, [...MIRROR_PROJECT_FIELDS, 'memberIds'], async (project) => {
        const n = await refreshMirrorsOfProject(firestore, projectId, project, event.id, true);
        if (n) logger.debug('linked tasks refreshed', { projectId, n });
      });
    });
    await steps.run('history', async () => {
      if (before.defaultCompletionMode !== after.defaultCompletionMode)
        await writeProjectAuditEvents(firestore, projectId, event.id, byOf(after), [
          {
            type: 'default_completion_changed',
            field: 'defaultCompletionMode',
            old: before.defaultCompletionMode ?? null,
            new: after.defaultCompletionMode ?? null,
            meta: null,
          },
        ]);
      await writeDefaultAssigneeEvent(event.id, projectId, before, after);
      await writeApproverEvent(event.id, projectId, before, after);
    });
    await steps.run('approver', async () => {
      // The first note of who can't approve is no change: `syncMemberIds` writes one that is after it.
      const listed = before.cannotApprove
        ? {}
        : { cannotApprove: (after.cannotApprove ?? null) as string[] | null };
      const was: Doc = { ...before, ...listed };
      const changed = APPROVER_FIELDS.filter((f) => !valuesEqual(was[f] ?? null, after[f] ?? null));
      if (!changed.length) {
        // KD-91: only the first note, but `waitingFor` was written without it.
        if (!before.cannotApprove && after.cannotApprove)
          await settleWaitingFor(firestore, projectId);
        return;
      }
      // Behind the project's own choice the account's makes no difference.
      if (changed.every((f) => f === 'ownerApprover' && before.approver)) return;
      const fromAccount =
        changed.includes('ownerApprover') &&
        !changed.includes('ownerId') &&
        !changed.includes('approver');
      const chosen = !valuesEqual(before.approver ?? null, after.approver ?? null);
      // Named, here or on the account: note who can't approve, before anyone is asked.
      if (chosen || changed.includes('ownerApprover')) await syncMemberIds(firestore, projectId);
      const project = (await firestore.collection(COL.projects).doc(projectId).get()).data();
      if (!project) return;
      await settleApprover(firestore, {
        eventId: event.id,
        projectId,
        before: was,
        after: {
          ...after,
          cannotApprove: (after.cannotApprove ?? project.cannotApprove) as unknown,
        },
        project,
        // Who changed their account signs the copy too; the server's own changes have no name.
        actorId: chosen || fromAccount ? byOf(after).actorId : null,
        fromAccount,
      });
    });
    const change = { eventId: event.id, projectId, before, after, now };
    await handleFieldDefs(steps, change);
    await handleColumnsAndTags(steps, change);
    steps.finish();
  }),
);

type Doc = Record<string, unknown>;

/** One project write, and the project as it is now. */
interface ProjectChange {
  eventId: string;
  projectId: string;
  before: Doc;
  after: Doc;
  now: Doc;
}

/** Written with every new task or rule: nothing here depends on them. */
const COUNTERS = ['nextNumber', 'activeRuleCount', 'rulesVersion', 'updatedAt', 'lastModifiedBy'];

function changesSettings(before: Doc, after: Doc): boolean {
  return Object.keys({ ...before, ...after }).some(
    (k) => !COUNTERS.includes(k) && !valuesEqual(before[k], after[k]),
  );
}

function byOf(after: Doc): Actor {
  const by = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
  return { actorId: by, actorKind: by ? 'user' : 'system' };
}

/**
 * Do `work` with the project as it is now, and again when one of these fields changed meanwhile:
 * of two runs at once, the one with the older project may be the last to write.
 */
async function withCurrent(
  projectId: string,
  fields: readonly string[],
  work: (project: Doc) => Promise<void>,
): Promise<void> {
  let used: Doc | null = null;
  await untilSettled(async () => {
    const project = (await db().collection(COL.projects).doc(projectId).get()).data();
    const last = used;
    if (!project || (last && fields.every((f) => valuesEqual(last[f], project[f])))) return false;
    used = project;
    await work(project);
    return true;
  });
}

/** Deleted Statuses and tags, and Statuses that changed type. What is back since is left alone. */
async function handleColumnsAndTags(steps: Steps, change: ProjectChange): Promise<void> {
  const { eventId, projectId, before, after, now } = change;
  const firestore = db();
  const plan = planProjectChanges(before, after, FieldValue.delete());
  const { columns, deletedColumns } = projectInfo(now);
  const columnNow = (id: string) => columns.find((c) => c.id === id);
  const removed = plan.removed.filter((r) => !columnNow(r.id));
  const removedTags = plan.removedTags.filter((t) => !(t.id in ((now.tags ?? {}) as Doc)));
  const retyped = plan.retyped.flatMap((c) => columnNow(c.id) ?? []);

  // M4: rules that use a deleted status or tag pause first (12B.7 failures).
  await steps.run('rules', () =>
    pauseRulesFor(
      firestore,
      projectId,
      {
        columns: removed.map((r) => ({ id: r.id, name: r.name })),
        tags: removedTags.map((t) => ({ id: t.id, name: t.name })),
      },
      eventId,
    ),
  );
  await steps.run('statuses and tags', async () => {
    const back = [
      ...plan.removed.filter((r) => !removed.includes(r)).map((r) => `deletedColumns.${r.id}`),
      ...plan.removedTags.filter((t) => !removedTags.includes(t)).map((t) => `deletedTags.${t.id}`),
    ];
    const update = Object.fromEntries(
      Object.entries(plan.projectUpdate ?? {}).filter(([k]) => !back.includes(k)),
    );
    // The names first: History of the tasks below shows them.
    if (Object.keys(update).length)
      await firestore.collection(COL.projects).doc(projectId).update(update);
    const actorId = byOf(after).actorId ?? '';
    for (const { id: columnId, movedTo } of removed) {
      // That one deleted since too: where its own tasks went.
      const target =
        columnNow(movedTo.id) ??
        fallbackColumn(columns, deletedColumns[movedTo.id]?.movedTo, movedTo.category);
      if (!target) continue;
      const n = await moveTasksOutOfColumn(
        firestore,
        projectId,
        columnId,
        target,
        actorId,
        eventId,
      );
      logger.info('status deleted', { projectId, columnId, movedTo: target.id, tasks: n });
    }
    for (const col of retyped) await retypeColumnTasks(firestore, projectId, col, eventId);
    for (const t of removedTags)
      await removeTagFromTasks(firestore, projectId, t.id, actorId, eventId);
  });
}

/**
 * KD-41: the Owner changed the Default assignee → project History. Not when syncMemberIds
 * cleared it because that person left (their "left" / "removed" entry says so).
 */
async function writeDefaultAssigneeEvent(
  eventId: string,
  projectId: string,
  before: Doc,
  after: Doc,
): Promise<void> {
  const old = (before.defaultAssignee as string | null | undefined) ?? null;
  const next = (after.defaultAssignee as string | null | undefined) ?? null;
  if (old === next) return;
  const members = Array.isArray(after.memberIds) ? (after.memberIds as string[]) : [];
  if (next === null && old !== null && old !== DEFAULT_ASSIGNEE_CREATOR && !members.includes(old))
    return;
  await writeProjectAuditEvents(db(), projectId, `${eventId}_assignee`, byOf(after), [
    { type: 'default_assignee_changed', field: 'defaultAssignee', old, new: next, meta: null },
  ]);
}

/**
 * KD-94: the Owner chose another approver, here or on their account → project History. Not when the
 * Owner took the place of someone who deleted their account (their "left" entry says so).
 */
async function writeApproverEvent(
  eventId: string,
  projectId: string,
  before: Doc,
  after: Doc,
): Promise<void> {
  const old = (before.approver as string | null | undefined) ?? null;
  const next = (after.approver as string | null | undefined) ?? null;
  const was = (before.ownerApprover as string | null | undefined) ?? null;
  const is = (after.ownerApprover as string | null | undefined) ?? null;
  // From the Owner's account, also when the project got another Owner.
  if (!old && !next && was !== is)
    await writeProjectAuditEvents(db(), projectId, `${eventId}_approver`, byOf(after), [
      { type: 'approver_changed', field: 'approver', old: was, new: is, meta: { account: true } },
    ]);
  if (old === next || valuesEqual(before.updatedAt, after.updatedAt)) return;
  await writeProjectAuditEvents(db(), projectId, `${eventId}_approver`, byOf(after), [
    { type: 'approver_changed', field: 'approver', old, new: next, meta: null },
  ]);
}

/** M4 custom field definition changes (E63, E66). What is back since keeps its values. */
async function handleFieldDefs(steps: Steps, change: ProjectChange): Promise<void> {
  const { eventId, projectId, before, after, now } = change;
  if (valuesEqual(before.fieldDefs ?? null, after.fieldDefs ?? null)) return;
  const firestore = db();
  const changes = planFieldDefChanges(before, after);
  await steps.run('field types', async () => {
    // The rules make every person sign their write. The one below is not signed, so that its own
    // event does not set the type back again.
    if (!changes.typeReverts.length || !byOf(after).actorId) return;
    const ref = firestore.collection(COL.projects).doc(projectId);
    await firestore.runTransaction(async (tx) => {
      const defs = defsOf((await tx.get(ref)).data());
      const update: Doc = {};
      for (const r of changes.typeReverts)
        if (defs[r.id] && defs[r.id]?.type !== r.type) update[`fieldDefs.${r.id}.type`] = r.type;
      if (Object.keys(update).length)
        tx.update(ref, { ...update, lastModifiedBy: FieldValue.delete() });
    });
    logger.warn('field type change reverted', {
      projectId,
      fields: changes.typeReverts.map((r) => r.id),
    });
  });
  await steps.run('field history', () =>
    writeProjectAuditEvents(
      firestore,
      projectId,
      `${eventId}_fields`,
      byOf(after),
      fieldDefAuditDrafts(changes),
    ),
  );

  const defs = defsOf(now);
  const gone: FieldDefChanges = {
    ...changes,
    deleted: changes.deleted.filter((f) => !liveFieldDef(defs, f.id)),
    optionsDeleted: changes.optionsDeleted.filter(
      (o) => !fieldOptions(liveFieldDef(defs, o.fieldId)).some((x) => x.id === o.option.id),
    ),
  };
  await steps.run('field rules', () =>
    pauseRulesFor(firestore, projectId, removedFieldRefs(gone), `${eventId}_fields`),
  );
  await steps.run('field values', async () => {
    const info = { projectId, actorId: byOf(after).actorId, eventKey: eventId };
    for (const f of gone.deleted) {
      const n = await clearFieldValues(firestore, { ...info, fieldId: f.id, def: f.def });
      logger.info('field deleted', { projectId, fieldId: f.id, tasks: n });
    }
    for (const { fieldId, option } of gone.optionsDeleted) {
      const def = defsOf(after)[fieldId];
      if (!def) continue;
      const n = await clearFieldValues(firestore, { ...info, fieldId, def, option });
      logger.info('field option deleted', { projectId, fieldId, tasks: n });
    }
  });
}
