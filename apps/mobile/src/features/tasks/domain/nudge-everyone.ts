/**
 * KD-49 "Nudge everyone" (ux-spec 12.4.13): pure texts for the J3 ⋯ item, its confirm and the
 * WhatsApp message for people not on Karyavali yet. Unit-tested in nudge-everyone.test.ts.
 */
import type { ProjectNudgeErrorCode } from '@karyavali/shared';

import { LINKS } from '@/constants/links';
import { fmt, plural } from '@/i18n';

import { NES } from '../nudge-everyone-strings';

/** Most task titles listed in one WhatsApp message. */
export const WHATSAPP_TASK_LIMIT = 10;

/** Second line of the ⋯ item (why it is dimmed, or whom it reaches). */
export function nudgeEveryoneDetail(args: {
  blocker: Exclude<ProjectNudgeErrorCode, 'not_found' | 'not_on_app'> | null;
  people: number;
  notOnApp: number;
}): string {
  if (args.blocker === 'already_nudged') return NES.wait;
  if (args.blocker === 'no_tasks') return NES.nothing;
  if (args.people === 0) return plural(args.notOnApp, NES.menuWhatsApp);
  return plural(args.people, NES.menuFor);
}

/** "Nudge 6 people about 11 open tasks?" and its body. */
export function nudgeEveryoneConfirm(args: { people: number; tasks: number; notOnApp: number }): {
  title: string;
  body: string;
} {
  const C = NES.confirm;
  return {
    title: fmt(C.title, {
      people: plural(args.people, C.people),
      tasks: plural(args.tasks, C.tasks),
    }),
    body: [C.body, args.notOnApp > 0 ? plural(args.notOnApp, C.notOnApp) : null]
      .filter(Boolean)
      .join(' '),
  };
}

/** The WhatsApp message for one person not on Karyavali yet (install link last). */
export function nudgeWhatsAppMessage(args: {
  name: string;
  /** null: tasks of several projects. */
  projectName: string | null;
  titles: readonly string[];
  appLink?: string;
}): string {
  const shown = args.titles.slice(0, WHATSAPP_TASK_LIMIT).map((t) => `• ${t}`);
  const rest = args.titles.length - shown.length;
  if (rest > 0) shown.push(fmt(NES.whatsApp.more, { n: rest }));
  return fmt(args.projectName === null ? NES.whatsApp.messageMixed : NES.whatsApp.message, {
    name: args.name,
    project: args.projectName ?? '',
    list: shown.join('\n'),
    link: args.appLink ?? LINKS.appLink,
  });
}
