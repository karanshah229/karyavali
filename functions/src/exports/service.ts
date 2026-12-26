/**
 * M4 export (ux-spec 12B.13, E79, A85, A94): CSV (one project, or every
 * project as a .zip of CSVs) or Karyavali JSON (one file). Runs on the
 * server because comments and full History aren't on the phone.
 *
 * - Any role may export a project; "everything" = projects where the caller
 *   is Owner, Member or Viewer. Task-only tasks of others' projects, deleted
 *   tasks, Linked tasks and moved-away tombstones are never exported.
 * - Selected tasks (KD-64): exactly those, of any projects, for everyone who can
 *   see each of them (taskAccess); if one can't be seen or is gone, there is no
 *   file. Without rules, and to people outside the project only what its
 *   projectCard shows them.
 * - Names are profile names (the app rewrites the name columns with phone
 *   names before sharing); phone numbers never appear. JSON carries opaque
 *   person ids. Rules only when the caller owns the project.
 * - CSV text cells starting with = + - @ get a leading apostrophe.
 * - The file goes to `exports/{pid}/{exportId}.{ext}` with a 15-minute
 *   signed URL (null when signing isn't available: the owner reads the path
 *   with the Storage SDK). 10 per person per day, counted when the file is
 *   ready; a retry within 15 minutes reuses the file.
 */
import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  EXPORT_CSV_COLUMNS,
  EXPORT_LIMITS,
  exportFileName,
  fieldValueLabel,
  formatChecklistCell,
  isValidTimeZone,
  liveFieldDefs,
  localDayKey,
  resolvePrefs,
  shortTaskId,
  STATUS_TYPE_LABEL,
  toCsv,
  zonedHm,
  type Column,
  type ExportRecord,
  type ExportRequest,
  type ExportResult,
  type FieldDef,
  type KaryavaliExport,
  type KaryavaliExportProject,
  type KaryavaliExportTask,
  type StatusCategory,
  type TaskSource,
} from '@karyavali/shared';
import { projectsFor, seesTask } from '../jobs/rights';
import { storage } from '../lib/admin';
import { buildZip } from '../lib/zip';
import { publicNames } from '../notify/service';

export class ExportFailure extends Error {
  constructor(
    readonly code: 'daily_limit' | 'not_member' | 'not_found' | 'expired' | 'invalid' | 'no_access',
    message: string,
  ) {
    super(message);
  }
}

type Doc = Record<string, unknown>;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const msOf = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

/** Firestore values to JSON-safe values (Timestamps as ISO strings). */
export function jsonSafe(v: unknown): unknown {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(jsonSafe);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = jsonSafe(x);
    return out;
  }
  return v;
}

function iso(v: unknown): string | null {
  const ms = msOf(v);
  return ms === null ? null : new Date(ms).toISOString();
}

/** "2026-12-05 15:00" in the caller's zone. */
function localStamp(ms: number | null, tz: string): string {
  return ms === null ? '' : `${localDayKey(ms, tz)} ${zonedHm(ms, tz)}`;
}

interface LoadedProject {
  id: string;
  data: Doc;
  role: string | null;
  tasks: { id: string; data: Doc }[];
}

/** Live tasks of a project (no Linked tasks, tombstones or deleted ones). */
async function loadTasks(db: Firestore, projectId: string, includeArchived: boolean) {
  const snap = await db
    .collection(COL.projects)
    .doc(projectId)
    .collection(COL.tasks)
    .where('deletedAt', '==', null)
    .get();
  return snap.docs
    .map((d) => ({ id: d.id, data: d.data() }))
    .filter(
      (t) =>
        t.data.kind !== 'mirror' &&
        t.data.movedTo == null &&
        (includeArchived || t.data.archived !== true),
    );
}

const READ_CHUNK = 300;

/** The selected tasks by project, in the order given; refuses when one is not the caller's to see. */
async function loadSelected(
  db: Firestore,
  pid: string,
  wanted: readonly TaskSource[],
): Promise<LoadedProject[]> {
  const projects = await projectsFor(db, pid, [...new Set(wanted.map((t) => t.projectId))]);
  const loaded = new Map<string, LoadedProject>();
  for (let i = 0; i < wanted.length; i += READ_CHUNK) {
    const part = wanted.slice(i, i + READ_CHUNK);
    const snaps = await db.getAll(
      ...part.map((t) =>
        db.collection(COL.projects).doc(t.projectId).collection(COL.tasks).doc(t.taskId),
      ),
    );
    for (const [n, snap] of snaps.entries()) {
      const projectId = (part[n] as TaskSource).projectId;
      const project = projects.get(projectId);
      const data = snap.data();
      // The same answer for all: it doesn't tell which tasks exist.
      if (
        !project ||
        !data ||
        data.deletedAt != null ||
        data.movedTo != null ||
        data.kind === 'mirror' ||
        !seesTask(project.role, data, pid)
      )
        throw new ExportFailure('no_access', 'A selected task is gone or not yours to see');
      const known: LoadedProject = loaded.get(projectId) ?? {
        id: projectId,
        data: project.role ? project.data : { ...project.data, description: null },
        role: project.role,
        tasks: [],
      };
      known.tasks.push({ id: snap.id, data });
      loaded.set(projectId, known);
    }
  }
  return [...loaded.values()];
}

/** CSV rows of one project (12B.13 columns, then one per field). */
export function projectCsvRows(
  p: LoadedProject,
  names: Map<string, string>,
  tz: string,
): (string | number | null | { value: string; guard: false })[][] {
  const key = typeof p.data.key === 'string' ? p.data.key : '';
  const columns = (Array.isArray(p.data.columns) ? p.data.columns : []) as Column[];
  const deleted = (p.data.deletedColumns ?? {}) as Record<
    string,
    { name: string; category: StatusCategory }
  >;
  const tags = (p.data.tags ?? {}) as Record<string, { name: string }>;
  const defs = (p.data.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const fields = liveFieldDefs(defs);
  const byId = new Map(p.tasks.map((t) => [t.id, t.data]));
  const sid = (d: Doc | undefined) =>
    d ? shortTaskId(key, typeof d.number === 'number' ? d.number : null) : null;
  const raw = (s: string) => ({ value: s, guard: false as const });
  const rows: (string | number | null | { value: string; guard: false })[][] = [
    [...EXPORT_CSV_COLUMNS, ...fields.map(([, d]) => d.name)],
  ];
  for (const t of p.tasks) {
    const d = t.data;
    const col = columns.find((c) => c.id === d.columnId) ?? deleted[String(d.columnId)];
    const category = (col?.category ?? d.statusCategory) as StatusCategory | undefined;
    const due =
      d.dueHasTime === true
        ? localStamp(msOf(d.dueAt), tz)
        : typeof d.dueDate === 'string'
          ? d.dueDate
          : msOf(d.dueAt) !== null
            ? localDayKey(msOf(d.dueAt) as number, 'UTC')
            : '';
    const start =
      d.startHasTime === true
        ? localStamp(msOf(d.startAt), tz)
        : typeof d.startDate === 'string'
          ? d.startDate
          : msOf(d.startAt) !== null
            ? localDayKey(msOf(d.startAt) as number, 'UTC')
            : '';
    const parent = typeof d.parentId === 'string' ? byId.get(d.parentId) : undefined;
    const checklist = Array.isArray(d.checklist)
      ? formatChecklistCell(
          (d.checklist as { text?: unknown; done?: unknown }[]).map((c) => ({
            text: text(c.text),
            done: c.done === true,
          })),
        )
      : '';
    const values = (d.fields ?? {}) as Record<string, unknown>;
    rows.push([
      raw(sid(d) ?? ''),
      text(d.title),
      col?.name ?? '',
      raw(category ? STATUS_TYPE_LABEL[category] : ''),
      raw(
        typeof d.priority === 'string'
          ? `${d.priority.slice(0, 1).toUpperCase()}${d.priority.slice(1)}`
          : '',
      ),
      strings(d.tagIds)
        .map((id) => tags[id]?.name)
        .filter(Boolean)
        .join(', '),
      strings(d.assigneeIds)
        .map((id) => names.get(id) ?? '')
        .filter(Boolean)
        .join(', '),
      typeof d.creatorId === 'string' ? (names.get(d.creatorId) ?? '') : '',
      raw(due),
      raw(start),
      raw(sid(parent) ?? ''),
      checklist,
      typeof d.timeLoggedMinutes === 'number' ? d.timeLoggedMinutes : 0,
      typeof d.description === 'string' ? d.description : '',
      raw(localStamp(msOf(d.createdAt), tz)),
      raw(localStamp(msOf(d.updatedAt), tz)),
      raw(d.archived === true ? 'Yes' : 'No'),
      ...fields.map(([id, def]) => {
        const v = values[id];
        const label =
          v === undefined || v === null
            ? def.type === 'yesno'
              ? 'No'
              : ''
            : (fieldValueLabel(def, v) ?? '');
        return def.type === 'text' || def.type === 'select' ? label : raw(label);
      }),
    ]);
  }
  return rows;
}

const JSON_AT_ONCE = 25;

async function projectJson(
  db: Firestore,
  p: LoadedProject,
  opts: { includeActivity: boolean; includeRules: boolean },
): Promise<KaryavaliExportProject> {
  const d = p.data;
  const columns = (Array.isArray(d.columns) ? d.columns : []) as Column[];
  const defs = (d.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>;
  const key = typeof d.key === 'string' ? d.key : '';
  const ref = db.collection(COL.projects).doc(p.id);
  let rules: KaryavaliExportProject['rules'];
  if (opts.includeRules && p.role === 'owner') {
    const snap = await ref.collection(COL.rules).orderBy('order').get();
    rules = snap.docs.map((r) => {
      const x = r.data();
      return {
        name: String(x.name ?? ''),
        enabled: x.enabled === true,
        trigger: jsonSafe(x.trigger),
        conditions: (jsonSafe(x.conditions) as unknown[] | null) ?? [],
        actions: (jsonSafe(x.actions) as unknown[] | null) ?? [],
      };
    });
  }
  const taskJson = async (t: LoadedProject['tasks'][number]): Promise<KaryavaliExportTask> => {
    const x = t.data;
    const col = columns.find((c) => c.id === x.columnId);
    const taskRef = ref.collection(COL.tasks).doc(t.id);
    const [links, attachments, timeLogs] = await Promise.all([
      taskRef.collection(COL.links).where('deletedAt', '==', null).get(),
      taskRef.collection(COL.attachments).where('deletedAt', '==', null).get(),
      taskRef.collection(COL.timeLogs).where('deletedAt', '==', null).get(),
    ]);
    const task: KaryavaliExportTask = {
      id: t.id,
      shortId: shortTaskId(key, typeof x.number === 'number' ? x.number : null),
      title: text(x.title),
      description: typeof x.description === 'string' ? x.description : '',
      columnId: text(x.columnId),
      status: col?.name ?? null,
      statusType: (col?.category ?? x.statusCategory ?? null) as StatusCategory | null,
      priority: (x.priority ?? null) as KaryavaliExportTask['priority'],
      tagIds: strings(x.tagIds),
      assigneeIds: strings(x.assigneeIds),
      creatorId: typeof x.creatorId === 'string' ? x.creatorId : null,
      dueDate: typeof x.dueDate === 'string' ? x.dueDate : null,
      dueAt: x.dueHasTime === true ? iso(x.dueAt) : null,
      startDate: typeof x.startDate === 'string' ? x.startDate : null,
      startAt: x.startHasTime === true ? iso(x.startAt) : null,
      parentId: typeof x.parentId === 'string' ? x.parentId : null,
      checklist: Array.isArray(x.checklist)
        ? (x.checklist as { text?: unknown; done?: unknown }[]).map((c) => ({
            text: text(c.text),
            done: c.done === true,
          }))
        : [],
      fields: (x.fields ?? {}) as KaryavaliExportTask['fields'],
      timeLoggedMinutes: typeof x.timeLoggedMinutes === 'number' ? x.timeLoggedMinutes : 0,
      timeLogs: timeLogs.docs.map((l) => ({
        personId: String(l.get('personId') ?? ''),
        minutes: Number(l.get('minutes') ?? 0),
        workDate: String(l.get('workDate') ?? ''),
        note: (l.get('note') as string | null) ?? null,
      })),
      archived: x.archived === true,
      createdAt: iso(x.createdAt),
      updatedAt: iso(x.updatedAt),
      blockedBy: links.docs
        .filter((l) => l.get('type') === 'blocked_by')
        .map((l) => String(l.get('otherTaskId'))),
      relatesTo: links.docs
        .filter((l) => l.get('type') === 'relates_to')
        .map((l) => String(l.get('otherTaskId'))),
      attachments: attachments.docs.map((a) => String(a.get('name') ?? '')),
    };
    if (opts.includeActivity) {
      const [comments, audit] = await Promise.all([
        taskRef.collection(COL.comments).where('deletedAt', '==', null).get(),
        taskRef.collection(COL.audit).orderBy('at').get(),
      ]);
      task.comments = comments.docs.map((c) => ({
        authorId: String(c.get('authorId') ?? ''),
        body: String(c.get('body') ?? ''),
        createdAt: iso(c.get('createdAt')),
        parentCommentId: (c.get('parentCommentId') as string | null) ?? null,
      }));
      task.history = audit.docs.map((a) => {
        const h = a.data();
        return {
          at: iso(h.at),
          actorId: (h.actorId as string | null) ?? null,
          actorKind: String(h.actorKind ?? 'user'),
          type: String(h.type ?? ''),
          field: (h.field as string | null) ?? null,
          old: jsonSafe(h.old),
          new: jsonSafe(h.new),
          meta: jsonSafe(h.meta),
        };
      });
    }
    return task;
  };
  // Several at once: one by one, thousands of tasks would take longer than the function may.
  const tasks: KaryavaliExportTask[] = [];
  for (let i = 0; i < p.tasks.length; i += JSON_AT_ONCE)
    tasks.push(...(await Promise.all(p.tasks.slice(i, i + JSON_AT_ONCE).map(taskJson))));
  return {
    id: p.id,
    name: text(d.name),
    key,
    description: typeof d.description === 'string' ? d.description : null,
    color: typeof d.color === 'string' ? d.color : null,
    icon: typeof d.avatar === 'string' ? d.avatar : null,
    archived: d.archived === true,
    defaultCompletionMode: d.defaultCompletionMode === 'all' ? 'all' : 'any',
    columns: columns.map((c) => ({ id: c.id, name: c.name, category: c.category })),
    tags: (d.tags ?? {}) as KaryavaliExportProject['tags'],
    fields: liveFieldDefs(defs).map(([id, f]) => ({
      id,
      name: f.name,
      type: f.type,
      options: f.type === 'select' ? f.options : [],
    })),
    ...(rules ? { rules } : {}),
    tasks,
  };
}

/** Validate an ExportRequest from the client. */
export function parseExportRequest(data: unknown): ExportRequest {
  const d = (data ?? {}) as Partial<Record<keyof ExportRequest, unknown>>;
  const scope = d.scope === 'all' || d.scope === 'project' || d.scope === 'tasks' ? d.scope : null;
  const format = d.format === 'json' ? 'json' : d.format === 'csv' ? 'csv' : null;
  if (!scope || !format) throw new ExportFailure('invalid', 'scope and format are required');
  const id = (v: unknown) =>
    typeof v === 'string' && v && v.length <= 200 && !v.includes('/') ? v : null;
  const projectId = id(d.projectId);
  if (scope === 'project' && !projectId)
    throw new ExportFailure('invalid', 'projectId is required');
  const tasks = new Map<string, TaskSource>();
  if (scope === 'tasks')
    for (const t of Array.isArray(d.tasks) ? (d.tasks as unknown[]) : []) {
      const { projectId: p, taskId } = (t ?? {}) as Partial<Record<keyof TaskSource, unknown>>;
      const [inProject, task] = [id(p), id(taskId)];
      if (!inProject || !task) throw new ExportFailure('invalid', 'tasks: a bad id');
      tasks.set(`${inProject}/${task}`, { projectId: inProject, taskId: task });
    }
  if (scope === 'tasks' && tasks.size === 0)
    throw new ExportFailure('invalid', 'tasks is required');
  return {
    scope,
    projectId,
    ...(scope === 'tasks' ? { tasks: [...tasks.values()] } : {}),
    format,
    includeArchived: d.includeArchived !== false,
    includeActivity: format === 'json' && d.includeActivity !== false,
    retryExportId: id(d.retryExportId),
    timeZone: typeof d.timeZone === 'string' && isValidTimeZone(d.timeZone) ? d.timeZone : null,
  };
}

async function signedUrl(path: string, expiresAtMs: number): Promise<string | null> {
  try {
    const [url] = await storage()
      .bucket()
      .file(path)
      .getSignedUrl({ version: 'v4', action: 'read', expires: expiresAtMs });
    return url;
  } catch (err) {
    // Needs iam.serviceAccounts.signBlob on the runtime service account (Token Creator).
    logger.warn('export: signed URL unavailable, returning the path only', { error: String(err) });
    return null;
  }
}

/** What the request asks for, as far as the caller may see it. */
async function loadScope(db: Firestore, pid: string, req: ExportRequest): Promise<LoadedProject[]> {
  if (req.scope === 'tasks') return loadSelected(db, pid, req.tasks ?? []);
  // Projects the caller can see as a member (any role).
  let projectDocs: { id: string; data: Doc }[];
  if (req.scope === 'project') {
    const snap = await db
      .collection(COL.projects)
      .doc(req.projectId as string)
      .get();
    if (!snap.exists) throw new ExportFailure('not_found', 'Project not found');
    if (!strings(snap.get('memberIds')).includes(pid))
      throw new ExportFailure('not_member', 'Not a member');
    projectDocs = [{ id: snap.id, data: snap.data() as Doc }];
  } else {
    const snap = await db.collection(COL.projects).where('memberIds', 'array-contains', pid).get();
    projectDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  }
  const loaded: LoadedProject[] = [];
  for (const p of projectDocs) {
    const member = await db
      .collection(COL.projects)
      .doc(p.id)
      .collection(COL.members)
      .doc(pid)
      .get();
    loaded.push({
      ...p,
      role: (member.get('role') as string | null) ?? null,
      tasks: await loadTasks(db, p.id, req.includeArchived),
    });
  }
  return loaded;
}

/** Make (or reuse) an export for the caller. */
export async function runExport(
  db: Firestore,
  pid: string,
  req: ExportRequest,
): Promise<ExportResult> {
  const personRef = db.collection(COL.people).doc(pid);
  const nowMs = Date.now();
  const prefs = await personRef.collection(COL.prefs).doc('main').get();
  const tz = req.timeZone ?? resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  const dateKey = localDayKey(nowMs, tz);
  const person = (await personRef.get()).data() ?? {};
  const countDoc = (person.exportCount ?? null) as { date?: string; n?: number } | null;
  const countToday = countDoc?.date === dateKey ? (countDoc.n ?? 0) : 0;

  if (req.retryExportId) {
    const rec = await personRef.collection(COL.exports).doc(req.retryExportId).get();
    const r = rec.data() as ExportRecord | undefined;
    if (!r) throw new ExportFailure('not_found', 'No such export');
    if (r.expiresAtMs <= nowMs)
      throw new ExportFailure('expired', 'The file is gone; export again');
    return {
      exportId: rec.id,
      fileName: r.fileName,
      path: r.path,
      size: r.size,
      url: await signedUrl(r.path, r.expiresAtMs),
      expiresAtMs: r.expiresAtMs,
      countToday,
      reused: true,
    };
  }
  if (countToday >= EXPORT_LIMITS.perDay)
    throw new ExportFailure('daily_limit', 'Daily export limit reached');

  const loaded = await loadScope(db, pid, req);
  // One project: a plain CSV with its key as the name. Selected tasks may be of several.
  const single = req.scope !== 'all' && loaded.length === 1 ? loaded[0] : undefined;
  const nameScope = single ? 'project' : 'all';
  const people = new Set<string>();
  for (const p of loaded)
    for (const t of p.tasks) {
      for (const id of strings(t.data.assigneeIds)) people.add(id);
      if (typeof t.data.creatorId === 'string') people.add(t.data.creatorId);
    }
  const names = await publicNames(db, [...people]);

  const exportId = personRef.collection(COL.exports).doc().id;
  const fileName = exportFileName(nameScope, req.format, dateKey, text(single?.data.key));
  let body: Buffer;
  let contentType: string;
  if (req.format === 'json') {
    const projects: KaryavaliExportProject[] = [];
    for (const p of loaded)
      projects.push(
        await projectJson(db, p, {
          includeActivity: req.includeActivity,
          includeRules: req.scope !== 'tasks',
        }),
      );
    for (const p of projects)
      for (const t of p.tasks) for (const c of t.comments ?? []) people.add(c.authorId);
    const allNames = await publicNames(db, [...people]);
    const doc: KaryavaliExport = {
      format: 'karyavali',
      version: 1,
      exportedAt: new Date(nowMs).toISOString(),
      people: Object.fromEntries([...people].map((id) => [id, { name: allNames.get(id) ?? null }])),
      projects,
    };
    body = Buffer.from(JSON.stringify(doc, null, 2), 'utf8');
    contentType = 'application/json';
  } else if (single) {
    body = Buffer.from(toCsv(projectCsvRows(single, names, tz)), 'utf8');
    contentType = 'text/csv; charset=utf-8';
  } else {
    const used = new Set<string>();
    const files = loaded.map((p) => {
      let name = exportFileName('project', 'csv', dateKey, text(p.data.key) || 'project');
      for (let n = 2; used.has(name); n++) name = name.replace(/(-\d+)?\.csv$/, `-${n}.csv`);
      used.add(name);
      return { name, data: Buffer.from(toCsv(projectCsvRows(p, names, tz)), 'utf8') };
    });
    body = buildZip(files);
    contentType = 'application/zip';
  }
  const ext = req.format === 'json' ? 'json' : single ? 'csv' : 'zip';
  const path = `exports/${pid}/${exportId}.${ext}`;
  await storage()
    .bucket()
    .file(path)
    .save(body, {
      contentType,
      resumable: false,
      metadata: { contentDisposition: `attachment; filename="${fileName}"` },
    });

  // Counted only now that the file is ready (A94).
  const n = await db.runTransaction(async (tx) => {
    const snap = await tx.get(personRef);
    const c = (snap.get('exportCount') ?? null) as { date?: string; n?: number } | null;
    const next = (c?.date === dateKey ? (c.n ?? 0) : 0) + 1;
    tx.update(personRef, { exportCount: { date: dateKey, n: next } });
    return next;
  });
  const expiresAtMs = nowMs + EXPORT_LIMITS.urlMinutes * 60_000;
  const record: ExportRecord<FieldValue> = {
    path,
    fileName,
    size: body.length,
    format: req.format,
    scope: req.scope,
    projectId: single?.id ?? null,
    createdAt: FieldValue.serverTimestamp(),
    expiresAtMs,
  };
  await personRef
    .collection(COL.exports)
    .doc(exportId)
    .set(record as unknown as DocumentData);
  return {
    exportId,
    fileName,
    path,
    size: body.length,
    url: await signedUrl(path, expiresAtMs),
    expiresAtMs,
    countToday: n,
    reused: false,
  };
}
