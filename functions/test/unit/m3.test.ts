import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { buildRecurrence, dateOnlyInstantMs, defaultColumns, presetRule } from '@karyavali/shared';
import { diffMirror, diffTask, recurrenceDrafts, subtaskDrafts } from '../../src/audit/diff';
import {
  adderCanSee,
  mirrorCategoryFix,
  mirrorRefusal,
  planMirrorPlacement,
  planMirrorRefresh,
} from '../../src/mirrors/plan';
import { floatingDay, planTaskFixes } from '../../src/tasks/integrity';
import { planTaskNotifications } from '../../src/notify/plan';
import { accessChanged, accessValue } from '../../src/presence/service';
import { shouldSpawnRepeat } from '../../src/tasks/recurrence';
import { diffTimeLog } from '../../src/time/service';
import { buildDigestMessage } from '../../src/notify/digest';

const columns = defaultColumns();
const NOW = 'NOW';
const sourceProject = {
  name: 'Work',
  key: 'WORK',
  color: '#f00',
  memberIds: ['alice', 'bob'],
  columns,
};
const source = {
  kind: 'task',
  title: 'Buy router',
  columnId: 'doing',
  statusCategory: 'in_progress',
  number: 4,
  assigneeIds: ['carol'],
  responsibleIds: ['carol'],
  deletedAt: null,
  archived: false,
};
const mirror = {
  kind: 'mirror',
  title: 'old',
  columnId: 'todo',
  statusCategory: 'open',
  creatorId: 'bob',
  linkState: 'live',
  snapshot: { statusCategory: 'open', title: 'old' },
  source: { projectId: 'P', taskId: 'T' },
  deletedAt: null,
};

describe('Linked task plans', () => {
  it('access of the adder: member of the original project or assignee', () => {
    expect(adderCanSee('bob', source, sourceProject)).toBe(true);
    expect(adderCanSee('carol', source, sourceProject)).toBe(true);
    expect(adderCanSee('dave', source, sourceProject)).toBe(false);
    expect(adderCanSee('bob', null, sourceProject)).toBe(false);
  });
  it('refusals on sync', () => {
    expect(mirrorRefusal({ holderProjectId: 'H', mirror, source, sourceProject })).toBeNull();
    expect(
      mirrorRefusal({
        holderProjectId: 'H',
        mirror: { ...mirror, creatorId: 'dave' },
        source,
        sourceProject,
      }),
    ).toBe('no_access');
    expect(mirrorRefusal({ holderProjectId: 'P', mirror, source, sourceProject })).toBe(
      'same_project',
    );
    expect(
      mirrorRefusal({
        holderProjectId: 'H',
        mirror,
        source: { ...source, kind: 'mirror' },
        sourceProject,
      }),
    ).toBe('linked');
    expect(
      mirrorRefusal({
        holderProjectId: 'H',
        mirror,
        source: { ...source, deletedAt: 1 },
        sourceProject,
      }),
    ).toBe('missing');
  });
  it('refresh: snapshot, title and category sync to the first status of the new type', () => {
    const r = planMirrorRefresh({
      mirror,
      source,
      sourceProject,
      holderColumns: columns,
      now: NOW,
    });
    expect(r.live).toBe(true);
    expect(r.update).toMatchObject({
      title: 'Buy router',
      columnId: 'doing',
      statusCategory: 'in_progress',
      serverNote: { code: 'mirror_synced', at: NOW },
      snapshot: {
        statusLabel: 'In progress',
        shortId: 'WORK-4',
        projectName: 'Work',
        statusCategory: 'in_progress',
      },
    });
    // Nothing changed: no write.
    const same = {
      ...mirror,
      ...r.update,
      snapshot: { ...(r.update?.snapshot as object), updatedAt: 'OLD' },
    };
    expect(
      planMirrorRefresh({ mirror: same, source, sourceProject, holderColumns: columns, now: NOW })
        .update,
    ).toBeNull();
  });
  it('refresh: stops (keeping values) and resumes', () => {
    const lost = planMirrorRefresh({
      mirror: { ...mirror, creatorId: 'dave' },
      source,
      sourceProject,
      holderColumns: columns,
      now: NOW,
    });
    expect(lost).toMatchObject({
      froze: 'no_access',
      live: false,
      update: { linkState: 'frozen', frozenReason: 'no_access', frozenAt: NOW },
    });
    expect(lost.update?.snapshot).toBeUndefined();
    const gone = planMirrorRefresh({
      mirror,
      source: { ...source, deletedAt: 1 },
      sourceProject,
      holderColumns: columns,
      now: NOW,
    });
    expect(gone.froze).toBe('deleted');
    const back = planMirrorRefresh({
      mirror: { ...mirror, linkState: 'frozen', frozenReason: 'deleted' },
      source,
      sourceProject,
      holderColumns: columns,
      now: NOW,
    });
    expect(back.resumed).toBe(true);
    expect(back.update).toMatchObject({ linkState: 'live', frozenReason: null, frozenAt: null });
  });
  it('placement: same type stays; other type or not allowed moves; frozen stays', () => {
    const live = { ...mirror, columnId: 'doing', snapshot: { statusCategory: 'in_progress' } };
    expect(planMirrorPlacement(live, columns, 'in_progress')).toBeNull();
    expect(planMirrorPlacement({ ...live, columnId: 'done' }, columns, null)).toEqual({
      columnId: 'doing',
      statusCategory: 'in_progress',
    });
    expect(
      planMirrorPlacement({ ...live, linkState: 'frozen', columnId: 'done' }, columns, null),
    ).toBeNull();
    expect(mirrorCategoryFix({ columnId: 'done', statusCategory: 'open' }, columns)).toBe('done');
  });
});

describe('Linked task History', () => {
  const b = { ...mirror, columnId: 'todo', serverNote: null };
  it('added, placement, follows the original, stopped and resumed', () => {
    expect(diffMirror(null, mirror)[0]).toMatchObject({
      type: 'mirror_added',
      meta: { side: 'linked', sourceProjectId: 'P', sourceTaskId: 'T' },
    });
    expect(diffTask(null, mirror)[0]?.type).toBe('mirror_added');
    const ctx = { columns };
    expect(diffMirror(b, { ...b, columnId: 'doing' }, ctx)[0]).toMatchObject({
      type: 'status_moved',
      meta: { oldName: 'To do', newName: 'In progress' },
    });
    const synced = diffMirror(
      b,
      {
        ...b,
        columnId: 'doing',
        serverNote: { code: 'mirror_synced', at: 1 },
        snapshot: { statusLabel: 'Review', statusCategory: 'in_progress' },
      },
      ctx,
    );
    expect(synced[0]).toMatchObject({
      type: 'mirror_synced',
      meta: { statusLabel: 'Review', toName: 'In progress' },
    });
    expect(
      diffMirror(b, { ...b, linkState: 'frozen', frozenReason: 'no_access' })[0],
    ).toMatchObject({ type: 'mirror_frozen', meta: { reason: 'no_access', personId: 'bob' } });
    expect(diffMirror({ ...b, linkState: 'frozen' }, b)[0]?.type).toBe('mirror_resumed');
    expect(
      diffMirror(b, {
        ...b,
        source: { projectId: 'P', taskId: 'T2' },
        serverNote: { code: 'mirror_followed_repeat', at: 1 },
      })[0]?.type,
    ).toBe('mirror_followed_repeat');
  });
  it('a refused Linked task records nothing; remove and archive record as usual', () => {
    expect(
      diffMirror(b, { ...b, deletedAt: 1, serverNote: { code: 'mirror_denied', at: 1 } }),
    ).toEqual([]);
    expect(diffMirror(b, { ...b, deletedAt: 1 })[0]?.type).toBe('task_deleted');
    expect(diffMirror(b, { ...b, archived: true })[0]?.type).toBe('task_archived');
  });
});

describe('moves, copies and repeats in History', () => {
  it('a moved task, a tombstone and a copy record nothing from the diff', () => {
    expect(
      diffTask(null, { ...source, movedFrom: { projectId: 'P', taskId: 'T', at: 1 } }),
    ).toEqual([]);
    expect(
      diffTask(source, { ...source, movedTo: { projectId: 'Q', taskId: 'T' }, deletedAt: 1 }),
    ).toEqual([]);
    expect(diffTask(null, { ...source, copyOf: { projectId: 'P', taskId: 'T' } })).toEqual([]);
    expect(subtaskDrafts('S', null, { parentId: 'T', movedFrom: { projectId: 'P' } })).toEqual([]);
    expect(subtaskDrafts('S', null, { parentId: 'T', serverOrigin: 'recurrence' })).toEqual([]);
  });
  it('repeat set, changed, stopped (bookkeeping is not History), created from a repeat', () => {
    const due = { dueAtMs: dateOnlyInstantMs('2026-12-04'), dueHasTime: false };
    const rec = buildRecurrence({
      rule: presetRule('weekly', due, 'Asia/Kolkata'),
      due,
      seriesId: 'T',
    });
    expect(recurrenceDrafts({}, { recurrence: rec })[0]).toMatchObject({
      type: 'recurrence_set',
      meta: { summary: 'Every week on Friday' },
    });
    expect(
      recurrenceDrafts({ recurrence: rec }, { recurrence: { ...rec, nextTaskId: 'T_r1' } }),
    ).toEqual([]);
    expect(
      recurrenceDrafts({ recurrence: rec }, { recurrence: { ...rec, interval: 2 } })[0]?.type,
    ).toBe('recurrence_changed');
    expect(
      recurrenceDrafts({ recurrence: rec, dueAt: 1 }, { recurrence: null, dueAt: null })[0],
    ).toMatchObject({ type: 'recurrence_stopped', meta: { reason: 'due_cleared' } });
    expect(
      recurrenceDrafts({ recurrence: rec, dueAt: 1 }, { recurrence: null, dueAt: 1 })[0]?.meta,
    ).toBeNull();
    expect(
      diffTask(null, {
        ...source,
        recurrence: { ...rec, previousTaskId: 'T0', previousShortId: 'WORK-3' },
      })[0],
    ).toMatchObject({
      type: 'created_from_recurrence',
      meta: { previousTaskId: 'T0', previousShortId: 'WORK-3' },
    });
  });
  it('spawns only on entering Done with an unspent repeat and a due date', () => {
    const due = Timestamp.fromMillis(dateOnlyInstantMs('2026-12-04'));
    const rec = { seriesId: 'T', nextTaskId: null, lastOne: false };
    const b = { statusCategory: 'open', recurrence: rec, dueAt: due };
    expect(shouldSpawnRepeat(b, { ...b, statusCategory: 'done' })).toBe(true);
    expect(
      shouldSpawnRepeat(b, {
        ...b,
        statusCategory: 'done',
        recurrence: { ...rec, nextTaskId: 'x' },
      }),
    ).toBe(false);
    expect(shouldSpawnRepeat(b, { ...b, statusCategory: 'done', dueAt: null })).toBe(false);
    expect(
      shouldSpawnRepeat({ ...b, statusCategory: 'done' }, { ...b, statusCategory: 'done' }),
    ).toBe(false);
    expect(shouldSpawnRepeat(b, { ...b, statusCategory: 'done', kind: 'mirror' })).toBe(false);
  });
});

describe('time entry History', () => {
  it('logged, edited (minutes or date only), deleted', () => {
    const log = { personId: 'a', minutes: 30, workDate: '2026-12-05', deletedAt: null };
    expect(diffTimeLog('l', null, log)[0]).toMatchObject({
      type: 'time_logged',
      new: 30,
      meta: { logId: 'l', personId: 'a' },
    });
    expect(diffTimeLog('l', log, { ...log, note: 'x' })).toEqual([]);
    expect(diffTimeLog('l', log, { ...log, minutes: 45 })[0]).toMatchObject({
      type: 'time_edited',
      meta: { oldMinutes: 30, newMinutes: 45 },
    });
    expect(diffTimeLog('l', log, { ...log, deletedAt: 1 })[0]).toMatchObject({
      type: 'time_deleted',
      old: 30,
    });
    expect(diffTimeLog('l', log, null)).toEqual([]);
  });
});

describe('integrity: floating days and repeat stop', () => {
  it('derives dueDate/startDate and stops the repeat without a due date', () => {
    const t = (o: Record<string, unknown>) => ({
      kind: 'task',
      columnId: 'todo',
      statusCategory: 'open',
      assigneeIds: [],
      responsibleIds: ['a'],
      creatorId: 'a',
      ancestorIds: [],
      deletedAt: null,
      parentId: null,
      archived: false,
      ...o,
    });
    const local = Timestamp.fromMillis(Date.parse('2026-12-05T06:30:00Z'));
    expect(
      planTaskFixes(
        'T',
        null,
        t({ dueAt: local, dueHasTime: false }),
        { columns, deletedColumns: {} },
        null,
        NOW,
      ).update,
    ).toEqual({ dueDate: '2026-12-05' });
    expect(
      planTaskFixes(
        'T',
        null,
        t({ dueAt: local, dueHasTime: true, dueDate: '2026-12-05' }),
        { columns, deletedColumns: {} },
        null,
        NOW,
      ).update,
    ).toEqual({ dueDate: null });
    expect(
      planTaskFixes(
        'T',
        null,
        t({ dueAt: null, recurrence: { freq: 'daily' } }),
        { columns, deletedColumns: {} },
        null,
        NOW,
      ).update,
    ).toEqual({ recurrence: null });
    // A client's own day is kept when consistent with the instant (UTC+13 local noon).
    expect(
      floatingDay(Timestamp.fromMillis(Date.parse('2026-12-04T23:00:00Z')), false, '2026-12-05'),
    ).toBe('2026-12-05');
    expect(
      floatingDay(Timestamp.fromMillis(Date.parse('2026-12-04T23:00:00Z')), false, '2026-12-09'),
    ).toBe('2026-12-04');
  });
});

describe('notifications (M3)', () => {
  const ctx = {
    projectId: 'P',
    taskId: 'T',
    actorId: 'alice',
    memberIds: ['alice', 'bob', 'dave'],
    commenterIds: [],
    columnOf: (id: unknown) => {
      const c = columns.find((x) => x.id === id);
      return { name: c?.name ?? null, category: c?.category ?? null, deleted: false };
    },
    meta: { taskTitle: 'Buy router', projectName: 'Work' },
  };
  const before = {
    kind: 'task',
    columnId: 'todo',
    statusCategory: 'open',
    assigneeIds: ['carol'],
    responsibleIds: ['carol'],
    creatorId: 'alice',
  };
  it('adders of live Linked tasks get status moves (A49), once, if they can see it', () => {
    const events = planTaskNotifications(
      before,
      { ...before, columnId: 'done', statusCategory: 'done' },
      { ...ctx, linkedAdderIds: ['bob', 'carol', 'alice', 'mallory'] },
    );
    expect(
      events.map((e) => [e.recipientId, e.type, e.meta.viaLinkedTask ?? false]).sort(),
    ).toEqual([
      ['bob', 'completed', true],
      ['carol', 'completed', false],
    ]);
  });
  it('moved and repeat-created tasks notify no one', () => {
    expect(planTaskNotifications(null, { ...before, movedFrom: { projectId: 'X' } }, ctx)).toEqual(
      [],
    );
    expect(planTaskNotifications(null, { ...before, serverOrigin: 'recurrence' }, ctx)).toEqual([]);
    expect(planTaskNotifications(null, before, ctx).map((e) => e.type)).toEqual(['assigned']);
  });
  it('a person deleting their account is taken off tasks silently (KD-36)', () => {
    const stamp = { kind: 'bulk', id: 'account_deleted_carol', reason: 'account_deleted' };
    const after = {
      ...before,
      assigneeIds: [],
      responsibleIds: ['alice'],
      lastModifiedBy: 'carol',
      serverWrite: stamp,
    };
    expect(planTaskNotifications(before, after, { ...ctx, actorId: 'carol' })).toEqual([]);
    // Without the stamp the creator hears "unassigned themselves".
    expect(
      planTaskNotifications(
        before,
        { ...after, serverWrite: null },
        { ...ctx, actorId: 'carol' },
      ).map((e) => [e.recipientId, e.type]),
    ).toEqual([['alice', 'unassigned_self']]);
  });
  it('the daily summary push is quiet', () => {
    const m = buildDigestMessage('digest_2026-12-05', 3, ['t'], { title: 'a', body: 'b' });
    expect(m.apns?.payload?.aps).toMatchObject({ 'interruption-level': 'passive', badge: 3 });
    expect(m.apns?.payload?.aps?.sound).toBeUndefined();
    expect(m.android).toMatchObject({ priority: 'normal', notification: { channelId: 'digest' } });
  });
});

describe('presence access lists', () => {
  it('members + assignees; Linked tasks: holder members only; removed when deleted or moved', () => {
    expect(accessValue({ kind: 'task', assigneeIds: ['carol'] }, ['bob', 'alice'])).toEqual({
      alice: true,
      bob: true,
      carol: true,
    });
    expect(accessValue({ kind: 'mirror', assigneeIds: ['x'] }, ['bob'])).toEqual({ bob: true });
    expect(accessValue({ kind: 'task', deletedAt: 1 }, ['bob'])).toBeNull();
    expect(accessValue({ kind: 'task', movedTo: { projectId: 'Q' } }, ['bob'])).toBeNull();
    expect(accessValue(null, ['bob'])).toBeNull();
    expect(accessChanged({ assigneeIds: ['a', 'b'] }, { assigneeIds: ['b', 'a'] })).toBe(false);
    expect(accessChanged({ assigneeIds: [] }, { assigneeIds: ['a'] })).toBe(true);
    expect(accessChanged({ deletedAt: null }, { deletedAt: 1 })).toBe(true);
  });
});
