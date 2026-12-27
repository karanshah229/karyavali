/**
 * M4 automation rules on the server (ux-spec 12B.7–12B.10, E71–E76):
 * evaluation inside onTaskWrite, recent runs, pausing on
 * removed references, the rule count gate and project History for rules.
 * Decisions are pure in packages/shared automation.ts; this file does I/O.
 */
import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  computeResponsibleIds,
  conditionsMatch,
  isRuleActive,
  localTodayKey,
  pauseReasonFor,
  planRuleActions,
  resolvePrefs,
  RULE_LIMITS,
  ruleCauseStatusName,
  ruleCauseType,
  ruleEventsOf,
  ruleTaskEligible,
  ruleWriteStamp,
  shortTaskId,
  triggerMatches,
  writeOriginOf,
  type Column,
  type FieldDef,
  type RemovedReferences,
  type RuleChange,
  type RuleDoc,
  type RulePausedReason,
  type ServerWriteStamp,
} from '@karyavali/shared';
import { writeProjectAuditEvents } from '../audit/service';
import { isRetryable } from '../lib/events';
import { deliver, publicNames, safeId, throwIfUndelivered } from '../notify/service';
import { approvalOf } from '../approval/plan';
import { projectInfo } from '../tasks/integrity';

type Doc = Record<string, unknown>;
interface LoadedRule {
  id: string;
  doc: RuleDoc;
}

const rulesCol = (db: Firestore, projectId: string) =>
  db.collection(COL.projects).doc(projectId).collection(COL.rules);
const tasksCol = (db: Firestore, projectId: string) =>
  db.collection(COL.projects).doc(projectId).collection(COL.tasks);

// ---------------------------------------------------------------- caches

const RULE_CACHE = new Map<string, { version: string; rules: LoadedRule[] }>();
const TZ_CACHE = new Map<string, { tz: string; at: number }>();
const TZ_TTL_MS = 60_000;
const TRIMMED_AT = new Map<string, number>();
const TRIM_EVERY_MS = 600_000;

/** The project's rules in run order, cached per instance until `rulesVersion` changes (E73). */
export async function loadRules(
  db: Firestore,
  projectId: string,
  version: string,
): Promise<LoadedRule[]> {
  const hit = RULE_CACHE.get(projectId);
  if (hit && hit.version === version) return hit.rules;
  const snap = await rulesCol(db, projectId).orderBy('order').get();
  const rules = snap.docs.map((d) => ({ id: d.id, doc: d.data() as RuleDoc }));
  RULE_CACHE.set(projectId, { version, rules });
  return rules;
}

/** Test hook. */
export function clearRuleCache(): void {
  RULE_CACHE.clear();
  TZ_CACHE.clear();
  TRIMMED_AT.clear();
}

async function ownerTimeZone(db: Firestore, ownerId: string): Promise<string> {
  const hit = TZ_CACHE.get(ownerId);
  if (hit && Date.now() - hit.at < TZ_TTL_MS) return hit.tz;
  const prefs = await db
    .collection(COL.people)
    .doc(ownerId)
    .collection(COL.prefs)
    .doc('main')
    .get();
  const tz = resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  TZ_CACHE.set(ownerId, { tz, at: Date.now() });
  return tz;
}

// ---------------------------------------------------------------- evaluation

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];

/** Firestore update for a rule's change (one write per rule). */
export function ruleChangeToUpdate(change: RuleChange, stamp: ServerWriteStamp): DocumentData {
  const u: DocumentData = { serverWrite: stamp, updatedAt: FieldValue.serverTimestamp() };
  if (change.columnId !== undefined) {
    u.columnId = change.columnId;
    u.statusCategory = change.statusCategory;
  }
  if (change.clearCompletion) u['completion.doneBy'] = {};
  if (change.priority !== undefined) u.priority = change.priority;
  if (change.tagIds !== undefined) u.tagIds = change.tagIds;
  if (change.assigneeIds !== undefined) u.assigneeIds = change.assigneeIds;
  if (change.dueAtMs !== undefined) {
    u.dueAt = change.dueAtMs === null ? null : Timestamp.fromMillis(change.dueAtMs);
    u.dueHasTime = change.dueHasTime === true;
    u.dueDate = change.dueDate ?? null;
  }
  for (const [id, v] of Object.entries(change.setFields ?? {})) u[`fields.${id}`] = v;
  for (const id of change.clearFields ?? []) u[`fields.${id}`] = FieldValue.delete();
  if (change.archived) u.archived = true;
  return u;
}

/** gRPC status of a `create` on a document that exists. */
const ALREADY_EXISTS = 6;

function hasChange(change: RuleChange): boolean {
  return Object.keys(change).length > 0;
}

interface RunContext {
  db: Firestore;
  projectId: string;
  project: Doc;
  columns: Column[];
  eventId: string;
  causeActorId: string | null;
  timeZone: string;
  todayKey: string;
  names: Map<string, string>;
}

/**
 * One rule on one task: conditions on the task as earlier rules left it,
 * one task write (stamped) together with the run record. Returns the task as
 * this rule leaves it. Idempotent per (trigger event, rule, task): the record
 * is created, never replaced, so of two deliveries only one writes. The rule
 * itself is not written: hundreds of runs at once would get in each other's way.
 */
async function runOneRule(
  rc: RunContext,
  rule: LoadedRule,
  taskId: string,
  current: Doc,
  causeType: string,
  causeStatusName: string | null = null,
): Promise<Doc> {
  const { db, projectId } = rc;
  const ctx = {
    columns: rc.columns,
    tags: (rc.project.tags ?? {}) as Record<string, { name: string }>,
    fieldDefs: (rc.project.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>,
    ...approvalOf(rc.project),
    memberIds: strings(rc.project.memberIds),
  };
  if (
    !conditionsMatch(rule.doc.conditions ?? [], current, {
      ...ctx,
      causeActorId: rc.causeActorId,
    })
  )
    return current;
  const runId = safeId(`${rc.eventId}_${rule.id}_${taskId}`).slice(0, 200);
  const ruleRef = rulesCol(db, projectId).doc(rule.id);
  const runRef = ruleRef.collection(COL.runs).doc(runId);
  const alreadyRan = async () =>
    (await tasksCol(db, projectId).doc(taskId).get()).data() ?? current;
  const [ruleSnap, runSnap] = await db.getAll(ruleRef, runRef);
  if (runSnap?.exists) return alreadyRan();
  // The rule may have been paused or turned off meanwhile.
  const latest = ruleSnap?.data() as RuleDoc | undefined;
  if (!latest || !isRuleActive(latest)) return current;

  const key = typeof rc.project.key === 'string' ? rc.project.key : '';
  const shortId = shortTaskId(key, typeof current.number === 'number' ? current.number : null);
  const title = typeof current.title === 'string' ? current.title : '';
  const eligible = ruleTaskEligible(current);
  const plan = eligible
    ? planRuleActions(rule.doc.actions ?? [], current, {
        ...ctx,
        causeActorId: rc.causeActorId,
        todayKey: rc.todayKey,
        timeZone: rc.timeZone,
        personName: (id) => rc.names.get(id) ?? null,
      })
    : null;
  const applied = plan?.applied ?? [];
  const skipped = plan
    ? plan.skipped
    : (rule.doc.actions ?? []).map((a) => ({ kind: a.kind, reason: 'task_gone' as const }));
  const batch = db.batch();
  let next = current;
  if (plan && hasChange(plan.change)) {
    const stamp = ruleWriteStamp({
      ruleId: rule.id,
      runId,
      ruleName: rule.doc.name,
      causeActorId: rc.causeActorId,
      causeEventId: rc.eventId,
      causeType,
      causeStatusName,
    });
    const update = ruleChangeToUpdate(plan.change, stamp);
    if (plan.change.assigneeIds)
      update.responsibleIds = computeResponsibleIds(
        plan.change.assigneeIds,
        typeof current.creatorId === 'string' ? current.creatorId : null,
      );
    batch.update(tasksCol(db, projectId).doc(taskId), update);
    next = { ...current, ...(plan.next as Doc), serverWrite: stamp };
  }
  batch.create(runRef, {
    at: FieldValue.serverTimestamp(),
    taskId,
    shortId,
    title,
    outcome: applied.length ? 'done' : 'skipped',
    applied,
    skipped,
    skipReason: applied.length ? null : (skipped[0]?.reason ?? null),
  });
  // Its subtasks first: the run record is what stops a repeated event from coming here.
  if (plan?.change.archived)
    await archiveSubtree(db, projectId, taskId, runId, rule, rc, causeType, causeStatusName);
  try {
    await batch.commit();
  } catch (err) {
    // Another delivery of the same event got there first: nothing of this batch was written.
    if ((err as { code?: unknown }).code === ALREADY_EXISTS) return alreadyRan();
    throw err;
  }

  await trimRuns(db, projectId, rule.id).catch((err: unknown) => {
    logger.warn('trim runs failed', { projectId, ruleId: rule.id, error: String(err) });
  });
  return next;
}

/** "Archive the task": its live subtasks are archived too, as by hand (12B.7). */
async function archiveSubtree(
  db: Firestore,
  projectId: string,
  taskId: string,
  runId: string,
  rule: LoadedRule,
  rc: RunContext,
  causeType: string,
  causeStatusName: string | null,
): Promise<void> {
  const snap = await tasksCol(db, projectId).where('ancestorIds', 'array-contains', taskId).get();
  const docs = snap.docs.filter((d) => d.get('deletedAt') == null && d.get('archived') !== true);
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + 400))
      batch.update(d.ref, {
        archived: true,
        updatedAt: FieldValue.serverTimestamp(),
        serverWrite: ruleWriteStamp({
          ruleId: rule.id,
          runId: `${runId}_${d.id}`.slice(0, 300),
          ruleName: rule.doc.name,
          causeActorId: rc.causeActorId,
          causeEventId: rc.eventId,
          causeType,
          causeStatusName,
        }),
      });
    await batch.commit();
  }
}

/**
 * Delete run records older than a day, except the newest RULE_LIMITS.keptRuns
 * of them (E72). Younger ones stay however many there are: they are what stops
 * a repeated delivery. At most once per rule in 10 minutes per instance, so a
 * change of many tasks does not pay for this on every run.
 */
async function trimRuns(db: Firestore, projectId: string, ruleId: string): Promise<void> {
  const key = `${projectId}/${ruleId}`;
  const nowMs = Date.now();
  if (nowMs - (TRIMMED_AT.get(key) ?? 0) < TRIM_EVERY_MS) return;
  TRIMMED_AT.set(key, nowMs);
  const old = await rulesCol(db, projectId)
    .doc(ruleId)
    .collection(COL.runs)
    .where('at', '<', Timestamp.fromMillis(nowMs - RULE_LIMITS.runRecordMs))
    .orderBy('at', 'desc')
    .offset(RULE_LIMITS.keptRuns)
    .limit(400)
    .get();
  if (old.empty) return;
  const batch = db.batch();
  for (const d of old.docs) batch.delete(d.ref);
  await batch.commit();
}

const columnCategory = (columns: readonly Column[], id: unknown, fallback: unknown) =>
  columns.find((c) => c.id === id)?.category ?? fallback;

/**
 * Rules for one task write (inside onTaskWrite, after History and the
 * task's own fixes). Only a person's change to a live task of an unarchived
 * project with active rules gets here; everything else returns 0 at once.
 * Returns the number of rule runs.
 */
export async function runRulesForWrite(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    before: Doc | null;
    after: Doc | null;
    project: Doc | null;
  },
): Promise<number> {
  const { before, after, project, projectId, taskId } = input;
  if (!after || !project) return 0;
  if (project.archived === true) return 0;
  if (typeof project.activeRuleCount !== 'number' || project.activeRuleCount <= 0) return 0;
  if (writeOriginOf(before, after) !== 'person') return 0;
  if (!ruleTaskEligible(after)) return 0;
  const version = typeof project.rulesVersion === 'number' ? String(project.rulesVersion) : '0';
  const rules = (await loadRules(db, projectId, version)).filter((r) => isRuleActive(r.doc));
  if (rules.length === 0) return 0;
  const columns = projectInfo(project).columns;
  const events = ruleEventsOf(before, after, columns);
  const matching = rules.filter((r) => triggerMatches(r.doc.trigger, events));
  const parentId = typeof after.parentId === 'string' && after.parentId ? after.parentId : null;
  const subRules =
    events.completed && parentId
      ? rules.filter((r) => r.doc.trigger?.type === 'subtasks_done')
      : [];
  if (matching.length === 0 && subRules.length === 0) return 0;

  const ownerId = typeof project.ownerId === 'string' ? project.ownerId : '';
  const timeZone = await ownerTimeZone(db, ownerId);
  const causeActorId = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
  const memberIds = strings(project.memberIds);
  const rc: RunContext = {
    db,
    projectId,
    project,
    columns,
    eventId: input.eventId,
    causeActorId,
    timeZone,
    todayKey: localTodayKey(Date.now(), timeZone),
    names: await publicNames(db, [...memberIds, ...(causeActorId ? [causeActorId] : [])]),
  };
  let runs = 0;
  if (matching.length) {
    let current = (await tasksCol(db, projectId).doc(taskId).get()).data() ?? null;
    for (const rule of matching) {
      if (!current) break;
      current = await runOneRule(
        rc,
        rule,
        taskId,
        current,
        ruleCauseType(rule.doc.trigger),
        ruleCauseStatusName(rule.doc.trigger, columns),
      );
      runs++;
    }
  }
  if (subRules.length && parentId) {
    const parentRef = tasksCol(db, projectId).doc(parentId);
    let parent = (await parentRef.get()).data() ?? null;
    const parentDone =
      parent && columnCategory(columns, parent.columnId, parent.statusCategory) === 'done';
    if (parent && !parentDone && ruleTaskEligible(parent)) {
      const subs = await tasksCol(db, projectId)
        .where('parentId', '==', parentId)
        .where('deletedAt', '==', null)
        .get();
      const all =
        subs.docs.length > 0 &&
        subs.docs.every(
          (d) => columnCategory(columns, d.get('columnId'), d.get('statusCategory')) === 'done',
        );
      if (all)
        for (const rule of subRules) {
          if (!parent) break;
          parent = await runOneRule(rc, rule, parentId, parent, 'subtasks_done');
          runs++;
        }
    }
  }
  if (runs) logger.debug('rules ran', { projectId, taskId, runs });
  return runs;
}

// ---------------------------------------------------------------- pausing

/** Inbox row (no push) to the Owner and a project History entry when a rule pauses (E75). */
export async function notifyRulePaused(
  db: Firestore,
  input: {
    projectId: string;
    project: Doc | null;
    ruleId: string;
    ruleName: string;
    reason: RulePausedReason;
    eventKey: string;
  },
): Promise<void> {
  await writeProjectAuditEvents(
    db,
    input.projectId,
    safeId(input.eventKey),
    { actorId: null, actorKind: 'system' },
    [
      {
        type: 'rule_paused',
        field: 'rules',
        old: null,
        new: input.ruleId,
        meta: {
          ruleId: input.ruleId,
          ruleName: input.ruleName,
          code: input.reason.code,
          label: input.reason.label,
        },
      },
    ],
  );
  // Template rules that need a person start paused without an Inbox row (A95).
  if (input.reason.code === 'needs_person') return;
  const ownerId = typeof input.project?.ownerId === 'string' ? input.project.ownerId : null;
  if (!ownerId) return;
  const told = await deliver(
    db,
    [
      {
        type: 'rule_paused',
        recipientId: ownerId,
        actorId: null,
        projectId: input.projectId,
        taskId: null,
        meta: {
          projectName: typeof input.project?.name === 'string' ? input.project.name : null,
          ruleId: input.ruleId,
          ruleName: input.ruleName,
          pausedCode: input.reason.code,
          pausedLabel: input.reason.label,
        },
      },
    ],
    { eventKey: input.eventKey },
  );
  throwIfUndelivered(told);
}

/**
 * Pause every rule of the project that uses something just removed (a
 * status, tag, field, option or person). Returns the number paused.
 */
export async function pauseRulesFor(
  db: Firestore,
  projectId: string,
  removed: RemovedReferences,
  eventKey: string,
): Promise<number> {
  const empty =
    !removed.columns?.length &&
    !removed.tags?.length &&
    !removed.fields?.length &&
    !removed.options?.length &&
    !removed.people?.length;
  if (empty) return 0;
  const snap = await rulesCol(db, projectId).get();
  if (snap.empty) return 0;
  const project = (await db.collection(COL.projects).doc(projectId).get()).data() ?? null;
  let n = 0;
  for (const d of snap.docs) {
    const rule = d.data() as RuleDoc;
    const reason = pauseReasonFor(rule, removed);
    if (!reason) continue;
    if (
      rule.state === 'paused' &&
      rule.pausedReason?.code === reason.code &&
      rule.pausedReason.label === reason.label
    )
      continue;
    // Told first (once per event): after a stop here the repeated event still finds it to do.
    await notifyRulePaused(db, {
      projectId,
      project,
      ruleId: d.id,
      ruleName: rule.name,
      reason,
      eventKey: `${eventKey}_pause_${d.id}`,
    }).catch((err: unknown) => {
      if (isRetryable(err)) throw err;
      logger.error('rule pause not told', { projectId, ruleId: d.id, error: String(err) });
    });
    await d.ref.update({ state: 'paused', pausedReason: reason });
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- rule writes

/** Written on every run before KD-56; still on old rules. */
const SERVER_RULE_KEYS = ['runWindow', 'lastRunAt'];
const CONTENT_KEYS = ['name', 'trigger', 'conditions', 'actions'];

function changed(before: Doc, after: Doc): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null),
  );
}

/**
 * onRuleWrite: keep `activeRuleCount` / `rulesVersion` on the project (the
 * onTaskWrite gate and cache key), enforce the 10-rule backstop, and write
 * project History for the Owner's rule changes (J13 "Fields and rules").
 */
export async function handleRuleWrite(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    ruleId: string;
    before: Doc | null;
    after: Doc | null;
  },
): Promise<void> {
  const { before, after, projectId, ruleId } = input;
  if (before && after) {
    const keys = changed(before, after);
    if (keys.length === 0 || keys.every((k) => SERVER_RULE_KEYS.includes(k))) return;
  }
  const projectRef = db.collection(COL.projects).doc(projectId);
  const all = await rulesCol(db, projectId).get();
  if (!before && after && all.size > RULE_LIMITS.maxRules) {
    const newest = [...all.docs].sort(
      (a, b) => (b.createTime?.toMillis() ?? 0) - (a.createTime?.toMillis() ?? 0),
    )[0];
    if (newest?.id === ruleId) {
      logger.warn('rule over the limit removed', { projectId, ruleId });
      await newest.ref.delete();
      return;
    }
  }
  const active = all.docs.filter((d) => isRuleActive(d.data() as RuleDoc)).length;
  const project = await projectRef.get();
  // KD-36: a project an account deletion is deleting gets no counts or History.
  if (!project.exists || project.get('deletingAt') != null) return;
  await projectRef.update({ activeRuleCount: active, rulesVersion: FieldValue.increment(1) });

  // History for the Owner's own changes (server pauses write their own entry).
  const clientWrite =
    !before || !after || JSON.stringify(before.updatedAt) !== JSON.stringify(after.updatedAt);
  if (!clientWrite) return;
  const ruleName = text((after ?? before)?.name);
  const by = (after ?? before)?.lastModifiedBy;
  const actorId = after
    ? typeof by === 'string'
      ? by
      : null
    : typeof project.get('ownerId') === 'string'
      ? (project.get('ownerId') as string)
      : null;
  let type:
    'rule_added' | 'rule_deleted' | 'rule_enabled' | 'rule_disabled' | 'rule_changed' | null = null;
  if (!before) type = 'rule_added';
  else if (!after) type = 'rule_deleted';
  else {
    const keys = changed(before, after);
    if (keys.some((k) => CONTENT_KEYS.includes(k))) type = 'rule_changed';
    else if (before.enabled !== true && after.enabled === true) type = 'rule_enabled';
    else if (before.enabled === true && after.enabled !== true) type = 'rule_disabled';
    else if (before.state === 'paused' && after.state === 'active') type = 'rule_enabled';
  }
  if (!type) return;
  await writeProjectAuditEvents(
    db,
    projectId,
    input.eventId,
    { actorId, actorKind: actorId ? 'user' : 'system' },
    [{ type, field: 'rules', old: null, new: ruleId, meta: { ruleId, ruleName } }],
  );
}
