import { router } from 'expo-router';

import { DEFAULT_FILTERS } from '@/data/board';
import { useBoardPrefs } from '@/features/board/stores/board-prefs';
import { importHref } from '@/features/import-export/navigation';
import { useMyTasksOptions } from '@/features/my-tasks/stores/my-tasks-options';
import { useNumberChange } from '@/features/number-change/stores/number-change';
import { editRuleHref } from '@/features/rules/navigation';
import { HOME_PATH } from '@/features/session/home-route';
import { NO_PICKS } from '@/features/tasks/domain/project-people';
import { taskHref } from '@/features/tasks/navigation';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';

import type { InboxTarget } from './domain/inbox-view';

/** URL of the Inbox tab root ((app)/(tabs)/(inbox)/inbox). */
export const INBOX_PATH = '/inbox';

type Nav = { push(href: never): void };

/**
 * Opens what an Inbox row or a push points at (12.3 tap rules): task → T3 (comment rows carry
 * the comment id), project events → J3 (J3 shows its unavailable state after removal), number
 * change → P8.
 */
export function openInboxTarget(nav: Nav, target: InboxTarget): void {
  switch (target.kind) {
    case 'task': {
      const href = taskHref(target.projectId, target.taskId);
      nav.push(
        (target.commentId
          ? { ...href, params: { ...href.params, commentId: target.commentId } }
          : href) as never,
      );
      return;
    }
    case 'project':
      nav.push({
        pathname: '/project/[projectId]',
        params: { projectId: target.projectId },
      } as never);
      return;
    case 'project-mine': {
      // KD-49: the project with the People filter set to me (like J12 "Show their tasks").
      const me = useAuthStore.getState().pid;
      if (me)
        useBoardPrefs.getState().setFilters(target.projectId, {
          ...DEFAULT_FILTERS,
          ...useBoardPrefs.getState().byProject[target.projectId]?.filters,
          assigneeIds: [me],
        });
      nav.push({
        pathname: '/project/[projectId]',
        params: { projectId: target.projectId },
      } as never);
      return;
    }
    case 'task-list':
      nav.push({ pathname: '/changed-tasks/[itemId]', params: { itemId: target.itemId } } as never);
      return;
    case 'rule':
      nav.push(editRuleHref(target.projectId, target.ruleId) as never);
      return;
    case 'import':
      nav.push(importHref(target.importId) as never);
      return;
    case 'number':
      if (target.oldPhoneE164 && target.newPhoneE164)
        useNumberChange.getState().open({
          personId: target.personId,
          contactName: target.contactName,
          oldPhoneE164: target.oldPhoneE164,
          newPhoneE164: target.newPhoneE164,
          inboxItemId: target.itemId,
        });
      return;
    case 'my-tasks': {
      // M3 daily summary (12A.15): switch to My Tasks. KD-91: to what waits for my approval, or away
      // from it when the row is about my own tasks.
      const me = useAuthStore.getState().pid;
      const { show, set } = useMyTasksOptions.getState();
      if (me && target.toApprove) set(me, { show: 'to_approve', ...NO_PICKS });
      else if (me && show === 'to_approve') set(me, { show: 'mine' });
      useUiStore.getState().setLastTab('my-tasks');
      router.navigate(HOME_PATH as never);
      return;
    }
    case 'none':
      return;
  }
}
