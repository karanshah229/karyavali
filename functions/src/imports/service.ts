/**
 * M4 import job (ux-spec 12B.14, E77, A83, A84, A92, A93; decisions-log
 * 2026-12-05 "J6" and "M4 spec validated" 3).
 *
 * The phone parses and maps the file, uploads a normalised payload to
 * `imports/{pid}/{importId}.json` and creates `people/{pid}/imports/{id}`
 * (`queued`). This job then, resumably:
 * 1. claims the job (one running import per person);
 * 2. creates the project (new target, caller = Owner) or checks the caller
 *    owns the existing one;
 * 3. adds statuses, tags and fields (deterministic ids, so a retry adds
 *    nothing twice);
 * 4. resolves people (person ids; phone numbers only hashed for lookup and
 *    never stored) and, when asked, adds them as Members (no push);
 * 5. reserves short numbers once (`nextNumber += n`, kept on the job);
 * 6. writes tasks `imp_{importId}_{row}` parents first (`origin: 'import'`,
 *    preset number, History "imported this from {file} ({ID})"), skipping
 *    any that already exist; Archived = Yes rows are archived;
 * 7. writes relations (one side; onRelationWrite adds the other);
 * 8. one Inbox row per assignee and one for the importer, project History,
 *    deletes the upload.
 * Imported tasks never start rules and send no push.
 */
import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  computeResponsibleIds,
  inheritedIdsOf,
  dateOnlyInstantMs,
  defaultColumns,
  FIELD_LIMITS,
  importTaskId,
  importUploadPath,
  IMPORT_LIMITS,
  isValidFieldValue,
  keysBetween,
  liveFieldDefs,
  normalizePhone,
  parseYmd,
  relationDocId,
  resolveLocale,
  sortColumns,
  validateImportPayload,
  zonedInstant,
  type Column,
  type FieldDef,
  type FieldValue as StoredFieldValue,
  type ImportPayload,
  type InboxMeta,
} from '@karyavali/shared';
import { storage } from '../lib/admin';
import { phoneKey } from '../lib/phoneKey';
import { deliver, safeId } from '../notify/service';
import { writeProjectAuditEvents } from '../audit/service';

/** Stop the import (no retry) with a code shown to nobody but logs and P13 "stopped". */
export class ImportStop extends Error {
  constructor(readonly code: string) {
    super(`import stopped: ${code}`);
  }
}

/** Server attempts (trigger retries) before an import is marked stopped. */
export const IMPORT_MAX_ATTEMPTS = 3;
const TASK_BATCH = 200; // task + History entry per task

type Doc = Record<string, unknown>;

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];

/** A short, id-safe prefix of the import id for new status / tag / field ids. */
function idPrefix(importId: string): string {
  return `i${importId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}`;
}

/** Depth-first order: parents before their children (payload rows). */
export function parentsFirst(
  tasks: readonly ImportPayload['tasks'][number][],
): ImportPayload['tasks'][number][] {
  const byRow = new Map(tasks.map((t) => [t.row, t]));
  const depth = (t: ImportPayload['tasks'][number]): number => {
    let d = 0;
    let cur = t.parentRow;
    const seen = new Set<number>([t.row]);
    while (cur !== null && byRow.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      d++;
      cur = byRow.get(cur)?.parentRow ?? null;
    }
    return d;
  };
  return [...tasks]
    .map((t, i) => ({ t, i, d: depth(t) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.t);
}

interface Structure {
  columns: Column[];
  /** status ref -> column id */
  statusCol: Map<string, string>;
  /** tag ref -> tag id */
  tagId: Map<string, string>;
  /** field ref -> field id */
  fieldId: Map<string, string>;
  fieldDefs: Record<string, FieldDef<unknown>>;
  projectUpdate: DocumentData;
}

/**
 * Statuses, tags and fields the payload needs, as additions to the project
 * (pure; deterministic ids). New statuses past 30 map to the first status of
 * their type; fields past 10 are dropped (their values left out).
 */
export function planStructure(
  importId: string,
  payload: ImportPayload,
  project: {
    columns: Column[];
    tags: Record<string, { name: string; color: string }>;
    fieldDefs: Record<string, FieldDef<unknown>>;
  },
): Structure {
  const pre = idPrefix(importId);
  const columns = sortColumns(project.columns).map((c) => ({ ...c }));
  const statusCol = new Map<string, string>();
  const newCols: Column[] = [];
  const fold = (s: string) => s.trim().toLowerCase();
  for (const s of payload.statuses) {
    if (s.columnId && columns.some((c) => c.id === s.columnId)) {
      statusCol.set(s.ref, s.columnId);
      continue;
    }
    const name = (s.name ?? '').trim().slice(0, 24) || 'Imported';
    const category = s.category ?? 'open';
    const same = [...columns, ...newCols].find((c) => fold(c.name) === fold(name));
    if (same) {
      statusCol.set(s.ref, same.id);
      continue;
    }
    if (columns.length + newCols.length >= 30) {
      const fallback = [...columns, ...newCols].find((c) => c.category === category) ?? columns[0];
      if (fallback) statusCol.set(s.ref, fallback.id);
      continue;
    }
    const col: Column = { id: `${pre}_${s.ref}`, name, category, order: '' };
    newCols.push(col);
    statusCol.set(s.ref, col.id);
  }
  const last = columns[columns.length - 1]?.order ?? null;
  keysBetween(last, null, newCols.length).forEach((k, i) => {
    (newCols[i] as Column).order = k;
  });
  const allColumns = [...columns, ...newCols];

  const tags = { ...project.tags };
  const tagId = new Map<string, string>();
  for (const t of payload.tags) {
    if (t.tagId && t.tagId in tags) {
      tagId.set(t.ref, t.tagId);
      continue;
    }
    const name = (t.name ?? '').trim().slice(0, 30);
    if (!name) continue;
    const existing = Object.entries(tags).find(([, v]) => fold(v.name) === fold(name));
    if (existing) {
      tagId.set(t.ref, existing[0]);
      continue;
    }
    if (Object.keys(tags).length >= 100) continue;
    const id = `${pre}_${t.ref}`;
    tags[id] = { name, color: t.color ?? 'blue' };
    tagId.set(t.ref, id);
  }

  const fieldDefs: Record<string, FieldDef<unknown>> = { ...project.fieldDefs };
  const fieldId = new Map<string, string>();
  const liveCount = () => liveFieldDefs(fieldDefs).length;
  for (const f of payload.fields) {
    const existing = f.fieldId ? fieldDefs[f.fieldId] : undefined;
    if (existing && existing.deletedAt == null) {
      fieldId.set(f.ref, f.fieldId as string);
      continue;
    }
    const name = (f.name ?? '').trim().slice(0, FIELD_LIMITS.fieldName);
    if (!name || !f.type) continue;
    const same = liveFieldDefs(fieldDefs).find(
      ([, d]) => fold(d.name) === fold(name) && d.type === f.type,
    );
    if (same) {
      fieldId.set(f.ref, same[0]);
      continue;
    }
    if (liveCount() >= FIELD_LIMITS.maxFields) continue;
    const id = `${pre}_${f.ref}`;
    const lastOrder = liveFieldDefs(fieldDefs).at(-1)?.[1].order ?? null;
    fieldDefs[id] = {
      name,
      type: f.type,
      options:
        f.type === 'select'
          ? (f.options ?? [])
              .slice(0, FIELD_LIMITS.maxOptions)
              .map((o, i) => ({ id: `o${i + 1}`, name: o.slice(0, 30) }))
          : [],
      order: keysBetween(lastOrder, null, 1)[0] as string,
      createdAt: Timestamp.now(),
      deletedAt: null,
    };
    fieldId.set(f.ref, id);
  }

  const projectUpdate: DocumentData = {};
  if (newCols.length) projectUpdate.columns = allColumns;
  for (const [id, t] of Object.entries(tags))
    if (!(id in project.tags)) projectUpdate[`tags.${id}`] = t;
  for (const [id, d] of Object.entries(fieldDefs))
    if (!(id in project.fieldDefs)) projectUpdate[`fieldDefs.${id}`] = d;
  return { columns: allColumns, statusCol, tagId, fieldId, fieldDefs, projectUpdate };
}

/** A Select value from a file (option name) as an option id, adding the option when there's room. */
function selectOption(
  def: FieldDef<unknown>,
  name: string,
  update: DocumentData,
  fieldId: string,
): string | null {
  const hit = def.options.find((o) => o.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (hit) return hit.id;
  if (def.options.length >= FIELD_LIMITS.maxOptions) return null;
  let n = def.options.length + 1;
  while (def.options.some((o) => o.id === `o${n}`)) n++;
  const option = { id: `o${n}`, name: name.trim().slice(0, 30) };
  def.options = [...def.options, option];
  update[`fieldDefs.${fieldId}.options`] = def.options;
  return option.id;
}

function instantFor(date: string | null, time: string | null | undefined, timeZone: string) {
  if (!date) return { at: null, hasTime: false, day: null as string | null };
  const ymd = parseYmd(date);
  if (!ymd) return { at: null, hasTime: false, day: null };
  if (time) {
    try {
      return {
        at: Timestamp.fromMillis(zonedInstant(ymd, time, timeZone)),
        hasTime: true,
        day: null,
      };
    } catch {
      // Unknown zone: fall back to the date only.
    }
  }
  return { at: Timestamp.fromMillis(dateOnlyInstantMs(date)), hasTime: false, day: date };
}

/** Claim a queued job (or this event's retry). Returns the job and attempt number, or null. */
export async function claimImportJob(
  db: Firestore,
  personId: string,
  importId: string,
  eventId: string,
): Promise<{ job: Doc; attempt: number } | { busy: true } | null> {
  const col = db.collection(COL.people).doc(personId).collection(COL.imports);
  const ref = col.doc(importId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const j = snap.data();
    if (!j) return null;
    const retry = j.state === 'running' && j.runEventId === eventId;
    if (j.state !== 'queued' && !retry) return null;
    const running = await tx.get(col.where('state', '==', 'running'));
    if (running.docs.some((d) => d.id !== importId)) {
      tx.update(ref, {
        state: 'stopped',
        stopCode: 'busy',
        finishedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { busy: true as const };
    }
    const attempt = retry ? (typeof j.attempts === 'number' ? j.attempts : 0) + 1 : 1;
    tx.update(ref, {
      state: 'running',
      runEventId: eventId,
      attempts: attempt,
      stopCode: null,
      startedAt: (j.startedAt as unknown) ?? FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { job: j, attempt };
  });
}

/** Run (or resume) an import. Throws ImportStop for problems a retry can't fix. */
export async function runImport(
  db: Firestore,
  input: { personId: string; importId: string; job: Doc; phoneSecret: () => string },
): Promise<{ projectId: string; written: number; total: number }> {
  const { personId: pid, importId } = input;
  const jobRef = db.collection(COL.people).doc(pid).collection(COL.imports).doc(importId);
  const file = storage().bucket().file(importUploadPath(pid, importId));
  const [exists] = await file.exists();
  if (!exists) throw new ImportStop('upload_missing');
  const [meta] = await file.getMetadata();
  if (Number(meta.size ?? 0) > IMPORT_LIMITS.maxBytes) throw new ImportStop('too_big');
  const [buf] = await file.download();
  let payload: ImportPayload;
  try {
    payload = JSON.parse(buf.toString('utf8')) as ImportPayload;
  } catch {
    throw new ImportStop('invalid_payload');
  }
  const bad = validateImportPayload(payload);
  if (bad) {
    logger.warn('import payload refused', { pid, importId, reason: bad });
    throw new ImportStop('invalid_payload');
  }
  const projectId = payload.target.projectId;
  const projectRef = db.collection(COL.projects).doc(projectId);

  // 2. Target project.
  if (payload.target.kind === 'new') {
    const target = payload.target;
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(projectRef);
      if (snap.exists) {
        if (snap.get('ownerId') !== pid) throw new ImportStop('project_taken');
        return;
      }
      const now = FieldValue.serverTimestamp();
      const newCols = payload.statuses.filter((s) => !s.columnId);
      let columns: Column[] = [];
      if (newCols.length === 0)
        columns = defaultColumns(
          resolveLocale((await tx.get(db.collection(COL.people).doc(pid))).get('locale')),
        );
      tx.create(projectRef, {
        name: target.name,
        description: null,
        color: target.color ?? null,
        avatar: target.icon ?? null,
        key: target.key,
        nextNumber: 1,
        ownerId: pid,
        memberIds: [pid],
        columns,
        tags: {},
        defaultCompletionMode: 'any',
        archived: false,
        createdAt: now,
        updatedAt: now,
        lastModifiedBy: pid,
      });
      tx.create(projectRef.collection(COL.members).doc(pid), {
        role: 'owner',
        state: 'active',
        addedBy: pid,
        addedAt: now,
        via: 'creator',
      });
    });
  }
  const projectSnap = await projectRef.get();
  const project = projectSnap.data();
  if (!project) throw new ImportStop('no_project');
  if (project.ownerId !== pid) throw new ImportStop('not_owner');
  if (project.archived === true) throw new ImportStop('archived');

  // 3. Statuses, tags, fields.
  const structure = planStructure(importId, payload, {
    columns: Array.isArray(project.columns) ? (project.columns as Column[]) : [],
    tags: (project.tags ?? {}) as Record<string, { name: string; color: string }>,
    fieldDefs: (project.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>,
  });
  // A new project needs a Not started and a Done status (J6): add "To do" / "Done" if missing.
  const cols = structure.columns;
  if (!cols.some((c) => c.category === 'open') || !cols.some((c) => c.category === 'done')) {
    const extra: Column[] = [];
    if (!cols.some((c) => c.category === 'open'))
      extra.push({ id: `${idPrefix(importId)}_todo`, name: 'To do', category: 'open', order: '' });
    if (!cols.some((c) => c.category === 'done'))
      extra.push({ id: `${idPrefix(importId)}_done`, name: 'Done', category: 'done', order: '' });
    const keys = keysBetween(sortColumns(cols).at(-1)?.order ?? null, null, extra.length);
    extra.forEach((c, i) => (c.order = keys[i] as string));
    structure.columns = [...cols, ...extra];
    structure.projectUpdate.columns = structure.columns;
  }
  for (const [ref, colId] of structure.statusCol)
    if (!structure.columns.some((c) => c.id === colId))
      structure.statusCol.set(ref, sortColumns(structure.columns)[0]?.id ?? colId);

  // Select values: option names → ids (adding options when there's room).
  const fieldUpdate: DocumentData = {};
  const taskFields = new Map<number, Record<string, StoredFieldValue>>();
  for (const t of payload.tasks) {
    const out: Record<string, StoredFieldValue> = {};
    for (const [ref, v] of Object.entries(t.fields ?? {})) {
      const id = structure.fieldId.get(ref);
      const def = id ? structure.fieldDefs[id] : undefined;
      if (!id || !def) continue;
      if (def.type === 'select') {
        if (typeof v !== 'string') continue;
        const opt = selectOption(def, v, fieldUpdate, id);
        if (opt) out[id] = opt;
      } else if (isValidFieldValue(def, v)) out[id] = v;
    }
    taskFields.set(t.row, out);
  }
  for (const [k, v] of Object.entries(fieldUpdate)) {
    const [, id] = k.split('.');
    if (id && structure.projectUpdate[`fieldDefs.${id}`]) {
      const def = structure.projectUpdate[`fieldDefs.${id}`] as FieldDef<unknown>;
      def.options = v as FieldDef<unknown>['options'];
    } else structure.projectUpdate[k] = v as unknown;
  }
  if (Object.keys(structure.projectUpdate).length)
    await projectRef.update({
      ...structure.projectUpdate,
      lastModifiedBy: pid,
      updatedAt: FieldValue.serverTimestamp(),
    });

  // 4. People (person ids; phone numbers only hashed for lookup, never stored).
  const personFor = new Map<string, string>();
  const ids = payload.people.filter((p) => p.personId).map((p) => p.personId as string);
  const pubs = ids.length
    ? await db.getAll(...[...new Set(ids)].map((id) => db.collection(COL.peoplePublic).doc(id)))
    : [];
  const known = new Map(pubs.filter((s) => s.exists).map((s) => [s.id, s.get('state') as string]));
  for (const p of payload.people) {
    if (p.personId && known.has(p.personId)) personFor.set(p.ref, p.personId);
    else if (p.phoneE164) {
      const e164 = normalizePhone(p.phoneE164);
      if (!e164) continue;
      const idx = await db.collection(COL.phoneKeys).doc(phoneKey(e164, input.phoneSecret())).get();
      const personId = idx.get('personId') as unknown;
      if (typeof personId === 'string' && personId) {
        personFor.set(p.ref, personId);
        if (!known.has(personId)) {
          const pub = await db.collection(COL.peoplePublic).doc(personId).get();
          if (pub.exists) known.set(personId, pub.get('state') as string);
        }
      }
    }
  }
  const memberIds = strings(project.memberIds);
  if (payload.addPeopleAsMembers && project.personal !== true) {
    const batch = db.batch();
    let n = 0;
    for (const personId of new Set(personFor.values())) {
      if (personId === pid || memberIds.includes(personId)) continue;
      batch.set(
        projectRef.collection(COL.members).doc(personId),
        {
          role: 'member',
          state: known.get(personId) === 'active' ? 'active' : 'pending',
          addedBy: pid,
          addedAt: FieldValue.serverTimestamp(),
          via: 'import',
        },
        { merge: true },
      );
      n++;
    }
    if (n) await batch.commit();
  }

  // 5. Short numbers, reserved once.
  const total = payload.tasks.length;
  let numberStart = typeof input.job.numberStart === 'number' ? input.job.numberStart : null;
  if (numberStart === null) {
    numberStart = await db.runTransaction(async (tx) => {
      const [p, j] = await Promise.all([tx.get(projectRef), tx.get(jobRef)]);
      const already = j.get('numberStart') as unknown;
      if (typeof already === 'number') return already;
      const next = p.get('nextNumber') as unknown;
      const n = typeof next === 'number' && Number.isInteger(next) && next >= 1 ? next : 1;
      tx.update(projectRef, { nextNumber: n + total });
      tx.update(jobRef, { numberStart: n });
      return n;
    });
  }

  // 6. Tasks, parents first.
  const ordered = parentsFirst(payload.tasks);
  const rowIndex = new Map(payload.tasks.map((t, i) => [t.row, i]));
  const ancestors = new Map<number, string[]>();
  const assigneesOf = (t: (typeof ordered)[number]) =>
    [...new Set(t.assigneeRefs.map((r) => personFor.get(r)).filter((x): x is string => !!x))].slice(
      0,
      IMPORT_LIMITS.maxAssignees,
    );
  // KD-77: row -> the people assigned to it or above it.
  const people = new Map<number, string[]>();
  for (const t of ordered) {
    const parent = t.parentRow !== null ? importTaskId(importId, t.parentRow) : null;
    ancestors.set(
      t.row,
      parent && t.parentRow !== null ? [...(ancestors.get(t.parentRow) ?? []), parent] : [],
    );
    people.set(
      t.row,
      inheritedIdsOf({
        assigneeIds: assigneesOf(t),
        inheritedIds: t.parentRow !== null ? people.get(t.parentRow) : [],
      }),
    );
  }
  // Order keys appended per status.
  const lastOrder = new Map<string, string | null>();
  const perColumn = new Map<string, number>();
  for (const t of payload.tasks) {
    const c = structure.statusCol.get(t.statusRef) ?? '';
    perColumn.set(c, (perColumn.get(c) ?? 0) + 1);
  }
  const tasksCol = projectRef.collection(COL.tasks);
  const orderKeys = new Map<string, string[]>();
  for (const [colId, count] of perColumn) {
    if (!lastOrder.has(colId)) {
      const lastTask = await tasksCol
        .where('columnId', '==', colId)
        .orderBy('order', 'desc')
        .limit(1)
        .get();
      const o = lastTask.docs[0]?.get('order') as unknown;
      lastOrder.set(colId, typeof o === 'string' ? o : null);
    }
    orderKeys.set(colId, keysBetween(lastOrder.get(colId) ?? null, null, count));
  }
  const orderFor = new Map<number, string>();
  const used = new Map<string, number>();
  for (const t of payload.tasks) {
    const c = structure.statusCol.get(t.statusRef) ?? '';
    const i = used.get(c) ?? 0;
    used.set(c, i + 1);
    orderFor.set(t.row, orderKeys.get(c)?.[i] ?? 'a0');
  }
  const mode = project.defaultCompletionMode === 'all' ? 'all' : 'any';
  const tz = payload.timeZone || 'Asia/Kolkata';
  const assignedCount = new Map<string, number>();
  let written = typeof input.job.written === 'number' ? Math.min(input.job.written, total) : 0;
  for (let i = 0; i < ordered.length; i += TASK_BATCH) {
    const slice = ordered.slice(i, i + TASK_BATCH);
    const refs = slice.map((t) => tasksCol.doc(importTaskId(importId, t.row)));
    const snaps = await db.getAll(...refs);
    const batch = db.batch();
    let creates = 0;
    slice.forEach((t, k) => {
      const assignees = assigneesOf(t);
      const inheritedIds = t.parentRow !== null ? (people.get(t.parentRow) ?? []) : [];
      for (const a of assignees)
        if (a !== pid) assignedCount.set(a, (assignedCount.get(a) ?? 0) + 1);
      if (snaps[k]?.exists) return;
      const colId = structure.statusCol.get(t.statusRef) ?? sortColumns(structure.columns)[0]?.id;
      const col = structure.columns.find((c) => c.id === colId);
      const due = instantFor(t.dueDate, t.dueTime, tz);
      const start = instantFor(t.startDate, t.startTime, tz);
      const fields = taskFields.get(t.row) ?? {};
      const now = FieldValue.serverTimestamp();
      const ref = refs[k] as (typeof refs)[number];
      batch.create(ref, {
        kind: 'task',
        number: numberStart + (rowIndex.get(t.row) ?? 0),
        title: t.title,
        description: t.notes ?? '',
        columnId: colId,
        statusCategory: col?.category ?? 'open',
        order: orderFor.get(t.row) ?? 'a0',
        priority: t.priority ?? null,
        tagIds: [
          ...new Set(t.tagRefs.map((r) => structure.tagId.get(r)).filter((x): x is string => !!x)),
        ],
        assigneeIds: assignees,
        responsibleIds: computeResponsibleIds(assignees, pid),
        completion: { mode, doneBy: {} },
        creatorId: pid,
        startAt: start.at,
        startHasTime: start.hasTime,
        startDate: start.day,
        dueAt: due.at,
        dueHasTime: due.hasTime,
        dueDate: due.day,
        parentId: t.parentRow !== null ? importTaskId(importId, t.parentRow) : null,
        ancestorIds: ancestors.get(t.row) ?? [],
        ...(inheritedIds.length ? { inheritedIds } : {}),
        checklist: (t.checklist ?? [])
          .slice(0, 200)
          .map((c, n) => ({ id: `c${n + 1}`, text: c.text.slice(0, 500), done: c.done })),
        ...(Object.keys(fields).length ? { fields } : {}),
        archived: t.archived,
        deletedAt: null,
        origin: 'import',
        importRef: t.importRef ?? null,
        createdAt: now,
        updatedAt: now,
        lastModifiedBy: pid,
      });
      batch.set(ref.collection(COL.audit).doc(`imp_${safeId(importId)}`), {
        at: now,
        actorId: pid,
        actorKind: 'user',
        type: 'task_imported',
        field: null,
        old: null,
        new: null,
        meta: { fileName: payload.fileName, importRef: t.importRef ?? null, importId },
      });
      creates++;
    });
    if (creates) await batch.commit();
    written = Math.max(written, Math.min(total, i + slice.length));
    await jobRef.update({ written, updatedAt: FieldValue.serverTimestamp() });
  }

  // 7. Relations (one side each; onRelationWrite writes the inverse and History).
  for (let i = 0; i < payload.relations.length; i += 400) {
    const batch = db.batch();
    for (const r of payload.relations.slice(i, i + 400)) {
      if (!rowIndex.has(r.fromRow) || !rowIndex.has(r.toRow) || r.fromRow === r.toRow) continue;
      const from = tasksCol.doc(importTaskId(importId, r.fromRow));
      const toId = importTaskId(importId, r.toRow);
      const now = FieldValue.serverTimestamp();
      batch.set(from.collection(COL.links).doc(relationDocId(projectId, toId)), {
        type: r.type,
        otherProjectId: projectId,
        otherTaskId: toId,
        createdBy: pid,
        createdAt: now,
        deletedAt: null,
        updatedAt: now,
        lastModifiedBy: pid,
      });
    }
    await batch.commit();
  }

  // 8. Inbox (no push), project History, upload removed.
  const projectName = typeof project.name === 'string' ? project.name : null;
  const base: InboxMeta = { projectName, importId, fileName: payload.fileName };
  await deliver(
    db,
    [
      ...[...assignedCount.entries()].map(([recipientId, n]) => ({
        type: 'import_assigned' as const,
        recipientId,
        actorId: pid,
        projectId,
        taskId: null,
        meta: { ...base, taskCount: n },
      })),
      {
        type: 'import_done' as const,
        recipientId: pid,
        actorId: null,
        projectId,
        taskId: null,
        meta: { ...base, written: total, total, skipped: payload.skipped ?? 0 },
      },
    ],
    { eventKey: `import_${importId}` },
  );
  await writeProjectAuditEvents(
    db,
    projectId,
    `import_${safeId(importId)}`,
    { actorId: pid, actorKind: 'user' },
    [
      {
        type: 'tasks_imported',
        field: null,
        old: null,
        new: total,
        meta: { importId, fileName: payload.fileName, count: total },
      },
    ],
  );
  await file.delete({ ignoreNotFound: true });
  return { projectId, written: total, total };
}

/** Mark the job stopped and tell the importer (Inbox only). */
export async function stopImport(
  db: Firestore,
  input: { personId: string; importId: string; code: string; attempt: number },
): Promise<void> {
  const ref = db
    .collection(COL.people)
    .doc(input.personId)
    .collection(COL.imports)
    .doc(input.importId);
  const job = (await ref.get()).data() ?? {};
  await ref.update({
    state: 'stopped',
    stopCode: input.code,
    finishedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  const projectId = typeof job.projectId === 'string' ? job.projectId : null;
  await deliver(
    db,
    [
      {
        type: 'import_stopped',
        recipientId: input.personId,
        actorId: null,
        projectId,
        taskId: null,
        meta: {
          projectName: typeof job.projectName === 'string' ? job.projectName : null,
          importId: input.importId,
          fileName: typeof job.fileName === 'string' ? job.fileName : null,
          written: typeof job.written === 'number' ? job.written : 0,
          total: typeof job.total === 'number' ? job.total : 0,
        },
      },
    ],
    { eventKey: `import_${input.importId}_stopped_${input.attempt}_${Date.now()}` },
  ).catch((err: unknown) => {
    logger.error('import stopped notice failed', { ...input, error: String(err) });
  });
}

/** Finish: state done, counts. */
export async function finishImport(
  db: Firestore,
  input: { personId: string; importId: string; written: number },
): Promise<void> {
  await db
    .collection(COL.people)
    .doc(input.personId)
    .collection(COL.imports)
    .doc(input.importId)
    .update({
      state: 'done',
      written: input.written,
      stopCode: null,
      finishedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
}
