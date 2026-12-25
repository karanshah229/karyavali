import { doc, writeBatch } from '@react-native-firebase/firestore';
import { AccessibilityInfo } from 'react-native';

import {
  BULK_BATCH,
  buildPin,
  isValidOrderKey,
  keysBetween,
  paths,
  pinId,
} from '@karyavali/shared';

import { toast } from '@/components/ui/toast';
import type { Pin, TaskDoc } from '@/data/types';
import { commit } from '@/data/write';
import { plural } from '@/i18n';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { chunk } from './bulk-write';
import { BKS } from '../strings';

/**
 * Pins or unpins several tasks (KD-60). Pins are the person's own documents, not a change of the
 * tasks: no bulk change record, no History, nobody is told. New pins go last, in the order given.
 */
export function pinMany(
  tasks: readonly Pick<TaskDoc, 'projectId' | 'id'>[],
  pinned: boolean,
  pins: readonly Pin[],
): void {
  const pid = useAuthStore.getState().pid;
  if (!pid || tasks.length === 0) return;
  const last = pins
    .filter((p) => p.kind === 'task' && isValidOrderKey(p.order))
    .reduce<string | null>((max, p) => (max === null || p.order > max ? p.order : max), null);
  const orders = pinned ? keysBetween(last, null, tasks.length) : [];
  const writes = tasks.map((task, i) => ({ task, order: orders[i] ?? '' }));
  for (const group of chunk(writes, BULK_BATCH)) {
    const batch = writeBatch(db());
    for (const { task, order } of group) {
      const { projectId, id: taskId } = task;
      const ref = doc(db(), paths.pin(pid, pinId('task', projectId, taskId)));
      if (pinned) batch.set(ref, buildPin({ kind: 'task', projectId, taskId, order }));
      else batch.delete(ref);
    }
    commit(batch.commit(), { label: pinned ? 'Pin' : 'Unpin' });
  }
  const R = BKS.result;
  const text = plural(
    tasks.length,
    pinned ? { one: R.pinnedOne, other: R.pinned } : { one: R.unpinnedOne, other: R.unpinned },
  );
  toast(text);
  AccessibilityInfo.announceForAccessibility(text);
}
