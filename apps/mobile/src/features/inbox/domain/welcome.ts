/**
 * Dormant first sign-in welcome card (ux-spec 12.13, E31): built from Inbox rows created before
 * the person signed up. Pure.
 */
import { fmt } from '@/i18n';

import { IS } from '../strings';
import {
  eventSegments,
  segmentsOf,
  type InboxDoc,
  type SentenceContext,
  type Segment,
} from './inbox-view';

const WELCOME_TYPES = new Set(['added_to_project', 'assigned', 'assigned_tasks', 'mentioned']);
export const WELCOME_MAX_LINES = 3;

export type WelcomeModel = {
  title: string;
  lines: Segment[][];
  /** "and {n} more in your Inbox", or null. */
  more: string | null;
};

/** One line of the card. Unlike a row of the Inbox, it has no title: it names the task. */
function lineOf(item: InboxDoc, ctx: SentenceContext): Segment[] {
  const actorId = item.actorIds[0] ?? null;
  const { ruleName, taskTitle } = item.meta;
  const vars = { actor: actorId ? ctx.nameOf(actorId) : IS.someone, task: taskTitle || IS.aTask };
  if (item.type === 'mentioned') return segmentsOf(IS.welcome.mentioned, vars);
  if (item.type !== 'assigned') return eventSegments(item.type, actorId, item.meta, ctx);
  return ruleName && !actorId
    ? segmentsOf(IS.welcome.assigned_by_rule, { ...vars, rule: ruleName })
    : segmentsOf(IS.welcome.assigned, vars);
}

/** Null when there is nothing from before sign-up worth a card. */
export function welcomeModel(
  itemsBeforeClaim: readonly InboxDoc[],
  ctx: SentenceContext,
): WelcomeModel | null {
  const items = itemsBeforeClaim.filter((i) => WELCOME_TYPES.has(i.type));
  if (items.length === 0) return null;
  const actors = [...new Set(items.flatMap((i) => i.actorIds))];
  const title =
    actors.length === 1
      ? fmt(IS.welcome.one, { name: ctx.nameOf(actors[0] as string) })
      : fmt(IS.welcome.many, { n: Math.max(actors.length, 2) });
  const lines = items.slice(0, WELCOME_MAX_LINES).map((i) => lineOf(i, ctx));
  const rest = itemsBeforeClaim.length - lines.length;
  return { title, lines, more: rest > 0 ? fmt(IS.welcome.more, { n: rest }) : null };
}
