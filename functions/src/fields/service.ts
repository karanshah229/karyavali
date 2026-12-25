/**
 * M4 custom field definitions on the server (ux-spec 12B.2, E63, E66):
 * project History for definition changes, the type-never-changes backstop,
 * and clearing values from every task when a field or option is deleted
 * (one History entry per task, bulk origin so rules never start).
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  FIELD_TYPE_LABEL,
  fieldOptions,
  fieldValueLabel,
  isFieldType,
  type FieldDef,
  type FieldOption,
  type RemovedReferences,
} from '@karyavali/shared';
import type { AuditDraft } from '../audit/diff';
import type { ProjectAuditEventType } from '@karyavali/shared';
import { bulkStamp } from '../tasks/service';

type Defs = Record<string, FieldDef<unknown>>;
type Doc = Record<string, unknown>;

export function defsOf(d: Doc | null | undefined): Defs {
  const v = d?.fieldDefs;
  return v && typeof v === 'object' ? (v as Defs) : {};
}

const live = (d: FieldDef<unknown> | undefined): d is FieldDef<unknown> =>
  !!d && d.deletedAt == null && isFieldType(d.type);

export interface FieldDefChanges {
  added: { id: string; def: FieldDef<unknown> }[];
  renamed: { id: string; old: string; new: string }[];
  deleted: { id: string; def: FieldDef<unknown> }[];
  optionsAdded: { fieldId: string; fieldName: string; option: FieldOption }[];
  optionsRenamed: { fieldId: string; fieldName: string; old: string; new: string }[];
  optionsDeleted: { fieldId: string; fieldName: string; option: FieldOption }[];
  /** Definitions whose type changed (not allowed): restore the old type. */
  typeReverts: { id: string; type: FieldDef<unknown>['type'] }[];
}

/** What changed in `fieldDefs` between two project versions (pure). */
export function planFieldDefChanges(before: Doc | null, after: Doc | null): FieldDefChanges {
  const out: FieldDefChanges = {
    added: [],
    renamed: [],
    deleted: [],
    optionsAdded: [],
    optionsRenamed: [],
    optionsDeleted: [],
    typeReverts: [],
  };
  if (!after) return out;
  const b = defsOf(before);
  const a = defsOf(after);
  for (const [id, def] of Object.entries(a)) {
    const old = b[id];
    if (!live(old)) {
      if (live(def) && !old) out.added.push({ id, def });
      continue;
    }
    if (old.type !== def.type) {
      out.typeReverts.push({ id, type: old.type });
      continue;
    }
    if (!live(def)) {
      out.deleted.push({ id, def: old });
      continue;
    }
    if (old.name !== def.name) out.renamed.push({ id, old: old.name, new: def.name });
    if (def.type === 'select') {
      const bo = fieldOptions(old);
      const ao = fieldOptions(def);
      for (const o of ao) {
        const prev = bo.find((x) => x.id === o.id);
        if (!prev) out.optionsAdded.push({ fieldId: id, fieldName: def.name, option: o });
        else if (prev.name !== o.name)
          out.optionsRenamed.push({
            fieldId: id,
            fieldName: def.name,
            old: prev.name,
            new: o.name,
          });
      }
      for (const o of bo)
        if (!ao.some((x) => x.id === o.id))
          out.optionsDeleted.push({ fieldId: id, fieldName: def.name, option: o });
    }
  }
  // A def removed from the map entirely counts as deleted too.
  for (const [id, old] of Object.entries(b))
    if (!(id in a) && live(old)) out.deleted.push({ id, def: old });
  return out;
}

/** Project History drafts for the changes (J13 "Fields and rules"). */
export function fieldDefAuditDrafts(c: FieldDefChanges): AuditDraft<ProjectAuditEventType>[] {
  const d = (
    type: ProjectAuditEventType,
    oldValue: unknown,
    newValue: unknown,
    meta: Record<string, unknown>,
  ): AuditDraft<ProjectAuditEventType> => ({
    type,
    field: 'fieldDefs',
    old: oldValue,
    new: newValue,
    meta,
  });
  return [
    ...c.added.map((x) =>
      d('field_added', null, x.def.name, {
        fieldId: x.id,
        fieldName: x.def.name,
        fieldType: x.def.type,
        typeLabel: FIELD_TYPE_LABEL[x.def.type],
      }),
    ),
    ...c.renamed.map((x) => d('field_renamed', x.old, x.new, { fieldId: x.id })),
    ...c.deleted.map((x) =>
      d('field_deleted', x.def.name, null, {
        fieldId: x.id,
        fieldName: x.def.name,
        fieldType: x.def.type,
      }),
    ),
    ...c.optionsAdded.map((x) =>
      d('field_option_added', null, x.option.name, {
        fieldId: x.fieldId,
        fieldName: x.fieldName,
        optionId: x.option.id,
      }),
    ),
    ...c.optionsRenamed.map((x) =>
      d('field_option_renamed', x.old, x.new, { fieldId: x.fieldId, fieldName: x.fieldName }),
    ),
    ...c.optionsDeleted.map((x) =>
      d('field_option_deleted', x.option.name, null, {
        fieldId: x.fieldId,
        fieldName: x.fieldName,
        optionId: x.option.id,
      }),
    ),
  ];
}

/** Removed fields and options, for pausing rules that use them. */
export function removedFieldRefs(c: FieldDefChanges): RemovedReferences {
  return {
    fields: c.deleted.map((x) => ({ id: x.id, name: x.def.name })),
    options: c.optionsDeleted.map((x) => ({
      fieldId: x.fieldId,
      id: x.option.id,
      name: x.option.name,
    })),
  };
}

const BATCH_TASKS = 200; // task update + History entry = 2 writes each

/**
 * Clear a deleted field (or one deleted option) from every task that has
 * it, with one History entry per task credited to the Owner, and a bulk
 * stamp so the clean-up never starts rules (A91). Returns the task count.
 */
export async function clearFieldValues(
  db: Firestore,
  input: {
    projectId: string;
    fieldId: string;
    def: FieldDef<unknown>;
    option?: FieldOption | null;
    actorId: string | null;
    eventKey: string;
  },
): Promise<number> {
  const tasks = db.collection(COL.projects).doc(input.projectId).collection(COL.tasks);
  const path = `fields.${input.fieldId}`;
  const snap = input.option
    ? await tasks.where(path, '==', input.option.id).get()
    : await tasks.where(path, '!=', null).get();
  const docs = snap.docs.filter((d) => {
    const v = (d.get('fields') as Doc | undefined)?.[input.fieldId];
    return v !== undefined && v !== null && (!input.option || v === input.option.id);
  });
  const reason = input.option ? 'option_deleted' : 'field_deleted';
  const stampKey = `${input.eventKey}_${input.fieldId}${input.option ? `_${input.option.id}` : ''}`;
  for (let i = 0; i < docs.length; i += BATCH_TASKS) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + BATCH_TASKS)) {
      const old = (d.get('fields') as Doc)[input.fieldId];
      batch.update(d.ref, {
        [path]: FieldValue.delete(),
        serverWrite: bulkStamp(reason, stampKey),
        ...(input.actorId ? { lastModifiedBy: input.actorId } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const auditId = `${stampKey}_${d.id}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
      batch.set(d.ref.collection(COL.audit).doc(auditId), {
        at: FieldValue.serverTimestamp(),
        actorId: input.actorId,
        actorKind: input.actorId ? 'user' : 'system',
        type: input.option ? 'field_option_deleted' : 'field_deleted',
        field: `custom:${input.fieldId}`,
        old: input.option ? input.option.id : old,
        new: null,
        meta: {
          fieldName: input.def.name,
          fieldType: input.def.type,
          oldLabel: input.option ? input.option.name : fieldValueLabel(input.def, old),
        },
      });
    }
    await batch.commit();
  }
  return docs.length;
}
