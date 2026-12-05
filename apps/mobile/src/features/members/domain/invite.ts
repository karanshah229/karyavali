/** Invite texts (ux-spec 12.13) and the T3 invite banner sentence (12.4.3). Pure. */
import { LINKS } from '@/constants/links';
import { fmt } from '@/i18n';

import { MS } from '../strings';

export type InviteKind =
  { kind: 'project'; project: string } | { kind: 'task'; task: string } | { kind: 'general' };

/** Prefilled share-sheet message. No greeting (12.13). */
export function inviteMessage(invite: InviteKind, appLink: string = LINKS.appLink): string {
  switch (invite.kind) {
    case 'project':
      return fmt(MS.invite.project, { project: invite.project, appLink });
    case 'task':
      return fmt(MS.invite.task, { task: invite.task, appLink });
    case 'general':
      return fmt(MS.invite.general, { appLink });
  }
}

/** "Rajesh isn't…" · "Rajesh and Priya aren't…" · "3 people aren't…". */
export function inviteBannerText(names: readonly string[]): string {
  if (names.length === 1) return fmt(MS.banner.one, { name: names[0] ?? '' });
  if (names.length === 2) return fmt(MS.banner.two, { a: names[0] ?? '', b: names[1] ?? '' });
  return fmt(MS.banner.many, { n: names.length });
}

/** Key for "Not now": the task plus the people it was dismissed for. */
export function bannerDismissKey(taskId: string, personIds: readonly string[]): string {
  return `${taskId}:${[...personIds].sort().join(',')}`;
}
