import { describe, expect, it } from 'vitest';
import {
  attachmentRejection,
  attachmentStoragePath,
  buildAttachment,
  buildDevice,
  buildNewComment,
  buildNumberChangedItem,
  buildPrefs,
  buildSavedFilter,
  canDeleteAttachment,
  canSaveFilter,
  cleanSharePersonIds,
  ContractError,
  dismissCard,
  editComment,
  excerptOf,
  filtersForPlace,
  moveSavedFilter,
  nextSavedFilterOrder,
  SAVED_FILTER_SCOPES,
  formatFileSize,
  INBOX_PUSH_CATEGORY,
  INBOX_TYPES,
  inboxBadgeLabel,
  inboxGroupKey,
  isBeforeClaim,
  isMergeableInboxType,
  localDayKey,
  M2_HISTORY_SENTENCES,
  numberChangedItemId,
  paths,
  pushCollapseId,
  reassignCounts,
  reminderDeadline,
  reminderDue,
  reminderFireAt,
  reminderKind,
  reminderRecipients,
  renameSavedFilter,
  replaceAssignee,
  resolvePrefs,
  savedFilterNameTaken,
  setCover,
  setInboxRead,
  setDefaultProject,
  setPushPref,
  setTimeStyle,
  SHARE_MAX_PEOPLE,
  softDeleteAttachment,
  sortAttachments,
  isVoiceNote,
  VOICE_MAX_MS,
  updateSavedFilterQuery,
  zonedTimeToUtc,
  type SavedFilterQuery,
} from '../src';

const IST = 'Asia/Kolkata';
const NY = 'America/New_York';
const HOUR = 3_600_000;

describe('inbox', () => {
  it('maps every type to a P7 switch or Inbox only', () => {
    for (const t of INBOX_TYPES) expect(t in INBOX_PUSH_CATEGORY).toBe(true);
    expect(INBOX_PUSH_CATEGORY.unassigned).toBeNull();
    expect(INBOX_PUSH_CATEGORY.replied).toBe('mentions');
    expect(INBOX_PUSH_CATEGORY.completed).toBe('status');
  });

  it('merges only comment, status and unassign rows', () => {
    expect(isMergeableInboxType('commented')).toBe(true);
    expect(isMergeableInboxType('completed')).toBe(true);
    expect(isMergeableInboxType('mentioned')).toBe(false);
    expect(isMergeableInboxType('assigned')).toBe(false);
    expect(isMergeableInboxType('due_reminder')).toBe(false);
  });

  it('groups by task and recipient-local day', () => {
    // 2026-12-05 20:00 UTC = 6 Dec 01:30 in India, 5 Dec 15:00 in New York.
    const ms = Date.UTC(2026, 11, 5, 20, 0);
    expect(localDayKey(ms, IST)).toBe('2026-12-06');
    expect(localDayKey(ms, NY)).toBe('2026-12-05');
    expect(localDayKey(ms, 'Not/AZone')).toBe('2026-12-05');
    expect(inboxGroupKey({ taskId: 't1', projectId: 'p' }, ms, IST)).toBe('t1_2026-12-06');
    expect(inboxGroupKey({ taskId: null, projectId: 'p' }, ms, IST)).toBe('p_2026-12-06');
  });

  it('cuts excerpts at 100 characters', () => {
    expect(excerptOf('  hello\n there ')).toBe('hello there');
    const long = 'x'.repeat(150);
    const e = excerptOf(long);
    expect(e.length).toBe(100);
    expect(e.endsWith('…')).toBe(true);
  });

  it('badge label', () => {
    expect(inboxBadgeLabel(0)).toBeNull();
    expect(inboxBadgeLabel(undefined)).toBeNull();
    expect(inboxBadgeLabel(7)).toBe('7');
    expect(inboxBadgeLabel(120)).toBe('99+');
  });

  it('read / unread and welcome-card helpers', () => {
    expect(setInboxRead(true, 'NOW')).toEqual({ readAt: 'NOW' });
    expect(setInboxRead(false, 'NOW')).toEqual({ readAt: null });
    const ts = (ms: number) => ({ toMillis: () => ms });
    expect(isBeforeClaim({ createdAt: ts(1) }, ts(2))).toBe(true);
    expect(isBeforeClaim({ createdAt: ts(3) }, ts(2))).toBe(false);
    expect(isBeforeClaim({ createdAt: ts(1) }, null)).toBe(false);
  });

  it('builds the app-written number_changed row', () => {
    const row = buildNumberChangedItem(
      {
        personId: 'rajesh',
        contactName: 'Rajesh',
        oldPhoneE164: '+919876543210',
        newPhoneE164: '+919123456789',
        timeZone: IST,
        nowMs: Date.UTC(2026, 11, 5, 6),
      },
      'NOW',
    );
    expect(row.type).toBe('number_changed');
    expect(row.mergeable).toBe(false);
    expect(row.readAt).toBeNull();
    expect(row.createdAt).toBe('NOW');
    expect(row.meta.personId).toBe('rajesh');
    expect(row.groupKey).toBe('number_rajesh_2026-12-05');
    expect(numberChangedItemId('rajesh', '+91 91234 56789')).toBe('number_rajesh_919123456789');
    expect(() =>
      buildNumberChangedItem({
        personId: '',
        contactName: null,
        oldPhoneE164: '',
        newPhoneE164: '',
        timeZone: IST,
        nowMs: 0,
      }),
    ).toThrow(ContractError);
  });

  it('collapses only status and completed pushes', () => {
    expect(pushCollapseId('status_moved', 't1')).toBe('status-t1');
    expect(pushCollapseId('completed', 't1')).toBe('status-t1');
    expect(pushCollapseId('commented', 't1')).toBeNull();
    expect(pushCollapseId('status_moved', null)).toBeNull();
  });

  it('has paths for the new docs', () => {
    expect(paths.inboxItem('p1', 'i1')).toBe('people/p1/inbox/i1');
    expect(paths.prefs('p1')).toBe('people/p1/prefs/main');
    expect(paths.device('p1', 'd1')).toBe('people/p1/devices/d1');
    expect(paths.savedFilter('p1', 'f1')).toBe('people/p1/savedFilters/f1');
    expect(paths.attachment('p', 't', 'a')).toBe('projects/p/tasks/t/attachments/a');
  });
});

describe('prefs and devices', () => {
  it('Default project (KD-101): a project id, or null for Personal', () => {
    expect(setDefaultProject('garden', 1)).toEqual({ defaultProject: 'garden', updatedAt: 1 });
    expect(setDefaultProject(null, 1).defaultProject).toBeNull();
    for (const bad of ['', 'a/b', 'x'.repeat(201)])
      expect(() => setDefaultProject(bad)).toThrow(ContractError);
    expect(resolvePrefs({ defaultProject: 'garden' }).defaultProject).toBe('garden');
    for (const stored of [null, {}, { defaultProject: null }, { defaultProject: 7 as never }])
      expect(resolvePrefs(stored).defaultProject).toBeNull();
  });

  it('Show times as (KD-98): "ago" unless a known style is stored', () => {
    expect(setTimeStyle('date', 1)).toEqual({ timeStyle: 'date', updatedAt: 1 });
    expect(() => setTimeStyle('clock' as never)).toThrow(ContractError);
    expect(resolvePrefs({ timeStyle: 'date' }).timeStyle).toBe('date');
    for (const stored of [null, {}, { timeStyle: 'clock' as never }, { timeStyle: null as never }])
      expect(resolvePrefs(stored).timeStyle).toBe('ago');
  });

  it('fills defaults', () => {
    const p = resolvePrefs(null);
    expect(p.push).toEqual({
      assignments: true,
      mentions: true,
      comments: true,
      status: true,
      reminders: true,
    });
    expect(p.reminderLead).toBe('at_time');
    expect(p.timeZone).toBe(IST);
    const q = resolvePrefs({
      push: { status: false } as never,
      reminderLead: '1d',
      timeZone: 'Bad/Zone',
    });
    expect(q.push.status).toBe(false);
    expect(q.push.comments).toBe(true);
    expect(q.reminderLead).toBe('1d');
    expect(q.timeZone).toBe(IST);
  });

  it('builds and patches prefs', () => {
    const p = buildPrefs({ timeZone: NY, push: { comments: false } }, 'NOW');
    expect(p.push.comments).toBe(false);
    expect(p.timeZone).toBe(NY);
    expect(() => buildPrefs({ timeZone: 'Nope/Nope' })).toThrow(ContractError);
    expect(setPushPref('status', false, 'NOW')).toEqual({
      push: { status: false },
      updatedAt: 'NOW',
    });
    expect(dismissCard('welcome', 5, 'NOW')).toEqual({
      dismissedCards: { welcome: 5 },
      updatedAt: 'NOW',
    });
  });

  it('builds device docs', () => {
    expect(buildDevice({ token: 'tok', platform: 'android' }, 'NOW')).toEqual({
      token: 'tok',
      platform: 'android',
      appVersion: null,
      createdAt: 'NOW',
      updatedAt: 'NOW',
    });
    expect(() => buildDevice({ token: '', platform: 'android' })).toThrow(ContractError);
    expect(() => buildDevice({ token: 't', platform: 'windows' as never })).toThrow(ContractError);
  });
});

describe('reminders', () => {
  it('converts wall time in a zone to UTC (with DST)', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 5, hour: 9 }, IST)).toBe(
      Date.UTC(2026, 11, 5, 3, 30),
    );
    // New York: EDT in July (UTC-4), EST in December (UTC-5).
    expect(zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9 }, NY)).toBe(
      Date.UTC(2026, 6, 1, 13),
    );
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 1, hour: 9 }, NY)).toBe(
      Date.UTC(2026, 11, 1, 14),
    );
  });

  it('fires timed tasks at the lead time', () => {
    const due = { dueAtMs: Date.UTC(2026, 11, 5, 12), dueHasTime: true };
    expect(reminderFireAt(due, 'at_time', IST)).toBe(due.dueAtMs);
    expect(reminderFireAt(due, '1h', IST)).toBe(due.dueAtMs - HOUR);
    expect(reminderFireAt(due, '1d', IST)).toBe(due.dueAtMs - 24 * HOUR);
    expect(reminderDeadline(due, IST)).toBe(due.dueAtMs + HOUR);
  });

  it('fires date-only tasks at 9:00 local (the day before with 1d)', () => {
    // Stored at local noon (IST) on 10 Dec.
    const due = { dueAtMs: Date.UTC(2026, 11, 10, 6, 30), dueHasTime: false };
    expect(reminderFireAt(due, 'at_time', IST)).toBe(Date.UTC(2026, 11, 10, 3, 30));
    expect(reminderFireAt(due, '1h', IST)).toBe(Date.UTC(2026, 11, 10, 3, 30));
    expect(reminderFireAt(due, '1d', IST)).toBe(Date.UTC(2026, 11, 9, 3, 30));
    expect(reminderDeadline(due, IST)).toBe(Date.UTC(2026, 11, 10, 18, 30));
    // Month boundary.
    const first = { dueAtMs: Date.UTC(2027, 0, 1, 6, 30), dueHasTime: false };
    expect(reminderFireAt(first, '1d', IST)).toBe(Date.UTC(2026, 11, 31, 3, 30));
  });

  it('is due once per due instant, and not after the deadline', () => {
    const base = {
      dueAtMs: Date.UTC(2026, 11, 5, 12),
      dueHasTime: true,
      lead: '1h' as const,
      timeZone: IST,
      remindedForMs: null,
    };
    expect(reminderDue({ ...base, nowMs: Date.UTC(2026, 11, 5, 10) })).toBe(false);
    expect(reminderDue({ ...base, nowMs: Date.UTC(2026, 11, 5, 11, 5) })).toBe(true);
    expect(
      reminderDue({ ...base, nowMs: Date.UTC(2026, 11, 5, 11, 5), remindedForMs: base.dueAtMs }),
    ).toBe(false);
    // Due date moved: the old remindedFor no longer matches.
    expect(reminderDue({ ...base, nowMs: Date.UTC(2026, 11, 5, 11, 5), remindedForMs: 1 })).toBe(
      true,
    );
    expect(reminderDue({ ...base, nowMs: Date.UTC(2026, 11, 5, 13, 30) })).toBe(false);
  });

  it('picks the sentence and the recipients', () => {
    expect(reminderKind({ dueHasTime: true }, 'at_time')).toBe('due_at_time');
    expect(reminderKind({ dueHasTime: false }, '1h')).toBe('due_today');
    expect(reminderKind({ dueHasTime: true }, '1d')).toBe('due_tomorrow');
    expect(
      reminderRecipients({
        assigneeIds: ['a', 'b'],
        creatorId: 'c',
        completion: { doneBy: { a: 1 } },
        statusCategory: 'open',
      }),
    ).toEqual(['b']);
    expect(reminderRecipients({ assigneeIds: [], creatorId: 'c', statusCategory: 'open' })).toEqual(
      ['c'],
    );
    expect(reminderRecipients({ assigneeIds: ['a'], statusCategory: 'done' })).toEqual([]);
    expect(reminderRecipients({ assigneeIds: ['a'], archived: true })).toEqual([]);
  });
});

describe('attachments', () => {
  it('rejects video, big and invalid files', () => {
    expect(attachmentRejection({ name: 'a.mp4', mime: 'video/mp4', size: 10 })).toBe('video');
    expect(attachmentRejection({ name: 'a.pdf', mime: 'application/pdf', size: 11e6 })).toBe(
      'too_big',
    );
    expect(attachmentRejection({ name: 'a', mime: 'nonsense', size: 1 })).toBe('invalid_type');
    expect(attachmentRejection({ name: '', mime: 'image/png', size: 1 })).toBe('invalid_name');
    expect(attachmentRejection({ name: 'a.png', mime: 'image/png', size: 0 })).toBe('empty');
    expect(attachmentRejection({ name: 'a.png', mime: 'image/png', size: 100 })).toBeNull();
  });

  it('builds the doc with paths and a thumbnail for images', () => {
    const a = buildAttachment(
      {
        projectId: 'p',
        taskId: 't',
        attachmentId: 'a1',
        uploaderId: 'me',
        name: 'photo.jpg',
        mime: 'IMAGE/JPEG',
        size: 1000,
        width: 2048,
        height: 1536,
      },
      'NOW',
    );
    expect(a.storagePath).toBe(attachmentStoragePath('p', 't', 'a1'));
    expect(a.thumbPath).toBe('attachments/p/t/a1/thumb');
    expect(a.mime).toBe('image/jpeg');
    expect(a.width).toBe(2048);
    expect(a.commentId).toBeNull();
    const f = buildAttachment({
      projectId: 'p',
      taskId: 't',
      attachmentId: 'a2',
      uploaderId: 'me',
      name: 'doc.pdf',
      mime: 'application/pdf',
      size: 1000,
      width: 10,
      commentId: 'c1',
    });
    expect(f.thumbPath).toBeNull();
    expect(f.width).toBeNull();
    expect(f.commentId).toBe('c1');
    expect(() =>
      buildAttachment({
        projectId: 'p',
        taskId: 't',
        attachmentId: 'a3',
        uploaderId: 'me',
        name: 'v.mov',
        mime: 'video/quicktime',
        size: 10,
      }),
    ).toThrow(ContractError);
  });

  it('delete, cover and helpers', () => {
    // KD-87: only what was recorded in the app has a length.
    const voice = (mime: string, durationMs?: number) =>
      buildAttachment({
        projectId: 'P',
        taskId: 'T',
        attachmentId: 'v',
        uploaderId: 'me',
        name: 'Voice note.m4a',
        mime,
        size: 9000,
        ...(durationMs === undefined ? {} : { durationMs }),
      });
    expect(voice('audio/mp4', 23_400.6)).toMatchObject({ durationMs: 23_401, thumbPath: null });
    expect(voice('audio/mp4', VOICE_MAX_MS + 40).durationMs).toBe(VOICE_MAX_MS);
    expect(voice('audio/mp4')).not.toHaveProperty('durationMs');
    expect(voice('application/pdf', 5000)).not.toHaveProperty('durationMs');
    expect(isVoiceNote(voice('audio/mp4', 5000))).toBe(true);
    expect(isVoiceNote(voice('audio/mpeg'))).toBe(false);
    expect(softDeleteAttachment({ deletedAt: null }, 'me', 'NOW')).toEqual({
      deletedAt: 'NOW',
      lastModifiedBy: 'me',
      updatedAt: 'NOW',
    });
    expect(() => softDeleteAttachment({ deletedAt: 'x' }, 'me')).toThrow(ContractError);
    expect(canDeleteAttachment({ uploaderId: 'me', deletedAt: null }, 'me', 'viewer')).toBe(true);
    expect(canDeleteAttachment({ uploaderId: 'x', deletedAt: null }, 'me', 'owner')).toBe(true);
    expect(canDeleteAttachment({ uploaderId: 'x', deletedAt: null }, 'me', 'member')).toBe(false);
    expect(setCover({ id: 'a1', mime: 'image/png', deletedAt: null }, 'me', 'NOW')).toMatchObject({
      coverAttachmentId: 'a1',
    });
    expect(setCover(null, 'me', 'NOW')).toMatchObject({ coverAttachmentId: null });
    expect(() => setCover({ id: 'a', mime: 'application/pdf', deletedAt: null }, 'me')).toThrow(
      ContractError,
    );
    expect(
      sortAttachments([
        { id: 'b', createdAtMs: 2, deletedAt: null },
        { id: 'a', createdAtMs: 1, deletedAt: null },
        { id: 'x', createdAtMs: 0, deletedAt: 'gone' },
      ]).map((a) => a.id),
    ).toEqual(['a', 'b']);
    expect(formatFileSize(12)).toBe('12 B');
    expect(formatFileSize(2.4 * 1024 * 1024)).toBe('2.4 MB');
    expect(formatFileSize(830 * 1024)).toBe('830 KB');
  });

  it('comments carry up to 4 attachment ids', () => {
    const c = buildNewComment({ authorId: 'me', body: 'see', attachmentIds: ['a', 'b', 'a'] });
    expect(c.attachmentIds).toEqual(['a', 'b']);
    expect(buildNewComment({ authorId: 'me', body: 'x' }).attachmentIds).toBeUndefined();
    expect(() =>
      buildNewComment({ authorId: 'me', body: 'x', attachmentIds: ['1', '2', '3', '4', '5'] }),
    ).toThrow(ContractError);
  });

  it('a comment may have only attachments, never neither', () => {
    const c = buildNewComment({ authorId: 'me', body: '  ', attachmentIds: ['a'] });
    expect(c).toMatchObject({ body: '', mentionIds: [], attachmentIds: ['a'] });
    expect(() => buildNewComment({ authorId: 'me', body: ' ' })).toThrow(ContractError);
    expect(() => buildNewComment({ authorId: 'me', body: '', attachmentIds: ['a/b'] })).toThrow(
      ContractError,
    );
    const mine = { authorId: 'me', deletedAt: null };
    expect(editComment({ ...mine, attachmentIds: ['a'] }, ' ', 'me', 'NOW')).toMatchObject({
      body: '',
      editedAt: 'NOW',
    });
    expect(() => editComment(mine, ' ', 'me')).toThrow(ContractError);
  });
});

describe('saved filters', () => {
  const existing = Array.from({ length: 10 }, (_, i) => ({
    id: `f${i}`,
    name: `F${i}`,
    scope: 'project' as const,
    projectId: 'p1',
  }));

  it('limits 10 per place and unique names', () => {
    expect(canSaveFilter(existing, 'project', 'p1')).toBe(false);
    expect(canSaveFilter(existing, 'project', 'p2')).toBe(true);
    expect(canSaveFilter(existing, 'my_tasks', null)).toBe(true);
    expect(savedFilterNameTaken(existing, 'project', 'p1', ' f3 ')).toBe(true);
    expect(savedFilterNameTaken(existing, 'project', 'p2', 'F3')).toBe(false);
    expect(() =>
      buildSavedFilter({ name: 'New', scope: 'project', projectId: 'p1', query: {}, existing }),
    ).toThrow(ContractError);
  });

  it('builds clean docs per place', () => {
    const f = buildSavedFilter(
      {
        name: '  High priority ·  Mine ',
        scope: 'my_tasks',
        projectId: 'ignored',
        query: { priorities: ['high'], tagIds: ['t'], mine: true, blockedOnly: false, due: [] },
        existing,
      },
      'NOW',
    );
    expect(f).toEqual({
      name: 'High priority · Mine',
      scope: 'my_tasks',
      projectId: null,
      query: { priorities: ['high'], mine: true },
      order: 0,
      createdAt: 'NOW',
      updatedAt: 'NOW',
    });
    expect(() =>
      buildSavedFilter({ name: 'x', scope: 'project', query: {}, existing: [] }),
    ).toThrow(ContractError);
    expect(() =>
      buildSavedFilter({ name: '  ', scope: 'my_tasks', query: {}, existing: [] }),
    ).toThrow(ContractError);
  });

  it('keeps only known query keys and valid values, per place', () => {
    const q = {
      sort: 'dueAt:desc',
      group: 'tag',
      quick: ['overdue', 'nope', 'overdue'],
      groupBy: 'project',
      showCompleted: true,
      priorities: ['high', 'none', 'bogus'],
      statusTypes: ['open', 'x'],
      due: ['today'],
      extra: 1,
    } as unknown as SavedFilterQuery;
    expect(updateSavedFilterQuery({ scope: 'project' }, q, 'NOW').query).toEqual({
      sort: 'dueAt:desc',
      group: 'tag',
      statusTypes: ['open'],
      priorities: ['high', 'none'],
      due: ['today'],
      quick: ['overdue'],
    });
    expect(updateSavedFilterQuery({ scope: 'my_tasks' }, q, 'NOW').query).toEqual({
      sort: 'dueAt:desc',
      statusTypes: ['open'],
      priorities: ['high', 'none'],
      due: ['today'],
      groupBy: 'project',
      showCompleted: true,
    });
    expect(
      updateSavedFilterQuery(
        { scope: 'my_tasks' },
        { groupBy: 'due' as never, showCompleted: false },
      ).query,
    ).toEqual({});
    expect(() =>
      updateSavedFilterQuery(
        { scope: 'project' },
        { assigneeIds: Array.from({ length: 51 }, (_, i) => `p${i}`) },
      ),
    ).toThrow(ContractError);
  });

  it('renames, updates and lists per place', () => {
    expect(() => renameSavedFilter(existing[0]!, 'F1', existing)).toThrow(ContractError);
    expect(renameSavedFilter(existing[0]!, 'F0', existing, 'NOW')).toEqual({
      name: 'F0',
      updatedAt: 'NOW',
    });
    expect(
      updateSavedFilterQuery({ scope: 'project' }, { projectIds: ['x'], tagIds: ['t'] }, 'NOW'),
    ).toEqual({ query: { tagIds: ['t'] }, updatedAt: 'NOW' });
    const list = filtersForPlace(
      [
        { id: 'b', name: 'B', scope: 'my_tasks', projectId: null, createdAtMs: 2 },
        { id: 'a', name: 'A', scope: 'my_tasks', projectId: null, createdAtMs: 1 },
        { id: 'c', name: 'C', scope: 'project', projectId: 'p', createdAtMs: 0 },
      ],
      'my_tasks',
      null,
    );
    expect(list.map((f) => f.id)).toEqual(['a', 'b']);
  });

  it('orders by `order`, filters without one first (F-5d)', () => {
    const f = (id: string, createdAtMs: number | null, order?: number) => ({
      id,
      name: id,
      scope: 'project' as const,
      projectId: 'p',
      createdAtMs,
      ...(order === undefined ? {} : { order }),
    });
    const list = filtersForPlace(
      [f('n2', 5, 1), f('legacy2', 2), f('n1', 4, 0), f('legacy1', 1), f('local', null, 1)],
      'project',
      'p',
    );
    expect(list.map((x) => x.id)).toEqual(['legacy1', 'legacy2', 'n1', 'n2', 'local']);
  });

  it('gives a new filter the next order in its place', () => {
    const place = [
      { id: 'a', name: 'A', scope: 'project' as const, projectId: 'p' },
      { id: 'b', name: 'B', scope: 'project' as const, projectId: 'p', order: 4 },
      { id: 'c', name: 'C', scope: 'project' as const, projectId: 'q', order: 9 },
    ];
    expect(nextSavedFilterOrder(place, 'project', 'p')).toBe(5);
    expect(nextSavedFilterOrder(place.slice(0, 1), 'project', 'p')).toBe(1);
    expect(nextSavedFilterOrder([], 'my_tasks', null)).toBe(0);
    expect(
      buildSavedFilter({
        name: 'New',
        scope: 'project',
        projectId: 'p',
        query: {},
        existing: place,
      }).order,
    ).toBe(5);
  });

  it('moves a filter up or down, numbering the whole place', () => {
    const place = [
      { id: 'a', name: 'A', scope: 'project' as const, projectId: 'p' },
      { id: 'b', name: 'B', scope: 'project' as const, projectId: 'p' },
      { id: 'c', name: 'C', scope: 'project' as const, projectId: 'p', order: 2 },
    ];
    expect(moveSavedFilter(place, 'c', 'up')).toEqual([
      { id: 'a', order: 0 },
      { id: 'c', order: 1 },
      { id: 'b', order: 2 },
    ]);
    const numbered = [
      { ...place[0]!, order: 0 },
      { ...place[1]!, order: 1 },
      { ...place[2]!, order: 2 },
    ];
    expect(moveSavedFilter(numbered, 'a', 'down')).toEqual([
      { id: 'b', order: 0 },
      { id: 'a', order: 1 },
    ]);
    expect(moveSavedFilter(numbered, 'a', 'up')).toEqual([]);
    expect(moveSavedFilter(numbered, 'c', 'down')).toEqual([]);
    expect(moveSavedFilter(numbered, 'zz', 'up')).toEqual([]);
  });

  it('has a Projects list place (F-5k) with no project and only shared query keys', () => {
    const f = buildSavedFilter(
      {
        name: 'Pinned',
        scope: 'projects',
        projectId: 'ignored',
        query: {
          sort: 'name',
          tagIds: ['t'],
          projectIds: ['x'],
          showCompleted: true,
          projectKinds: ['shared', 'nope' as never, 'shared'],
          due: ['overdue'],
        },
        existing: [{ id: 'm', name: 'Pinned', scope: 'my_tasks', projectId: null }],
      },
      'NOW',
    );
    expect(f).toMatchObject({
      scope: 'projects',
      projectId: null,
      query: { sort: 'name', projectKinds: ['shared'], due: ['overdue'] },
    });
    expect(Object.keys(f.query).sort()).toEqual(['due', 'projectKinds', 'sort']);
    // Other places drop the Projects list key.
    const board = buildSavedFilter(
      {
        name: 'B',
        scope: 'project',
        projectId: 'P',
        query: { projectKinds: ['solo'] },
        existing: [],
      },
      'NOW',
    );
    expect(board.query).toEqual({});
    expect(SAVED_FILTER_SCOPES).toContain('projects');
    expect(
      savedFilterNameTaken(
        [{ id: 'x', name: 'Pinned', scope: 'projects', projectId: null }],
        'projects',
        null,
        'pinned',
      ),
    ).toBe(true);
  });
});

describe('number change', () => {
  it('counts my tasks for P8 and replaces assignees in place', () => {
    const tasks = [
      { creatorId: 'me', assigneeIds: ['old'], statusCategory: 'open' },
      { creatorId: 'me', assigneeIds: ['old', 'x'], statusCategory: 'done' },
      { creatorId: 'me', assigneeIds: ['old'], statusCategory: 'open', deletedAt: 'gone' },
      { creatorId: 'other', assigneeIds: ['old'], statusCategory: 'open' },
    ];
    expect(reassignCounts(tasks, 'me', 'old')).toEqual({ open: 1, done: 1 });
    expect(replaceAssignee(['a', 'old', 'b'], 'old', 'new')).toEqual(['a', 'new', 'b']);
    expect(replaceAssignee(['new', 'old'], 'old', 'new')).toEqual(['new']);
  });
});

describe('recordShare', () => {
  it('cleans personIds', () => {
    expect(cleanSharePersonIds(undefined)).toEqual([]);
    expect(cleanSharePersonIds(['amit', 'rajesh', 'amit'])).toEqual(['amit', 'rajesh']);
    expect(cleanSharePersonIds('amit')).toBeNull();
    expect(cleanSharePersonIds(['a/b'])).toBeNull();
    expect(cleanSharePersonIds([1])).toBeNull();
    expect(
      cleanSharePersonIds(Array.from({ length: SHARE_MAX_PEOPLE + 1 }, (_, i) => `p${i}`)),
    ).toBeNull();
    expect(M2_HISTORY_SENTENCES.shared_whatsapp).toBe(
      '{actor} shared this on WhatsApp with {names}',
    );
  });
});
