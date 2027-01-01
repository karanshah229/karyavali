import type { PersonRow } from '@/features/contacts/domain/people';

import { buildDirectory } from './directory';
import { bannerDismissKey, inviteBannerText, inviteMessage } from './invite';
import {
  assignmentCounts,
  buildMemberRows,
  buildTaskOnlyRows,
  facepile,
  leaveOutcome,
  memberRowMenu,
  taskOnlyRowMenu,
  transferCandidates,
  type MemberLike,
} from './members';
import {
  addNumberCandidate,
  buildPickerSections,
  MAX_ASSIGNEES,
  nonMembers,
  selectionChanged,
  showAlsoAdd,
  toggleSelection,
  withNames,
  type PickedPerson,
} from './picker';
import {
  matchesProjectFilter,
  projectHistorySentence,
  projectHistorySentences,
} from './project-history';

const names: Record<string, string> = {
  me: 'Karan',
  amit: 'Amit',
  rajesh: 'Rajesh',
  priya: 'Priya',
  zoe: 'Zoe',
};
const nameOf = (id: string) => names[id] ?? id;

const members: MemberLike[] = [
  { personId: 'zoe', role: 'viewer', state: 'active' },
  { personId: 'rajesh', role: 'member', state: 'pending' },
  { personId: 'priya', role: 'member', state: 'active' },
  { personId: 'amit', role: 'owner', state: 'active' },
  { personId: 'me', role: 'member', state: 'active' },
];

describe('J12 member rows', () => {
  it('orders You, Owner, Members, Viewers, Pending', () => {
    const rows = buildMemberRows(members, 'me', nameOf);
    expect(rows.map((r) => r.personId)).toEqual(['me', 'amit', 'priya', 'zoe', 'rajesh']);
    expect(rows[0]?.isYou).toBe(true);
    expect(rows[4]?.pending).toBe(true);
  });

  it('gives row menus by viewer role (12.10 table)', () => {
    const rows = buildMemberRows(members, 'me', nameOf);
    const [me, owner, priya, , rajesh] = rows;
    // Member viewing: own row = leave, others = no menu.
    // Leave moved to Project settings › Danger (F-5o): your own row has no menu.
    expect(memberRowMenu('member', me!)).toEqual([]);
    expect(memberRowMenu('viewer', me!)).toEqual([]);
    expect(memberRowMenu('member', priya!)).toEqual([]);
    // Owner viewing.
    expect(memberRowMenu('owner', priya!)).toEqual(['role-member', 'role-viewer', 'remove']);
    expect(memberRowMenu('owner', rajesh!)).toContain('send-invite');
    expect(memberRowMenu('owner', owner!)).toEqual([]);
    expect(memberRowMenu('owner', { ...me!, role: 'owner' })).toEqual([]);
    const own = { taskCount: 2, removed: false };
    const change = ['add-member', 'add-viewer'];
    expect(taskOnlyRowMenu('owner', own, true)).toEqual([...change, 'show-tasks', 'remove']);
    expect(taskOnlyRowMenu('owner', { ...own, taskCount: 0 }, true)).toEqual([...change, 'remove']);
    // Out already; or a server from before KD-103, which can't remove them.
    expect(taskOnlyRowMenu('owner', { ...own, removed: true }, true)).not.toContain('remove');
    expect(taskOnlyRowMenu('owner', own, false)).not.toContain('remove');
    for (const role of ['member', 'viewer', null] as const) {
      expect(taskOnlyRowMenu(role, own, true)).toEqual(['show-tasks']);
      expect(taskOnlyRowMenu(role, { ...own, taskCount: 0 }, true)).toEqual([]);
    }
  });

  it('picks the Leave alert', () => {
    expect(leaveOutcome('member', members, 'me')).toBe('confirm');
    expect(leaveOutcome('owner', members, 'amit')).toBe('transfer-first');
    expect(
      leaveOutcome('owner', [{ personId: 'amit', role: 'owner', state: 'active' }], 'amit'),
    ).toBe('alone');
  });

  it('lists only active others for transfer', () => {
    expect(transferCandidates(members, 'amit').map((m) => m.personId)).toEqual([
      'zoe',
      'priya',
      'me',
    ]);
  });

  it('counts assignments and builds task-only rows', () => {
    const counts = assignmentCounts([
      { assigneeIds: ['x', 'amit'] },
      { assigneeIds: ['x'] },
      { assigneeIds: ['y'], deletedAt: 1 },
    ]);
    expect(counts.get('x')).toBe(2);
    expect(counts.get('y')).toBeUndefined();
    // A card from before KD-103.
    const rows = buildTaskOnlyRows({ taskAccessIds: ['x', 'gone'] }, ['amit'], counts, nameOf);
    expect(rows).toEqual([{ personId: 'x', name: 'x', taskCount: 2, removed: false }]);
  });

  it('lists who is in with own tasks only, also without a task, then who was removed (KD-103)', () => {
    const counts = new Map([
      ['out', 1],
      ['in', 2],
      ['amit', 1],
      ['new', 1],
    ]);
    const card = { taskAccessIds: ['in', 'out', 'creator'], taskPeopleIds: ['in', 'idle', 'amit'] };
    expect(buildTaskOnlyRows(card, ['amit'], counts, nameOf)).toEqual([
      { personId: 'idle', name: 'idle', taskCount: 0, removed: false },
      { personId: 'in', name: 'in', taskCount: 2, removed: false },
      // Assigned a moment ago: the card does not know them yet.
      { personId: 'new', name: 'new', taskCount: 1, removed: false },
      { personId: 'out', name: 'out', taskCount: 1, removed: true },
    ]);
  });

  it('caps the facepile at 3', () => {
    expect(facepile([1, 2, 3, 4, 5])).toEqual({ shown: [1, 2, 3], more: 2 });
    expect(facepile([1, 2])).toEqual({ shown: [1, 2], more: 0 });
  });
});

describe('invites', () => {
  it('fills the three share-sheet messages with the app link', () => {
    expect(inviteMessage({ kind: 'project', project: 'Home setup' }, 'L')).toBe(
      'I\'ve added you to "Home setup" on Karyavali, where we keep our shared tasks. Get the app and sign in with this number to see it: L',
    );
    expect(inviteMessage({ kind: 'task', task: 'Buy router' }, 'L')).toContain(
      '"Buy router" on Karyavali',
    );
    expect(inviteMessage({ kind: 'general' })).toBe(
      "I'm using Karyavali to plan tasks with people in my contacts. Get it here: https://github.com/karanshah229/karyavali/releases",
    );
  });

  it('words the banner for one, two and more people', () => {
    expect(inviteBannerText(['Rajesh'])).toMatch(/^Rajesh isn't on Karyavali yet\./);
    expect(inviteBannerText(['Rajesh', 'Priya'])).toMatch(/^Rajesh and Priya aren't/);
    expect(inviteBannerText(['a', 'b', 'c'])).toMatch(/^3 people aren't/);
    expect(bannerDismissKey('t1', ['b', 'a'])).toBe('t1:a,b');
  });
});

describe('project History sentences', () => {
  const ctx = { viewerId: 'me', nameOf: (id: string) => names[id] ?? null };
  const ev = (type: string, extra: Partial<Parameters<typeof projectHistorySentence>[0]> = {}) => ({
    id: type,
    type,
    actorId: 'amit',
    old: null,
    new: null,
    meta: null,
    ...extra,
  });

  it('formats each member event (16.3)', () => {
    const text = (e: ReturnType<typeof ev>) => projectHistorySentence(e, ctx)?.text;
    expect(
      text(ev('member_added', { meta: { personId: 'rajesh', role: 'viewer', state: 'pending' } })),
    ).toBe('Amit added Rajesh as a Viewer (joins when they sign up)');
    expect(
      text(ev('member_added', { meta: { personId: 'me', role: 'member', state: 'active' } })),
    ).toBe('Amit added You as a Member');
    expect(text(ev('member_role_changed', { new: 'viewer', meta: { personId: 'priya' } }))).toBe(
      'Amit made Priya a Viewer',
    );
    expect(
      text(ev('member_removed', { meta: { personId: 'zoe', role: 'member', unassignedCount: 3 } })),
    ).toBe('Amit removed Zoe and unassigned them from 3 tasks');
    expect(text(ev('member_left', { actorId: 'priya', meta: { personId: 'priya' } }))).toBe(
      'Priya left the project',
    );
    // KD-103
    const own = { personId: 'priya', taskId: 't1' };
    expect(text(ev('task_person_added', { new: 'priya', meta: own }))).toBe(
      "Amit assigned Priya a task, so they're in the project now",
    );
    expect(text(ev('task_person_added', { actorId: 'priya', new: 'priya', meta: own }))).toBe(
      'Priya is in the project now, with own tasks only',
    );
    expect(text(ev('task_person_added', { new: 'priya', meta: { ...own, taskId: null } }))).toBe(
      'Priya is in the project now, with own tasks only',
    );
    expect(text(ev('member_joined', { meta: { personId: 'rajesh' } }))).toBe(
      'Rajesh joined Karyavali and the project',
    );
    expect(text(ev('owner_transferred', { actorId: 'me', meta: { toPersonId: 'amit' } }))).toBe(
      'You made Amit the owner',
    );
    expect(text(ev('default_completion_changed', { new: 'all' }))).toBe(
      'Amit set the default to Everyone completes',
    );
    // KD-41
    expect(text(ev('default_assignee_changed', { new: 'priya' }))).toBe(
      'Amit set the default assignee to Priya',
    );
    expect(text(ev('default_assignee_changed', { old: 'priya', new: 'creator' }))).toBe(
      'Amit set the default assignee to whoever creates the task',
    );
    expect(text(ev('default_assignee_changed', { old: 'creator', new: null }))).toBe(
      'Amit removed the default assignee',
    );
    expect(matchesProjectFilter('default_assignee_changed', 'people')).toBe(true);
  });

  it('bolds names and skips unknown events', () => {
    const s = projectHistorySentence(ev('member_left', { meta: { personId: 'priya' } }), ctx);
    expect(s?.parts[0]).toEqual({ text: 'Priya', bold: true });
    expect(projectHistorySentences([ev('something_new'), ev('member_left')], ctx)).toHaveLength(1);
  });

  it('formats field, rule, import and template events (16.3 M4)', () => {
    const text = (e: ReturnType<typeof ev>) => projectHistorySentence(e, ctx)?.text;
    expect(text(ev('field_renamed', { old: 'Cost', new: 'Budget' }))).toBe(
      'Amit renamed the field Cost to Budget',
    );
    expect(text(ev('field_deleted', { meta: { fieldName: 'Room' } }))).toBe(
      'Amit deleted the field Room',
    );
    expect(text(ev('field_option_added', { new: 'Hall', meta: { fieldName: 'Room' } }))).toBe(
      'Amit added the option Hall to Room',
    );
    expect(
      text(ev('field_option_renamed', { old: 'Hall', new: 'Lobby', meta: { fieldName: 'Room' } })),
    ).toBe('Amit renamed the option Hall to Lobby in Room');
    expect(text(ev('rule_disabled', { meta: { ruleName: 'Hand off' } }))).toBe(
      'Amit turned off the rule "Hand off"',
    );
    expect(text(ev('tasks_imported', { meta: { count: 12, fileName: 'jira.csv' } }))).toBe(
      'Amit imported 12 tasks from jira.csv',
    );
    expect(text(ev('project_from_template', { meta: { templateName: 'Trip' } }))).toBe(
      'Amit created this project from the template Trip',
    );
  });

  it('filters people vs fields and rules (J13)', () => {
    const events = [ev('member_left'), ev('field_added'), ev('rule_added')];
    expect(projectHistorySentences(events, ctx).map((s) => s.key)).toEqual(['member_left']);
    expect(projectHistorySentences(events, ctx, 'fields').map((s) => s.key)).toEqual([
      'field_added',
      'rule_added',
    ]);
    expect(projectHistorySentences(events, ctx, 'all')).toHaveLength(3);
  });
});

const contact = (over: Partial<PersonRow> & { phoneE164: string }): PersonRow => ({
  localName: null,
  numberLabel: null,
  source: 'device',
  sourceId: over.phoneE164,
  displayName: over.phoneE164,
  match: null,
  onKaryavali: false,
  avatarUrl: null,
  ...over,
});

describe('T10 picker logic', () => {
  const contacts = [
    contact({
      phoneE164: '+919000000001',
      displayName: 'Amit',
      onKaryavali: true,
      match: { personId: 'amit', state: 'active', displayName: 'Amit', avatarUrl: null },
    }),
    contact({
      phoneE164: '+919000000002',
      displayName: 'Bela',
      onKaryavali: true,
      match: { personId: 'bela', state: 'active', displayName: 'Bela', avatarUrl: null },
    }),
    contact({ phoneE164: '+919000000003', displayName: 'Plumber Rajesh' }),
  ];
  const labels = {
    you: 'You',
    viewer: 'Viewer',
    ownTasksOnly: 'Own tasks only',
    notOnApp: 'Not on Karyavali yet',
  };
  const base = {
    personal: false,
    you: { personId: 'me', name: 'Karan', avatarUrl: null },
    projectPeople: [
      { personId: 'amit', name: 'Amit', avatarUrl: null, role: 'viewer' as const, pending: false },
    ],
    contacts,
    query: '',
    labels,
  };

  it('builds You / In this project / On Karyavali / Not on Karyavali yet (Assign)', () => {
    const sections = buildPickerSections({ ...base, mode: 'assign' });
    expect(sections.map((s) => s.key)).toEqual(['you', 'project', 'on-app', 'not-on-app']);
    expect(sections[0]?.rows[0]).toMatchObject({ name: 'You', avatarName: 'Karan' });
    expect(sections[1]?.rows[0]?.subtitle).toBe('Viewer');
    // Amit is a member, so he is not repeated under On Karyavali.
    expect(sections[2]?.rows.map((r) => r.key)).toEqual(['bela']);
    expect(sections[3]?.rows[0]).toMatchObject({
      key: '+919000000003',
      personId: null,
      dormant: true,
    });
  });

  it('leaves out You and project people in Add mode and in Personal', () => {
    expect(buildPickerSections({ ...base, mode: 'add' }).map((s) => s.key)).toEqual([
      'on-app',
      'not-on-app',
    ]);
    expect(
      buildPickerSections({ ...base, mode: 'assign', personal: true }).map((s) => s.key),
    ).toEqual(['you', 'on-app', 'not-on-app']);
  });

  it('searches and offers "Add {number}" for an unknown full number', () => {
    const sections = buildPickerSections({ ...base, mode: 'assign', query: 'raj' });
    expect(sections.map((s) => s.key)).toEqual(['not-on-app']);
    const none = buildPickerSections({ ...base, mode: 'assign', query: '98765 43210' });
    expect(addNumberCandidate('98765 43210', '91', none, contacts)).toBe('+919876543210');
    expect(addNumberCandidate('9000000001', '91', none, contacts)).toBeNull();
    expect(addNumberCandidate('raj', '91', none, contacts)).toBeNull();
  });

  it('limits Assign to 10 people and detects changes', () => {
    const p = (k: string): PickedPerson => ({
      key: k,
      personId: k,
      phoneE164: null,
      name: k,
      avatarUrl: null,
      dormant: false,
      state: 'active',
    });
    expect(MAX_ASSIGNEES).toBe(10);
    const ten = Array.from({ length: MAX_ASSIGNEES }, (_, i) => p(`p${i}`));
    expect(toggleSelection(ten, p('x'), 'assign')).toBeNull();
    expect(toggleSelection(ten, p('x'), 'add')).toHaveLength(MAX_ASSIGNEES + 1);
    expect(toggleSelection(ten, p('p0'), 'assign')).toHaveLength(MAX_ASSIGNEES - 1);
    expect(selectionChanged([p('a')], [p('a')])).toBe(false);
    expect(selectionChanged([p('a')], [p('b')])).toBe(true);
    expect(nonMembers([p('a'), { ...p('n'), personId: null }], new Set(['a']))).toHaveLength(1);
  });

  it('KD-103: someone ticked before their name was here gets it; You and contacts keep theirs', () => {
    const person = (key: string, name: string): PickedPerson => ({
      key,
      personId: key,
      phoneE164: null,
      name,
      avatarUrl: null,
      dormant: false,
      state: 'active',
    });
    const directory = {
      get: () => ({ name: 'Ravi', avatarUrl: 'pic' }),
    } as unknown as Parameters<typeof withNames>[2];
    const people = [person('ravi', 'Someone'), person('me', 'You'), person('c', 'Bela (shop)')];
    const shown = withNames(people, new Set(['ravi', 'me']), directory, 'me');
    expect(shown.map((x) => x.name)).toEqual(['Ravi', 'You', 'Bela (shop)']);
    expect(shown[0]).toMatchObject({ key: 'ravi', avatarName: 'Ravi', avatarUrl: 'pic' });
  });

  it('shows "Add as a Member" only for the Owner, outside Personal', () => {
    const args = { mode: 'assign' as const, isOwner: true, personal: false, nonMemberCount: 1 };
    expect(showAlsoAdd(args)).toBe(true);
    expect(showAlsoAdd({ ...args, isOwner: false })).toBe(false);
    expect(showAlsoAdd({ ...args, personal: true })).toBe(false);
    expect(showAlsoAdd({ ...args, nonMemberCount: 0 })).toBe(false);
    expect(showAlsoAdd({ ...args, mode: 'add' })).toBe(false);
  });
});

describe('person directory (L2)', () => {
  const dir = buildDirectory({
    contactsByPerson: new Map([
      ['raj', { localName: 'Plumber Rajesh', phoneE164: '+919000000003' }],
    ]),
    publicPeople: {
      raj: {
        personId: 'raj',
        state: 'dormant',
        displayName: null,
        avatarUrl: null,
        phoneMasked: '+91 90000-XXXXX',
      },
      amit: {
        personId: 'amit',
        state: 'active',
        displayName: 'Amit S',
        avatarUrl: 'u',
        phoneMasked: 'm',
      },
      anon: {
        personId: 'anon',
        state: 'active',
        displayName: null,
        avatarUrl: null,
        phoneMasked: '+91 98-XX',
      },
    },
    viewer: { personId: 'me', name: 'Karan', avatarUrl: null },
    fallbackName: '…',
  });

  it('uses the contact name, then the profile name, then the masked number', () => {
    expect(dir.get('raj')).toMatchObject({
      name: 'Plumber Rajesh',
      dormant: true,
      phoneE164: '+919000000003',
    });
    expect(dir.get('amit')).toMatchObject({ name: 'Amit S', dormant: false, phoneE164: null });
    expect(dir.nameOf('anon')).toBe('+91 98-XX');
    expect(dir.nameOf('me')).toBe('Karan');
    expect(dir.nameOf('unknown')).toBe('…');
  });
});

it('project History says who approves (KD-94)', () => {
  const ctx = { viewerId: 'me', nameOf: (id: string) => names[id] ?? null };
  const text = (value: string | null) =>
    projectHistorySentence(
      { id: 'e', type: 'approver_changed', actorId: 'amit', old: null, new: value, meta: null },
      ctx,
    )?.text;
  expect(text('priya')).toContain('Priya');
  for (const value of ['priya', 'none', null]) {
    expect(text(value)).toMatch(/^Amit /);
    expect(text(value)).not.toMatch(/[{}]/);
  }
  const account = (value: unknown) =>
    projectHistorySentence(
      {
        id: 'e',
        type: 'approver_changed',
        actorId: 'amit',
        old: null,
        new: value,
        meta: { account: true },
      },
      ctx,
    )?.text;
  expect(account('priya')).toBe("The approver is now Priya, from the Owner's account");
  expect(account(null)).toBe("The Owner's account no longer names an approver");
});
