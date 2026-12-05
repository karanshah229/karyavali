/**
 * Automation rules on the phone (ux-spec 12B.7–12B.9, data-model E71–E72): live reads of
 * `projects/{p}/rules` (Owners and Members read; the Owner writes) and the Owner's recent runs,
 * and the Owner's writes through the shared builders (`buildRule`, `updateRule`,
 * `setRuleEnabled`, `moveRule`). Writes are never awaited (offline-first; "Waiting to sync").
 */
import {
  collection,
  deleteDoc,
  doc,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  buildRule,
  COL,
  keyBetween,
  moveRule as moveRulePatch,
  paths,
  RULE_LIMITS,
  setRuleEnabled,
  updateRule,
  type RuleDoc,
  type RuleInput,
  type RuleProjectContext,
  type RuleRunDoc,
  type TimestampLike,
} from '@karyavali/shared';

import { millis } from '@/data/mappers';
import { useLiveDoc, useLiveQuery } from '@/data/subscribe';
import type { DocState, ListState, SyncMeta } from '@/data/types';
import { commit } from '@/data/write';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

export type RuleView = RuleDoc<TimestampLike> & SyncMeta & { id: string };
export type RunView = RuleRunDoc<TimestampLike> & { id: string; atMs: number | null };

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

function toRule(id: string, d: Partial<RuleDoc<TimestampLike>>, meta: SyncMeta): RuleView | null {
  if (typeof d.name !== 'string' || !d.trigger) return null;
  return {
    ...(d as RuleDoc<TimestampLike>),
    id,
    enabled: d.enabled !== false,
    order: typeof d.order === 'string' ? d.order : 'a0',
    conditions: Array.isArray(d.conditions) ? d.conditions : [],
    actions: Array.isArray(d.actions) ? d.actions : [],
    state: d.state === 'paused' ? 'paused' : 'active',
    pausedReason: d.pausedReason ?? null,
    ...meta,
  };
}

/** Rules of a project in run order (J20, J5 counts). Pass null to skip. */
export function useRules(projectId: string | null | undefined): ListState<RuleView> {
  const state = useLiveQuery(
    projectId ? `rules:${projectId}` : null,
    () =>
      query(
        collection(db(), `${paths.project(projectId as string)}/${COL.rules}`),
        orderBy('order', 'asc'),
      ),
    (d, meta) => toRule(d.id, d.data() as Partial<RuleDoc<TimestampLike>>, meta),
  );
  return state;
}

/** One rule (J21 edit; `missing` = deleted on another phone). */
export function useRule(
  projectId: string | null | undefined,
  ruleId: string | null | undefined,
): DocState<RuleView> {
  return useLiveDoc(
    projectId && ruleId ? `rule:${projectId}/${ruleId}` : null,
    () => doc(db(), paths.rule(projectId as string, ruleId as string)),
    (d, meta) => toRule(d.id, (d.data() ?? {}) as Partial<RuleDoc<TimestampLike>>, meta),
    { retry: false },
  );
}

/** J21 "RECENT RUNS": newest 20 (Owner only). */
export function useRuleRuns(
  projectId: string | null | undefined,
  ruleId: string | null | undefined,
): ListState<RunView> {
  return useLiveQuery(
    projectId && ruleId ? `rule-runs:${projectId}/${ruleId}` : null,
    () =>
      query(
        collection(db(), `${paths.rule(projectId as string, ruleId as string)}/${COL.runs}`),
        orderBy('at', 'desc'),
        limit(RULE_LIMITS.shownRuns),
      ),
    (d) => {
      const data = d.data() as RuleRunDoc<TimestampLike>;
      return { ...data, id: d.id, atMs: millis(data.at ?? null) };
    },
  );
}

const rulesPath = (projectId: string) => `${paths.project(projectId)}/${COL.rules}`;

/** J21 "Save" on a new rule: appended after the last one. Returns its id. */
export function createRule(
  projectId: string,
  input: RuleInput & { sentence: string },
  project: RuleProjectContext,
  existing: readonly Pick<RuleView, 'order'>[],
): string {
  const ruleId = doc(collection(db(), rulesPath(projectId))).id;
  const last = existing.reduce<string | null>(
    (max, r) => (max === null || r.order > max ? r.order : max),
    null,
  );
  const docData = buildRule(
    { ...input, order: keyBetween(last, null) },
    project,
    requirePid(),
    serverTimestamp() as unknown,
  );
  commit(setDoc(doc(db(), paths.rule(projectId, ruleId)), docData as DocumentData), {
    label: 'Add rule',
    projectId,
  });
  return ruleId;
}

/** J21 "Save" on an existing rule (also clears a pause once fixed). */
export function saveRule(
  projectId: string,
  ruleId: string,
  input: RuleInput & { sentence: string },
  project: RuleProjectContext,
): void {
  const patch = updateRule(input, project, requirePid(), serverTimestamp() as unknown);
  commit(updateDoc(doc(db(), paths.rule(projectId, ruleId)), patch as DocumentData), {
    label: 'Edit rule',
    projectId,
  });
}

/**
 * J20 switch. Returns false when the rule can't be turned on from the switch (paused for a
 * reason other than "it ran too often": the caller opens J21 instead).
 */
export function toggleRule(
  projectId: string,
  rule: Pick<RuleView, 'id' | 'state' | 'pausedReason'>,
  enabled: boolean,
): boolean {
  const patch = setRuleEnabled(rule, enabled, requirePid(), serverTimestamp() as unknown);
  if (!patch) return false;
  commit(updateDoc(doc(db(), paths.rule(projectId, rule.id)), patch as DocumentData), {
    label: enabled ? 'Turn on rule' : 'Turn off rule',
    projectId,
  });
  return true;
}

/** J20 "Move up" / "Move down": new order key between the neighbours. */
export function moveRuleTo(
  projectId: string,
  rules: readonly Pick<RuleView, 'id' | 'order'>[],
  ruleId: string,
  toIndex: number,
): void {
  const others = rules.filter((r) => r.id !== ruleId);
  const i = Math.max(0, Math.min(others.length, toIndex));
  const order = keyBetween(others[i - 1]?.order ?? null, others[i]?.order ?? null);
  commit(
    updateDoc(
      doc(db(), paths.rule(projectId, ruleId)),
      moveRulePatch(order, requirePid(), serverTimestamp() as unknown) as DocumentData,
    ),
    { label: 'Move rule', projectId },
  );
}

/** J20 / J21 "Delete". Changes the rule already made stay. */
export function deleteRule(projectId: string, ruleId: string): void {
  commit(deleteDoc(doc(db(), paths.rule(projectId, ruleId))), { label: 'Delete rule', projectId });
}
