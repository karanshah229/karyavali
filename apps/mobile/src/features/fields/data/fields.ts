/**
 * Custom field writes (ux-spec 12B.3–12B.5, data-model E63–E66). Definitions are Owner patches on
 * the project; values are editor patches on the task. Patches come from the shared builders
 * (`addFieldDef`, `setTaskField`…) with `now = serverTimestamp()`; clears use Firestore's
 * `deleteField()` sentinel. Never awaited (offline-first): `commit()` records a rejection.
 */
import {
  collection,
  deleteField,
  doc,
  serverTimestamp,
  updateDoc,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  addFieldDef,
  COL,
  deleteFieldDef,
  moveFieldDef,
  paths,
  renameFieldDef,
  setFieldDefOptions,
  setTaskField,
  type FieldOption,
  type FieldType,
  type FieldValue,
} from '@karyavali/shared';

import type { ProjectDoc, TaskDoc } from '@/data/types';
import { commit } from '@/data/write';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

function writeProject(projectId: string, patch: DocumentData, label: string) {
  commit(updateDoc(doc(db(), paths.project(projectId)), patch), { label, projectId });
}

/** A new id for a field or an option (never reused). */
export function newFieldId(): string {
  return doc(collection(db(), COL.projects)).id.slice(0, 16);
}

type Project = Pick<ProjectDoc, 'id' | 'fieldDefs'>;

/** J19 "Add": a new field at the end. Returns its id. */
export function addField(
  project: Project,
  input: { name: string; type: FieldType; options?: readonly FieldOption[] },
): string {
  const fieldId = newFieldId();
  const patch = addFieldDef(
    project,
    { fieldId, ...input },
    requirePid(),
    serverTimestamp() as unknown,
  );
  writeProject(project.id, patch, 'Add field');
  return fieldId;
}

/** J19 "Save": rename and/or replace the options of a field. */
export function saveField(
  project: Project,
  fieldId: string,
  change: { name?: string; options?: readonly FieldOption[] },
): void {
  const pid = requirePid();
  const now = serverTimestamp() as unknown;
  let patch: DocumentData = {};
  if (change.name !== undefined)
    patch = { ...patch, ...renameFieldDef(project, fieldId, change.name, pid, now) };
  if (change.options !== undefined)
    patch = { ...patch, ...setFieldDefOptions(project, fieldId, change.options, pid, now) };
  if (Object.keys(patch).length) writeProject(project.id, patch, 'Edit field');
}

/** J18 drag / "Move up" / "Move down". */
export function moveField(project: Project, fieldId: string, toIndex: number): void {
  writeProject(
    project.id,
    moveFieldDef(project, fieldId, toIndex, requirePid(), serverTimestamp() as unknown),
    'Move field',
  );
}

/** J18 / J19 "Delete" (soft; a Function clears the values with History and pauses rules). */
export function removeField(project: Project, fieldId: string): void {
  writeProject(
    project.id,
    deleteFieldDef(project, fieldId, requirePid(), serverTimestamp() as unknown),
    'Delete field',
  );
}

/** T3 row / Table cell: set (or clear with null) one field value. */
export function setFieldValue(
  project: Project,
  task: Pick<TaskDoc, 'id' | 'projectId'>,
  fieldId: string,
  value: FieldValue | null,
): void {
  const patch = setTaskField(
    project,
    fieldId,
    value,
    requirePid(),
    deleteField(),
    serverTimestamp() as unknown,
  );
  commit(updateDoc(doc(db(), paths.task(task.projectId, task.id)), patch), {
    label: 'Edit field',
    projectId: task.projectId,
    taskId: task.id,
  });
}
