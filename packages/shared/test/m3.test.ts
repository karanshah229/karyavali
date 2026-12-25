import { describe, expect, it } from 'vitest';
import {
  addGroupPeople,
  applyGroup,
  buildGroup,
  buildMirror,
  buildRecurrence,
  buildTaskCopy,
  buildTimeLog,
  ContractError,
  dateOnlyInstantMs,
  DEFAULT_DIGEST,
  defaultColumns,
  deleteTimeLog,
  digestCounts,
  digestExcerpt,
  digestNextAt,
  digestPushText,
  digestUnset,
  dueDateOf,
  durationMinutes,
  editTask,
  editTimeLog,
  floatingDateKey,
  formatDuration,
  groupSelectionState,
  INBOX_PUSH_CATEGORY,
  INBOX_TYPES,
  M3_HISTORY_SENTENCES,
  mapColumnByCategory,
  mapTagsByName,
  markSeen,
  matchesShortId,
  mirrorAllowedColumns,
  mirrorDocId,
  mirrorLinkState,
  mirrorSnapshot,
  mirrorTargetColumn,
  moveConfirmation,
  needsLinkedTaskWarning,
  nextOccurrence,
  nthWeekdayOfMonth,
  originalOf,
  parseMirrorDocId,
  placeMirror,
  planDigest,
  planNextRepeat,
  presenceKey,
  presentPeople,
  presetOf,
  presetRule,
  recurrenceNextTaskId,
  RECURRENCE_WORDS,
  recurrenceSummary,
  replaceGroupPerson,
  resolveDigest,
  resolveMovedTask,
  resolvePrefs,
  setDigest,
  showsPresence,
  splitDuration,
  taskAccessList,
  TIME_LOG_LIMITS,
  timeTotals,
  weekOfMonth,
  zonedInstant,
  type Column,
  type Recurrence,
  type RecurrenceRule,
} from '../src';

const NOW = 'NOW' as unknown;
const holder: Column[] = [
  { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
  { id: 'later', name: 'Later', category: 'open', order: 'a1' },
  { id: 'done', name: 'Done', category: 'done', order: 'a2' },
];
const sourceProject = {
  name: 'Work',
  key: 'WORK',
  color: '#f00',
  archived: false,
  columns: [
    ...defaultColumns(),
    { id: 'review', name: 'Review', category: 'in_progress' as const, order: 'a15' },
  ],
};
const ms = (iso: string) => Date.parse(iso);
const ts = (iso: string) => ({ toMillis: () => ms(iso) });

describe('floating dates (E60)', () => {
  it('reads new (12:00 UTC) and old (local noon) date-only values as the same day', () => {
    expect(floatingDateKey(dateOnlyInstantMs('2026-12-05'))).toBe('2026-12-05');
    // Local noon in India (06:30 UTC) and in California (20:00 UTC).
    expect(dueDateOf({ dueAt: ts('2026-12-05T06:30:00Z'), dueHasTime: false })).toBe('2026-12-05');
    expect(dueDateOf({ dueAt: ts('2026-12-05T20:00:00Z'), dueHasTime: false })).toBe('2026-12-05');
    expect(dueDateOf({ dueAt: ts('2026-12-05T20:00:00Z'), dueHasTime: true })).toBeNull();
    expect(dueDateOf({ dueAt: null, dueDate: '2026-01-02' })).toBe('2026-01-02');
  });
  it('editTask writes dueDate and stops the repeat with the due date', () => {
    expect(
      editTask('a', { dueAt: 1, dueHasTime: false, dueDate: '2026-12-05' }, NOW),
    ).toMatchObject({ dueDate: '2026-12-05', dueHasTime: false });
    expect(editTask('a', { dueAt: null, repeating: true }, NOW)).toMatchObject({
      dueAt: null,
      dueDate: null,
      recurrence: null,
    });
    expect('recurrence' in editTask('a', { dueAt: null }, NOW)).toBe(false);
    expect(() => editTask('a', { dueAt: 1, dueDate: '2026-02-30' }, NOW)).toThrow(ContractError);
  });
});

describe('Linked tasks (mirrors)', () => {
  const source = {
    title: 'Buy router',
    columnId: 'review',
    statusCategory: 'in_progress' as const,
    dueAt: ts('2026-12-05T12:00:00Z'),
    dueHasTime: false,
    number: 4,
    archived: false,
  };
  it('ids are deterministic and parse back', () => {
    expect(mirrorDocId('P1', 'T1')).toBe('mirror_P1__T1');
    expect(parseMirrorDocId('mirror_P1__T1')).toEqual({ projectId: 'P1', taskId: 'T1' });
    expect(parseMirrorDocId('T1')).toBeNull();
    expect(() => mirrorDocId('P/1', 'T')).toThrow(ContractError);
  });
  it('snapshot shares only title, status, due date, ID and project name/colour (E42)', () => {
    const s = mirrorSnapshot(source, sourceProject, NOW);
    expect(s).toEqual({
      title: 'Buy router',
      statusLabel: 'Review',
      statusCategory: 'in_progress',
      dueAt: source.dueAt,
      dueHasTime: false,
      dueDate: '2026-12-05',
      shortId: 'WORK-4',
      projectName: 'Work',
      projectColor: '#f00',
      archived: false,
      updatedAt: NOW,
    });
    expect('assigneeIds' in s).toBe(false);
    expect(mirrorSnapshot(source, { ...sourceProject, archived: true }, NOW).archived).toBe(true);
  });
  it('category sync: first status of the type, else first Not started (A44)', () => {
    expect(mirrorTargetColumn(holder, 'done')?.id).toBe('done');
    expect(mirrorTargetColumn(holder, 'in_progress')?.id).toBe('todo');
    expect(
      mirrorAllowedColumns(holder, { linkState: 'live', snapshot: { statusCategory: 'open' } }).map(
        (c) => c.id,
      ),
    ).toEqual(['todo', 'later']);
    expect(
      mirrorAllowedColumns(holder, {
        linkState: 'live',
        snapshot: { statusCategory: 'in_progress' },
      }).map((c) => c.id),
    ).toEqual(['todo']);
    expect(
      mirrorAllowedColumns(holder, { linkState: 'frozen', snapshot: { statusCategory: 'open' } }),
    ).toHaveLength(3);
  });
  it('buildMirror and placeMirror', () => {
    const { id, task } = buildMirror(
      {
        holderProjectId: 'H',
        holderProject: { columns: holder },
        source: { projectId: 'P1', taskId: 'T1' },
        sourceTask: source,
        sourceProject,
        order: 'a0',
        actorId: 'karan',
      },
      NOW,
    );
    expect(id).toBe('mirror_P1__T1');
    expect(task).toMatchObject({
      kind: 'mirror',
      columnId: 'todo',
      statusCategory: 'open',
      assigneeIds: [],
      responsibleIds: [],
      tagIds: [],
      priority: null,
      dueAt: null,
      creatorId: 'karan',
      linkState: 'live',
      source: { projectId: 'P1', taskId: 'T1' },
    });
    expect(() =>
      buildMirror({
        holderProjectId: 'P1',
        holderProject: { columns: holder },
        source: { projectId: 'P1', taskId: 'T1' },
        sourceTask: source,
        sourceProject,
        order: 'a0',
        actorId: 'k',
      }),
    ).toThrow(ContractError);
    const live = { linkState: 'live' as const, snapshot: { statusCategory: 'open' as const } };
    expect(
      placeMirror(
        {
          holderProject: { columns: holder },
          mirror: live,
          columnId: 'later',
          order: 'b',
          actorId: 'k',
        },
        NOW,
      ),
    ).toMatchObject({ columnId: 'later', statusCategory: 'open' });
    expect(() =>
      placeMirror({
        holderProject: { columns: holder },
        mirror: live,
        columnId: 'done',
        order: 'b',
        actorId: 'k',
      }),
    ).toThrow(ContractError);
  });
  it('link state, warning and originals', () => {
    expect(mirrorLinkState({ sourceExists: true, sourceDeleted: true, adderCanSee: true })).toEqual(
      { linkState: 'frozen', frozenReason: 'deleted' },
    );
    expect(
      mirrorLinkState({ sourceExists: true, sourceDeleted: false, adderCanSee: false }),
    ).toEqual({ linkState: 'frozen', frozenReason: 'no_access' });
    expect(
      mirrorLinkState({ sourceExists: true, sourceDeleted: false, adderCanSee: true }).linkState,
    ).toBe('live');
    expect(
      needsLinkedTaskWarning({ seenWarning: false, holderPersonal: false, holderMemberCount: 2 }),
    ).toBe(true);
    expect(
      needsLinkedTaskWarning({ seenWarning: false, holderPersonal: true, holderMemberCount: 2 }),
    ).toBe(false);
    expect(
      needsLinkedTaskWarning({ seenWarning: true, holderPersonal: false, holderMemberCount: 5 }),
    ).toBe(false);
    expect(
      originalOf('H', 'm', { kind: 'mirror', source: { projectId: 'P', taskId: 'T' } }),
    ).toEqual({ projectId: 'P', taskId: 'T' });
    expect(resolvePrefs(null).seen).toEqual({});
    expect(markSeen('linkedTaskWarning', NOW)).toEqual({
      seen: { linkedTaskWarning: true },
      updatedAt: NOW,
    });
  });
});

describe('move to project', () => {
  it('maps status by type and tags by name', () => {
    expect(mapColumnByCategory(holder, 'in_progress')?.id).toBe('todo');
    const r = mapTagsByName(
      ['t1', 't2', 't3'],
      {
        t1: { name: 'Urgent', color: 'r' },
        t2: { name: 'home', color: 'g' },
        t3: { name: 'X', color: 'b' },
      },
      { a: { name: 'urgent', color: 'r' }, b: { name: 'HOME ', color: 'g' } },
    );
    expect(r).toEqual({ tagIds: ['a', 'b'], droppedTagNames: ['X'] });
  });
  it('confirmation lines, tombstones and old IDs', () => {
    const c = moveConfirmation({
      task: {
        tagIds: ['t3'],
        assigneeIds: ['amit', 'me'],
        statusCategory: 'done',
        parentId: 'P',
        mirrorCount: 2,
      },
      sourceTags: { t3: { name: 'X', color: 'b' } },
      target: { columns: holder, tags: {}, memberIds: ['me'] },
      subtaskCount: 3,
    });
    expect(c).toEqual({
      statusName: 'Done',
      subtaskCount: 3,
      becomesTopLevel: true,
      droppedTagNames: ['X'],
      assigneesNotInTarget: ['amit'],
      keepsLinkedTasks: true,
    });
    expect(resolveMovedTask({ movedTo: { projectId: 'H', taskId: 'T' } })).toEqual({
      projectId: 'H',
      taskId: 'T',
    });
    expect(resolveMovedTask({})).toBeNull();
    expect(matchesShortId({ previousShortIds: ['WORK-4'] }, 'HOME-13', 'work-4')).toBe(true);
    expect(matchesShortId({}, 'HOME-13', 'HOME-13')).toBe(true);
  });
});

describe('make a copy', () => {
  it('copies notes, tags by name, dates and repeat; subtasks and checklist unchecked; no assignees by default', () => {
    let n = 0;
    const rec = {
      seriesId: 'orig',
      index: 3,
      nextTaskId: 'x',
      freq: 'daily',
      byWeekday: [],
      ends: { type: 'never', on: null, count: null },
      anchor: { day: 1, month: 1, week: 1, weekday: 'mon', time: null },
    } as unknown as Recurrence;
    const r = buildTaskCopy(
      {
        original: {
          projectId: 'P',
          taskId: 'orig',
          task: {
            title: 'Plan trip',
            description: 'notes',
            priority: 'high',
            tagIds: ['t1', 't2'],
            assigneeIds: ['amit'],
            completion: { mode: 'all', doneBy: { amit: 1 } },
            checklist: [{ id: 'c1', text: 'Book', done: true }],
            recurrence: rec,
            dueAt: 5,
            dueHasTime: true,
          },
          tags: { t1: { name: 'Travel', color: 'x' }, t2: { name: 'Gone', color: 'y' } },
        },
        target: { projectId: 'H', columns: holder, tags: { z: { name: 'travel', color: 'x' } } },
        title: 'Plan trip 2',
        includeSubtasks: true,
        includeChecklist: true,
        includeAssignees: false,
        subtasks: [
          { id: 's2', task: { title: 'Grandchild', parentId: 's1', order: 'a1' } },
          {
            id: 's1',
            task: {
              title: 'Child',
              parentId: 'orig',
              order: 'a0',
              checklist: [{ id: 'k', text: 'x', done: true }],
            },
          },
        ],
        newId: () => `new${++n}`,
        actorId: 'me',
        order: 'a5',
      },
      NOW,
    );
    expect(r.root.id).toBe('new1');
    expect(r.root.task).toMatchObject({
      title: 'Plan trip 2',
      description: 'notes',
      priority: 'high',
      tagIds: ['z'],
      assigneeIds: [],
      responsibleIds: ['me'],
      creatorId: 'me',
      columnId: 'todo',
      completion: { mode: 'all', doneBy: {} },
      checklist: [{ id: 'c1', text: 'Book', done: false }],
      copyOf: { projectId: 'P', taskId: 'orig' },
      dueAt: 5,
      dueHasTime: true,
    });
    expect(r.root.task.recurrence).toMatchObject({ seriesId: 'new1', index: 0, nextTaskId: null });
    expect(r.droppedTagNames).toEqual(['Gone']);
    expect(r.subtasks.map((s) => [s.id, s.task.parentId, s.task.ancestorIds])).toEqual([
      ['new2', 'new1', ['new1']],
      ['new3', 'new2', ['new1', 'new2']],
    ]);
    expect(r.subtasks[0]?.task.checklist).toEqual([{ id: 'k', text: 'x', done: false }]);
    expect(r.subtasks[0]?.task.copyOf).toBeUndefined();
  });

  it('KD-77: a copy has the people of the copy above its subtasks, not of the original', () => {
    let n = 0;
    const copy = (includeAssignees: boolean) =>
      buildTaskCopy(
        {
          original: {
            projectId: 'P',
            taskId: 'o',
            task: { title: 'T', assigneeIds: ['amy'], inheritedIds: ['boss'] },
            tags: {},
          },
          target: { projectId: 'P', columns: defaultColumns(), tags: {} },
          title: 'Copy',
          includeSubtasks: true,
          includeChecklist: false,
          includeAssignees,
          subtasks: [
            { id: 's', task: { title: 'S', parentId: 'o', assigneeIds: ['bob'] } },
            { id: 'g', task: { title: 'G', parentId: 's', inheritedIds: ['amy', 'bob', 'boss'] } },
          ],
          newId: () => `n${++n}`,
          actorId: 'me',
          order: 'a0',
        } as never,
        NOW,
      );
    const people = (r: ReturnType<typeof copy>) =>
      [r.root, ...r.subtasks].map((t) => t.task.inheritedIds);
    expect(people(copy(true))).toEqual([undefined, ['amy'], ['amy', 'bob']]);
    expect(people(copy(false))).toEqual([undefined, undefined, undefined]);
  });
});

describe('time spent', () => {
  it('builds, edits and deletes entries within the limits', () => {
    expect(durationMinutes(0, 2, 30)).toBe(150);
    expect(durationMinutes(0, 1, 75)).toBe(119);
    expect(durationMinutes(1, 2, 30)).toBe(1590);
    expect(durationMinutes(0, 30, 0)).toBe(23 * 60);
    expect(durationMinutes(7, 0, 0)).toBe(TIME_LOG_LIMITS.maxMinutes);
    expect(
      buildTimeLog(
        {
          personId: 'me',
          minutes: 90,
          workDate: '2026-12-04',
          todayKey: '2026-12-05',
          note: ' x ',
        },
        NOW,
      ),
    ).toEqual({
      personId: 'me',
      minutes: 90,
      note: 'x',
      workDate: '2026-12-04',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      lastModifiedBy: 'me',
    });
    expect(() =>
      buildTimeLog({
        personId: 'me',
        minutes: 10081,
        workDate: '2026-12-05',
        todayKey: '2026-12-05',
      }),
    ).toThrow('too_long');
    expect(
      buildTimeLog({
        personId: 'me',
        minutes: 10080,
        workDate: '2026-12-05',
        todayKey: '2026-12-05',
      }).minutes,
    ).toBe(10080);
    expect(() =>
      buildTimeLog({ personId: 'me', minutes: 0, workDate: '2026-12-05', todayKey: '2026-12-05' }),
    ).toThrow('required');
    expect(() =>
      buildTimeLog({ personId: 'me', minutes: 5, workDate: '2026-12-06', todayKey: '2026-12-05' }),
    ).toThrow('not_allowed');
    expect(() =>
      buildTimeLog({
        personId: 'me',
        minutes: 5,
        workDate: '2026-12-05',
        todayKey: '2026-12-05',
        note: 'x'.repeat(201),
      }),
    ).toThrow('too_long');
    expect(editTimeLog('me', { minutes: 30 }, '2026-12-05', NOW)).toEqual({
      minutes: 30,
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
    expect(deleteTimeLog('me', NOW)).toEqual({
      deletedAt: NOW,
      lastModifiedBy: 'me',
      updatedAt: NOW,
    });
  });
  it('formats and totals', () => {
    expect([0, 45, 120, 150, 1440, 1455, 1575, 10080].map((m) => formatDuration(m))).toEqual([
      '0m',
      '45m',
      '2h',
      '2h 30m',
      '1d',
      '1d 15m',
      '1d 2h 15m',
      '7d',
    ]);
    expect(splitDuration(1590)).toEqual({ days: 1, hours: 2, minutes: 30 });
    const t = timeTotals([
      { personId: 'a', minutes: 60, deletedAt: null },
      { personId: 'b', minutes: 75, deletedAt: null },
      { personId: 'a', minutes: 120, deletedAt: null },
      { personId: 'b', minutes: 500, deletedAt: 'x' },
    ]);
    expect(t).toEqual({
      total: 255,
      byPerson: { a: 180, b: 75 },
      ranked: [
        { personId: 'a', minutes: 180 },
        { personId: 'b', minutes: 75 },
      ],
    });
  });
});

describe('repeats', () => {
  const tz = 'Asia/Kolkata';
  const dateOnly = (key: string) => ({
    dueAtMs: dateOnlyInstantMs(key),
    dueHasTime: false,
    dueDate: key,
  });
  const rule = (o: Partial<RecurrenceRule>): RecurrenceRule => ({
    freq: 'daily',
    interval: 1,
    byWeekday: [],
    monthMode: 'day',
    ends: { type: 'never', on: null, count: null },
    basis: 'due',
    tz,
    ...o,
  });
  const next = (
    r: Recurrence,
    due: { dueAtMs: number; dueHasTime: boolean; dueDate?: string },
    nowIso: string,
    completedIso = nowIso,
  ) => nextOccurrence(r, { due, completedAtMs: ms(completedIso), nowMs: ms(nowIso) });
  const key = (d: { year: number; month: number; day: number } | null) =>
    d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null;

  it('presets and summaries', () => {
    const due = dateOnly('2026-12-04'); // a Friday
    expect(presetRule('weekly', due, tz).byWeekday).toEqual(['fri']);
    const r = buildRecurrence({ rule: presetRule('monthly', due, tz), due, seriesId: 'T' });
    expect(recurrenceSummary(r)).toBe('Every month on the 4th');
    expect(
      recurrenceSummary(
        buildRecurrence({ rule: presetRule('weekdays', due, tz), due, seriesId: 'T' }),
      ),
    ).toBe('Every weekday');
    expect(
      recurrenceSummary(
        buildRecurrence({ rule: presetRule('yearly', due, tz), due, seriesId: 'T' }),
      ),
    ).toBe('Every year on 4 December');
    expect(
      recurrenceSummary(
        buildRecurrence({
          rule: rule({ freq: 'weekly', interval: 2, byWeekday: ['thu', 'mon'] }),
          due,
          seriesId: 'T',
        }),
      ),
    ).toBe('Every 2 weeks on Monday and Thursday');
    expect(
      recurrenceSummary(
        buildRecurrence({
          rule: rule({ freq: 'monthly', monthMode: 'weekday' }),
          due,
          seriesId: 'T',
        }),
      ),
    ).toBe('Every month on the first Friday');
    expect(presetOf(presetRule('weekdays', due, tz), due)).toBe('weekdays');
    expect(presetOf(rule({ interval: 3 }), due)).toBe('custom');
    expect(presetOf(null, null)).toBe('never');
    expect(() => buildRecurrence({ rule: rule({ freq: 'weekly' }), due, seriesId: 'T' })).toThrow(
      ContractError,
    );
    expect(() => buildRecurrence({ rule: rule({ interval: 100 }), due, seriesId: 'T' })).toThrow(
      ContractError,
    );
    expect(() =>
      buildRecurrence({ rule: rule({ tz: 'Nowhere/City' }), due, seriesId: 'T' }),
    ).toThrow(ContractError);
  });

  it('month end uses the last day and returns to the anchor (A68)', () => {
    const due = dateOnly('2026-01-31');
    const r = buildRecurrence({ rule: rule({ freq: 'monthly' }), due, seriesId: 'T' });
    expect(key(next(r, due, '2026-01-31T10:00:00Z'))).toBe('2026-02-28');
    expect(key(next(r, dateOnly('2026-02-28'), '2026-02-28T10:00:00Z'))).toBe('2026-03-31');
    const leap = dateOnly('2028-02-29');
    const y = buildRecurrence({ rule: rule({ freq: 'yearly' }), due: leap, seriesId: 'T' });
    expect(key(next(y, leap, '2028-02-29T10:00:00Z'))).toBe('2029-02-28');
  });

  it('monthly weekday mode keeps "last" (5th of its kind)', () => {
    expect(weekOfMonth({ year: 2026, month: 1, day: 30 })).toBe(-1); // 5th Friday
    expect(key(nthWeekdayOfMonth(2026, 2, 'fri', -1))).toBe('2026-02-27');
    const due = dateOnly('2026-01-30');
    const r = buildRecurrence({
      rule: rule({ freq: 'monthly', monthMode: 'weekday' }),
      due,
      seriesId: 'T',
    });
    expect(key(next(r, due, '2026-01-30T10:00:00Z'))).toBe('2026-02-27');
  });

  it('due basis skips missed dates to today or later; weekly with several days', () => {
    const due = dateOnly('2026-11-02'); // Monday
    const r = buildRecurrence({
      rule: rule({ freq: 'weekly', byWeekday: ['mon', 'thu'] }),
      due,
      seriesId: 'T',
    });
    expect(key(next(r, due, '2026-11-02T05:00:00Z'))).toBe('2026-11-05');
    // Completed a month late (Sat 5 Dec): next is Mon 7 Dec.
    expect(key(next(r, due, '2026-12-05T05:00:00Z'))).toBe('2026-12-07');
    const two = buildRecurrence({
      rule: rule({ freq: 'weekly', interval: 2, byWeekday: ['mon'] }),
      due,
      seriesId: 'T',
    });
    expect(key(next(two, due, '2026-11-02T05:00:00Z'))).toBe('2026-11-16');
  });

  it('completion basis counts from the completion day', () => {
    const due = dateOnly('2026-11-02');
    const r = buildRecurrence({
      rule: rule({ interval: 3, basis: 'completion' }),
      due,
      seriesId: 'T',
    });
    expect(key(next(r, due, '2026-12-05T05:00:00Z'))).toBe('2026-12-08');
  });

  it('ends: after n counts this task; on a date is inclusive', () => {
    const due = dateOnly('2026-12-01');
    const after = buildRecurrence({
      rule: rule({ ends: { type: 'after', on: null, count: 2 } }),
      due,
      seriesId: 'T',
    });
    expect(key(next(after, due, '2026-12-01T05:00:00Z'))).toBe('2026-12-02');
    expect(next({ ...after, index: 1 }, due, '2026-12-01T05:00:00Z')).toBeNull();
    const on = buildRecurrence({
      rule: rule({ ends: { type: 'on', on: '2026-12-02', count: null } }),
      due,
      seriesId: 'T',
    });
    expect(key(next(on, due, '2026-12-01T05:00:00Z'))).toBe('2026-12-02');
    expect(next(on, dateOnly('2026-12-02'), '2026-12-02T05:00:00Z')).toBeNull();
  });

  it('timed tasks keep their wall-clock time across daylight saving (A68)', () => {
    const ny = 'America/New_York';
    const dueAtMs = zonedInstant({ year: 2026, month: 3, day: 2 }, '09:00', ny); // Mon, EST
    expect(new Date(dueAtMs).toISOString()).toBe('2026-03-02T14:00:00.000Z');
    const r = buildRecurrence({
      rule: rule({ freq: 'weekly', byWeekday: ['mon'], tz: ny }),
      due: { dueAtMs, dueHasTime: true },
      seriesId: 'T',
    });
    expect(r.anchor.time).toBe('09:00');
    const plan = planNextRepeat(
      r,
      { dueAtMs, dueHasTime: true, startAtMs: dueAtMs - 86_400_000, startHasTime: true },
      dueAtMs,
      dueAtMs,
    );
    expect(plan.last).toBe(false);
    if (!plan.last) {
      expect(new Date(plan.dueAtMs).toISOString()).toBe('2026-03-09T13:00:00.000Z'); // EDT
      expect(new Date(plan.startAtMs ?? 0).toISOString()).toBe('2026-03-08T13:00:00.000Z');
      expect(plan.dueDate).toBeNull();
    }
  });

  it('date-only next dates are floating, start moves by the same days', () => {
    const due = dateOnly('2026-12-05');
    const r = buildRecurrence({ rule: rule({}), due, seriesId: 'S' });
    const plan = planNextRepeat(
      r,
      { ...due, startAtMs: dateOnlyInstantMs('2026-12-03'), startHasTime: false },
      ms('2026-12-05T04:00:00Z'),
      ms('2026-12-05T04:00:00Z'),
    );
    expect(plan).toEqual({
      last: false,
      dueAtMs: dateOnlyInstantMs('2026-12-06'),
      dueHasTime: false,
      dueDate: '2026-12-06',
      startAtMs: dateOnlyInstantMs('2026-12-04'),
      startHasTime: false,
      startDate: '2026-12-04',
    });
    expect(recurrenceNextTaskId(r)).toBe('S_r1');
  });
});

describe('daily summary', () => {
  const tz = 'Asia/Kolkata';
  it('next run and prefs', () => {
    // KD-42: unset means on at 8:00; only an explicit false is off.
    expect(resolveDigest(undefined)).toEqual({ enabled: true, time: '08:00' });
    expect(resolveDigest({ time: '07:15' })).toEqual({ enabled: true, time: '07:15' });
    expect(resolveDigest({ enabled: false })).toEqual({ enabled: false, time: '08:00' });
    expect(resolveDigest({ enabled: true, time: 'bad' })).toEqual({ enabled: true, time: '08:00' });
    expect(DEFAULT_DIGEST).toEqual({ enabled: true, time: '08:00' });
    expect(digestUnset(undefined)).toBe(true);
    expect(digestUnset({ time: '07:15' })).toBe(true);
    expect(digestUnset({ enabled: false })).toBe(false);
    expect(digestUnset({ enabled: true })).toBe(false);
    expect(resolvePrefs(null).digest).toEqual({ enabled: true, time: '08:00' });
    expect(resolvePrefs({ digest: { enabled: false, time: '09:00' } }).digest).toEqual({
      enabled: false,
      time: '09:00',
    });
    expect(digestNextAt({ enabled: false, time: '08:00' }, tz, 0)).toBeNull();
    // 08:00 IST = 02:30 UTC. At 03:00 UTC on 5 Dec, the next run is 6 Dec.
    expect(
      new Date(
        digestNextAt({ enabled: true, time: '08:00' }, tz, ms('2026-12-05T03:00:00Z')) ?? 0,
      ).toISOString(),
    ).toBe('2026-12-06T02:30:00.000Z');
    expect(
      new Date(
        digestNextAt({ enabled: true, time: '08:00' }, tz, ms('2026-12-05T02:00:00Z')) ?? 0,
      ).toISOString(),
    ).toBe('2026-12-05T02:30:00.000Z');
    expect(setDigest({ enabled: true, time: '07:30' }, NOW)).toEqual({
      digest: { enabled: true, time: '07:30' },
      updatedAt: NOW,
    });
    expect(() => setDigest({ time: '25:00' })).toThrow(ContractError);
  });
  it('counts due today and overdue by floating day; texts', () => {
    const c = planDigest({
      tasks: [
        { title: 'Pay rent', dueAtMs: dateOnlyInstantMs('2026-12-03'), dueHasTime: false },
        { title: 'Buy router', dueAtMs: dateOnlyInstantMs('2026-12-05'), dueHasTime: false },
        { title: 'Call electrician', dueAtMs: ms('2026-12-05T10:00:00Z'), dueHasTime: true },
        { title: 'Water plants', dueAtMs: dateOnlyInstantMs('2026-12-05'), dueHasTime: false },
        { title: 'Later', dueAtMs: dateOnlyInstantMs('2026-12-06'), dueHasTime: false },
      ],
      unreadYesterday: 5,
      nowMs: ms('2026-12-05T02:30:00Z'),
      timeZone: tz,
    });
    expect(c).toMatchObject({
      dateKey: '2026-12-05',
      dueToday: 3,
      overdue: 1,
      updates: 5,
      empty: false,
    });
    expect(c.todayTitles[0]).toBe('Call electrician');
    expect(digestCounts(c)).toBe('3 due today, 1 overdue, 5 updates yesterday');
    expect(digestExcerpt(c)).toBe(
      'Overdue: Pay rent\nToday: Call electrician, Buy router and 1 more',
    );
    expect(digestPushText(c)).toEqual({
      title: '3 due today, 1 overdue',
      body: 'Call electrician, Buy router and 2 more',
    });
    const quiet = planDigest({ tasks: [], unreadYesterday: 0, nowMs: 0, timeZone: tz });
    expect(quiet.empty).toBe(true);
    expect(digestPushText({ ...quiet, updates: 1 })).toEqual({
      title: '1 update yesterday',
      body: 'Open your Inbox to catch up.',
    });
  });
});

describe('groups', () => {
  it('limits, selection and number change', () => {
    expect(buildGroup({ name: ' Family ', memberPersonIds: ['a', 'b', 'a'] }, NOW)).toEqual({
      name: 'Family',
      memberPersonIds: ['a', 'b'],
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(() => buildGroup({ name: 'x'.repeat(41), memberPersonIds: [] })).toThrow('too_long');
    expect(() =>
      buildGroup({ name: 'Big', memberPersonIds: Array.from({ length: 51 }, (_, i) => `p${i}`) }),
    ).toThrow('too_many');
    expect(addGroupPeople({ memberPersonIds: ['a'] }, ['b', 'a'], NOW).memberPersonIds).toEqual([
      'a',
      'b',
    ]);
    const g = { memberPersonIds: ['a', 'b', 'c'] };
    expect(groupSelectionState(g, ['a'])).toBe('some');
    expect(applyGroup(g, ['a'])).toEqual({ selected: ['a', 'b', 'c'], limited: false });
    expect(applyGroup(g, ['a', 'b', 'c', 'z'])).toEqual({ selected: ['z'], limited: false });
    expect(applyGroup(g, ['x', 'y'], 4)).toEqual({ selected: ['x', 'y'], limited: true });
    expect(replaceGroupPerson(['a', 'b'], 'a', 'b')).toEqual(['b']);
    expect(replaceGroupPerson(['a'], 'z', 'b')).toBeNull();
  });
});

describe('presence', () => {
  it('keys, people and access lists', () => {
    expect(presenceKey('P', 'T')).toBe('P__T');
    expect(
      presentPeople(
        { me: { c1: { at: 9 } }, amit: { c1: { at: 1 }, c2: { at: 5 } }, priya: { c1: { at: 3 } } },
        'me',
      ),
    ).toEqual(['amit', 'priya']);
    expect(presentPeople(null, 'me')).toEqual([]);
    expect(showsPresence({ projectMemberCount: 1, assigneeIds: ['me'], me: 'me' })).toBe(false);
    expect(showsPresence({ projectMemberCount: 1, assigneeIds: ['amit'], me: 'me' })).toBe(true);
    expect(
      taskAccessList({
        kind: 'task',
        memberIds: ['b', 'a'],
        assigneeIds: ['c', 'a'],
        deleted: false,
      }),
    ).toEqual(['a', 'b', 'c']);
    expect(
      taskAccessList({ kind: 'mirror', memberIds: ['h'], assigneeIds: ['x'], deleted: false }),
    ).toEqual(['h']);
    expect(taskAccessList({ kind: 'task', memberIds: ['a'], deleted: true })).toEqual([]);
  });
});

describe('M3 Inbox and History words', () => {
  it('new Inbox types are Inbox-only (the summary has its own channel)', () => {
    for (const t of ['mirror_frozen', 'moved_project', 'daily_summary'] as const) {
      expect(INBOX_TYPES).toContain(t);
      expect(INBOX_PUSH_CATEGORY[t]).toBeNull();
    }
    expect(M3_HISTORY_SENTENCES.mirror_added_original).toBe(
      '{actor} added this to another project',
    );
  });
});

describe('repeat summaries and durations in every language (D16)', () => {
  const base = {
    interval: 1,
    byWeekday: [] as Recurrence['byWeekday'],
    monthMode: 'day' as const,
    anchor: { day: 1, month: 12, week: 1, weekday: 'fri' as const, time: null },
  };
  const weekly = {
    ...base,
    freq: 'weekly' as const,
    interval: 2,
    byWeekday: ['thu', 'mon'] as Recurrence['byWeekday'],
  };
  const monthlyWeekday = { ...base, freq: 'monthly' as const, monthMode: 'weekday' as const };
  const yearly = { ...base, freq: 'yearly' as const };
  const daily = { ...base, freq: 'daily' as const, interval: 3 };

  it.each([
    [
      'en',
      'Every 2 weeks on Monday and Thursday',
      'Every month on the first Friday',
      'Every year on 1 December',
      'Every 3 days',
    ],
    ['hi', 'हर 2 हफ़्ते सोमवार और गुरुवार को', 'हर महीने पहले शुक्रवार को', 'हर साल 1 दिसंबर को', 'हर 3 दिन'],
    [
      'fr',
      'Toutes les 2 semaines le lundi et jeudi',
      'Tous les mois le premier vendredi',
      'Tous les ans le 1er décembre',
      'Tous les 3 jours',
    ],
    [
      'de',
      'Alle 2 Wochen am Montag und Donnerstag',
      'Jeden Monat am ersten Freitag',
      'Jedes Jahr am 1. Dezember',
      'Alle 3 Tage',
    ],
  ] as const)('%s', (locale, w, mw, y, d) => {
    expect(recurrenceSummary(weekly, locale)).toBe(w);
    expect(recurrenceSummary(monthlyWeekday, locale)).toBe(mw);
    expect(recurrenceSummary(yearly, locale)).toBe(y);
    expect(recurrenceSummary(daily, locale)).toBe(d);
  });

  it('monthly day and words table', () => {
    const monthly = { ...base, freq: 'monthly' as const, anchor: { ...base.anchor, day: 5 } };
    expect(recurrenceSummary(monthly)).toBe('Every month on the 5th');
    expect(recurrenceSummary(monthly, 'de')).toBe('Jeden Monat am 5.');
    expect(recurrenceSummary(monthly, 'hi')).toBe('हर महीने 5 तारीख को');
    expect(recurrenceSummary(monthly, RECURRENCE_WORDS.fr)).toBe('Tous les mois le 5');
  });

  it('formats durations', () => {
    expect(formatDuration(150, 'fr')).toBe('2 h 30 min');
    expect(formatDuration(1575, 'de')).toBe('1 T. 2 Std. 15 Min.');
    expect(formatDuration(45, 'hi')).toBe('45 मि');
    expect(formatDuration(0, 'en')).toBe('0m');
  });
});
