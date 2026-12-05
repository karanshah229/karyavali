/**
 * Project History sentences (ux-spec §16.3 "Member history", J12/J13), from
 * projects/{p}/audit events (shared `ProjectHistoryMeta`). Pure; names bold.
 */
import type { SentencePart } from '@/features/history/domain/history-sentences';
import { fmt } from '@/i18n';

import { MS } from '../strings';

export type ProjectEventLike = {
  id: string;
  type: string;
  actorId: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
};

export type ProjectSentence = {
  key: string;
  actorId: string | null;
  parts: SentencePart[];
  text: string;
};

type Ctx = { viewerId: string | null; nameOf(personId: string): string | null };

const H = MS.history;

function person(id: unknown, ctx: Ctx): string {
  if (typeof id !== 'string' || !id) return H.someone;
  if (id === ctx.viewerId) return H.you;
  return ctx.nameOf(id) ?? H.someone;
}

function roleWord(role: unknown): string {
  return role === 'viewer' ? H.roleViewer : H.roleMember;
}

/** Splits a template into parts, bolding {actor} and {name}. */
function build(template: string, vars: Record<string, string | number>): SentencePart[] {
  const parts: SentencePart[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (m.index > last) parts.push({ text: template.slice(last, m.index) });
    const key = m[1] ?? '';
    const value = key in vars ? String(vars[key]) : m[0];
    parts.push(key === 'actor' || key === 'name' ? { text: value, bold: true } : { text: value });
    last = m.index + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

function metaPerson(e: ProjectEventLike): unknown {
  return e.meta?.personId ?? e.new ?? e.old;
}

/** One sentence per event; unknown types are skipped (newer server, older app). */
export function projectHistorySentence(e: ProjectEventLike, ctx: Ctx): ProjectSentence | null {
  const actor = person(e.actorId, ctx);
  let template: string;
  const vars: Record<string, string | number> = { actor };
  switch (e.type) {
    case 'member_added':
      template = e.meta?.state === 'pending' ? H.addedPending : H.added;
      vars.name = person(metaPerson(e), ctx);
      vars.role = roleWord(e.meta?.role);
      break;
    case 'member_joined':
      template = H.joined;
      vars.name = person(e.meta?.personId ?? e.actorId, ctx);
      break;
    case 'member_role_changed':
      template = H.roleChanged;
      vars.name = person(e.meta?.personId, ctx);
      vars.role = roleWord(e.new);
      break;
    case 'member_removed': {
      const n = Number(e.meta?.unassignedCount ?? 0);
      template = n > 0 ? H.removedUnassigned : H.removed;
      vars.name = person(e.meta?.personId ?? e.old, ctx);
      vars.n = n;
      break;
    }
    case 'member_left':
      template = H.left;
      vars.name = person(e.meta?.personId ?? e.actorId, ctx);
      break;
    case 'owner_transferred':
      template = H.owner;
      vars.name = person(e.meta?.toPersonId ?? e.new, ctx);
      break;
    case 'default_completion_changed':
      template = e.new === 'all' ? H.defaultAll : H.defaultAny;
      break;
    default:
      return null;
  }
  const parts = build(template, vars);
  return { key: e.id, actorId: e.actorId, parts, text: fmt(template, vars) };
}

export function projectHistorySentences(
  events: readonly ProjectEventLike[],
  ctx: Ctx,
): ProjectSentence[] {
  return events
    .map((e) => projectHistorySentence(e, ctx))
    .filter((s): s is ProjectSentence => s !== null);
}
