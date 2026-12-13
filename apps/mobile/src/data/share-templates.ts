import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  buildShareTemplate,
  buildShareTemplateUse,
  COL,
  editShareTemplate,
  paths,
  shareTemplateUseId,
  type ShareTemplate,
  type ShareTemplateScope,
  type ShareTemplateTarget,
  type ShareTemplateUse,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { millis } from './mappers';
import { newId } from './mutations';
import { useLiveQuery } from './subscribe';
import { commit } from './write';

import type { ListState, SyncMeta } from './types';

/**
 * WhatsApp templates (F-4d ix, D11; data-model "WhatsApp templates"): personal docs at
 * people/{pid}/shareTemplates and people/{pid}/shareTemplateUses. Never shared with project
 * members. Builders throw ContractError (empty or long name/body, over 20 templates).
 */

export type ShareTemplateDoc = SyncMeta & {
  id: string;
  name: string;
  body: string;
  copiedFrom: string | null;
  createdAtMs: number | null;
};

export type ShareTemplateUseDoc = SyncMeta & {
  id: string;
  scope: ShareTemplateScope;
  projectId: string | null;
  statusId: string | null;
  taskId: string | null;
  templateId: string;
};

const SCOPES: readonly string[] = ['global', 'project', 'status', 'task'];
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export function toShareTemplateDoc(
  id: string,
  d: Partial<ShareTemplate<TimestampLike>>,
  meta: SyncMeta,
): ShareTemplateDoc | null {
  if (typeof d.name !== 'string' || typeof d.body !== 'string') return null;
  return {
    id,
    name: d.name,
    body: d.body,
    copiedFrom: str(d.copiedFrom),
    createdAtMs: millis(d.createdAt ?? null),
    ...meta,
  };
}

export function toShareTemplateUseDoc(
  id: string,
  d: Partial<ShareTemplateUse<TimestampLike>>,
  meta: SyncMeta,
): ShareTemplateUseDoc | null {
  const templateId = str(d.templateId);
  if (!templateId || typeof d.scope !== 'string' || !SCOPES.includes(d.scope)) return null;
  return {
    id,
    scope: d.scope,
    projectId: str(d.projectId),
    statusId: str(d.statusId),
    taskId: str(d.taskId),
    templateId,
    ...meta,
  };
}

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

/** My own templates, oldest first (a new one without server time sorts last). */
export function useShareTemplates(): ListState<ShareTemplateDoc> {
  const pid = useAuthStore((s) => s.pid);
  const state = useLiveQuery(
    pid ? `share-templates:${pid}` : null,
    () => collection(db(), `${paths.person(pid as string)}/${COL.shareTemplates}`),
    (d, meta) => toShareTemplateDoc(d.id, d.data() as Partial<ShareTemplate<TimestampLike>>, meta),
  );
  const data = React.useMemo(
    () =>
      [...state.data].sort(
        (a, b) =>
          (a.createdAtMs ?? Number.MAX_SAFE_INTEGER) - (b.createdAtMs ?? Number.MAX_SAFE_INTEGER),
      ),
    [state.data],
  );
  return { ...state, data };
}

/** Where my templates are used (every place). */
export function useShareTemplateUses(): ListState<ShareTemplateUseDoc> {
  const pid = useAuthStore((s) => s.pid);
  return useLiveQuery(
    pid ? `share-template-uses:${pid}` : null,
    () => collection(db(), `${paths.person(pid as string)}/${COL.shareTemplateUses}`),
    (d, meta) =>
      toShareTemplateUseDoc(d.id, d.data() as Partial<ShareTemplateUse<TimestampLike>>, meta),
  );
}

/** "Create" (new or copy). Returns the new id. Throws ContractError. */
export function createShareTemplate(input: {
  name: string;
  body: string;
  copiedFrom?: string | null;
  existingCount: number;
}): string {
  const pid = requirePid();
  const data = buildShareTemplate<unknown>(input, serverTimestamp());
  const id = newId(`${paths.person(pid)}/${COL.shareTemplates}`);
  commit(setDoc(doc(db(), paths.shareTemplate(pid, id)), data as DocumentData), {
    label: 'New template',
  });
  return id;
}

/** Autosave of the name or the body. Throws ContractError (empty or too long). */
export function updateShareTemplate(id: string, patch: { name?: string; body?: string }): void {
  const pid = requirePid();
  const data = editShareTemplate<unknown>(patch, serverTimestamp());
  commit(updateDoc(doc(db(), paths.shareTemplate(pid, id)), data as DocumentData), {
    label: 'Edit template',
  });
}

/** "Delete" (after the alert): the template and every place it was used (they fall back). */
export function deleteShareTemplate(id: string, uses: readonly ShareTemplateUseDoc[]): void {
  const pid = requirePid();
  const batch = writeBatch(db());
  batch.delete(doc(db(), paths.shareTemplate(pid, id)));
  for (const u of uses) {
    if (u.templateId === id) batch.delete(doc(db(), paths.shareTemplateUse(pid, u.id)));
  }
  commit(batch.commit(), { label: 'Delete template' });
}

/** Use a template at a place; `null` = back to the default there (the use is removed). */
export function setShareTemplateUse(target: ShareTemplateTarget, templateId: string | null): void {
  const pid = requirePid();
  if (templateId === null) {
    commit(deleteDoc(doc(db(), paths.shareTemplateUse(pid, shareTemplateUseId(target)))), {
      label: 'Template',
    });
    return;
  }
  const u = buildShareTemplateUse<unknown>(target, templateId, serverTimestamp());
  commit(setDoc(doc(db(), paths.shareTemplateUse(pid, u.id)), u.data as DocumentData), {
    label: 'Template',
  });
}
