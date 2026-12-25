import { foldText } from './text';

/**
 * The @mention suggestion list (ux-spec 12.4.7, E37) and the "can't see this task" check. Pure.
 *
 * Order: people who can see the task (assignees, then members), then contacts on Karyavali, then
 * contacts not on Karyavali yet. A task-only assignee cannot read the member list, so their first
 * group is only the people on the task (assignees, creator, commenters), "On this task".
 */

export type MentionCandidate = {
  personId: string;
  name: string;
  avatarUrl: string | null;
  dormant: boolean;
  subtitle: 'member' | 'assignee' | 'onTask' | 'onApp' | 'notOnApp';
};

export type MentionInput = {
  viewerId: string | null;
  taskOnly: boolean;
  assigneeIds: readonly string[];
  creatorId: string;
  commenterIds: readonly string[];
  /** Project members (empty for task-only viewers, who cannot read them). */
  memberIds: readonly string[];
  /** Contacts with a known personId. */
  contacts: readonly { personId: string; name: string; avatarUrl: string | null; onApp: boolean }[];
  person(personId: string): { name: string; avatarUrl: string | null; dormant: boolean };
};

export const MENTION_ROWS = 5;

export function mentionCandidates(input: MentionInput, query: string): MentionCandidate[] {
  const out: MentionCandidate[] = [];
  const seen = new Set<string>(input.viewerId ? [input.viewerId] : []);
  const push = (
    personId: string,
    subtitle: MentionCandidate['subtitle'],
    known?: { name: string; avatarUrl: string | null; dormant: boolean },
  ) => {
    if (!personId || seen.has(personId)) return;
    seen.add(personId);
    const p = known ?? input.person(personId);
    out.push({ personId, name: p.name, avatarUrl: p.avatarUrl, dormant: p.dormant, subtitle });
  };
  if (input.taskOnly) {
    for (const id of [...input.assigneeIds, input.creatorId, ...input.commenterIds])
      push(id, 'onTask');
  } else {
    for (const id of input.assigneeIds) push(id, 'assignee');
    for (const id of input.memberIds) push(id, 'member');
  }
  for (const c of input.contacts.filter((c) => c.onApp))
    push(c.personId, 'onApp', { name: c.name, avatarUrl: c.avatarUrl, dormant: false });
  for (const c of input.contacts.filter((c) => !c.onApp))
    push(c.personId, 'notOnApp', { name: c.name, avatarUrl: c.avatarUrl, dormant: true });
  const q = foldText(query.trim());
  if (!q) return out;
  return out.filter(
    (c) =>
      foldText(c.name)
        .split(/\s+/)
        .some((w) => w.startsWith(q)) || foldText(c.name).startsWith(q),
  );
}

export type MentionWarning =
  | { kind: 'owner'; personIds: string[] }
  | { kind: 'cantSee'; personIds: string[] }
  | { kind: 'maySee'; personIds: string[] };

/**
 * Before sending: people mentioned who can't see the task (not a member, not on the task). For a
 * task-only sender, anyone not on the task "may not be able to see" it (they can't know).
 */
export function mentionWarning(input: {
  mentionedIds: readonly string[];
  viewerId: string | null;
  taskOnly: boolean;
  isOwner: boolean;
  personal: boolean;
  memberIds: readonly string[];
  assigneeIds: readonly string[];
  responsibleIds: readonly string[];
  /** Assigned to a task above it: they see it, and hear about a mention (KD-77). */
  inheritedIds?: readonly string[];
}): MentionWarning | null {
  const onTask = new Set([
    ...input.assigneeIds,
    ...input.responsibleIds,
    ...(input.inheritedIds ?? []),
  ]);
  const members = new Set(input.memberIds);
  const others = input.mentionedIds.filter((id) => id !== input.viewerId && !onTask.has(id));
  if (input.taskOnly) return others.length ? { kind: 'maySee', personIds: others } : null;
  const cant = others.filter((id) => !members.has(id));
  if (cant.length === 0) return null;
  if (input.isOwner && !input.personal) return { kind: 'owner', personIds: cant };
  return { kind: 'cantSee', personIds: cant };
}

/**
 * Default activity tab (12.4.6): Comments when the task has comments or more than one person is
 * involved (assignees other than you, or a shared project); otherwise History.
 */
export function defaultActivityTab(input: {
  commentCount: number;
  viewerId: string | null;
  assigneeIds: readonly string[];
  memberCount: number;
}): 'comments' | 'history' {
  if (input.commentCount > 0) return 'comments';
  if (input.assigneeIds.some((id) => id !== input.viewerId)) return 'comments';
  if (input.memberCount > 1) return 'comments';
  return 'history';
}
