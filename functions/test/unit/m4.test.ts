import { inflateRawSync } from 'node:zlib';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { ruleWriteStamp, type FieldDef, type ImportPayload } from '@karyavali/shared';
import { customFieldDrafts, diffTask, subtaskDrafts } from '../../src/audit/diff';
import {
  fieldDefAuditDrafts,
  planFieldDefChanges,
  removedFieldRefs,
} from '../../src/fields/service';
import { ruleChangeToUpdate } from '../../src/automation/service';
import { parentsFirst, planStructure } from '../../src/imports/service';
import { projectCsvRows } from '../../src/exports/service';
import { buildZip, crc32 } from '../../src/lib/zip';
import { planTaskNotifications, pushText } from '../../src/notify/plan';
import { cardFields } from '../../src/collab/plan';

const def = (o: Partial<FieldDef<unknown>>): FieldDef<unknown> => ({
  name: 'F',
  type: 'text',
  options: [],
  order: 'a0',
  createdAt: null,
  deletedAt: null,
  ...o,
});

describe('field definition changes (E63, E66)', () => {
  const before = {
    fieldDefs: {
      cost: def({ name: 'Cost', type: 'number' }),
      room: def({
        name: 'Room',
        type: 'select',
        options: [
          { id: 'k', name: 'Kitchen' },
          { id: 'h', name: 'Hall' },
        ],
      }),
      paid: def({ name: 'Paid', type: 'yesno' }),
    },
  };
  it('finds added, renamed, deleted fields and options, and type changes to revert', () => {
    const after = {
      fieldDefs: {
        cost: def({ name: 'Price', type: 'number' }),
        room: def({
          name: 'Room',
          type: 'select',
          options: [
            { id: 'k', name: 'Kitchen!' },
            { id: 'b', name: 'Bath' },
          ],
        }),
        paid: def({ name: 'Paid', type: 'text' }),
        size: def({ name: 'Size' }),
      },
    };
    const c = planFieldDefChanges(before, after);
    expect(c.added.map((x) => x.id)).toEqual(['size']);
    expect(c.renamed).toEqual([{ id: 'cost', old: 'Cost', new: 'Price' }]);
    expect(c.typeReverts).toEqual([{ id: 'paid', type: 'yesno' }]);
    expect(c.optionsAdded.map((x) => x.option.id)).toEqual(['b']);
    expect(c.optionsRenamed).toEqual([
      { fieldId: 'room', fieldName: 'Room', old: 'Kitchen', new: 'Kitchen!' },
    ]);
    expect(c.optionsDeleted.map((x) => x.option.id)).toEqual(['h']);
    expect(fieldDefAuditDrafts(c).map((d) => d.type)).toEqual([
      'field_added',
      'field_renamed',
      'field_option_added',
      'field_option_renamed',
      'field_option_deleted',
    ]);
    expect(removedFieldRefs(c).options).toEqual([{ fieldId: 'room', id: 'h', name: 'Hall' }]);
  });
  it('a soft delete is a deleted field', () => {
    const c = planFieldDefChanges(before, {
      fieldDefs: { ...before.fieldDefs, cost: def({ name: 'Cost', type: 'number', deletedAt: 5 }) },
    });
    expect(c.deleted.map((x) => x.id)).toEqual(['cost']);
    expect(removedFieldRefs(c).fields).toEqual([{ id: 'cost', name: 'Cost' }]);
  });
});

describe('History for M4 (E67, E74, E77, E80)', () => {
  const defs = {
    cost: def({ name: 'Cost', type: 'number' }),
    room: def({ name: 'Room', type: 'select', options: [{ id: 'k', name: 'Kitchen' }] }),
    paid: def({ name: 'Paid', type: 'yesno' }),
  };
  const base = { kind: 'task', title: 'T', columnId: 'todo', lastModifiedBy: 'a' };
  it('one field_changed per custom field with name and label snapshots', () => {
    const d = customFieldDrafts(
      { ...base, fields: { cost: 5, paid: false } },
      { ...base, fields: { cost: 7.5, room: 'k' } },
      { fieldDefs: defs },
    );
    expect(d.map((x) => [x.field, x.old, x.new, x.meta?.oldLabel, x.meta?.newLabel])).toEqual([
      ['custom:cost', 5, 7.5, '5', '7.5'],
      ['custom:room', null, 'k', null, 'Kitchen'],
    ]);
  });
  it('imported tasks get no create entry from the trigger; template tasks say so', () => {
    expect(diffTask(null, { ...base, origin: 'import' })).toEqual([]);
    expect(diffTask(null, { ...base, origin: 'template', templateName: 'Trip' })[0]).toMatchObject({
      type: 'created_from_template',
      meta: { templateName: 'Trip' },
    });
    expect(subtaskDrafts('c', null, { ...base, origin: 'import', parentId: 'p' })).toEqual([]);
  });
  it('field clean-up writes are silent in the diff (the clean-up writes its own entry)', () => {
    const d = diffTask(
      { ...base, fields: { cost: 5 } },
      { ...base, fields: {}, serverWrite: { kind: 'bulk', id: 'x', reason: 'field_deleted' } },
      { fieldDefs: defs },
    );
    expect(d).toEqual([]);
  });
});

describe('rule writes (E73)', () => {
  it('turns a planned change into one stamped update', () => {
    const stamp = ruleWriteStamp({
      ruleId: 'r1',
      runId: 'run1',
      ruleName: 'Hand off',
      causeActorId: 'amit',
      causeEventId: 'e1',
      causeType: 'moved_to',
    });
    const u = ruleChangeToUpdate(
      {
        columnId: 'todo',
        statusCategory: 'open',
        clearCompletion: true,
        dueAtMs: 1000,
        dueHasTime: false,
        dueDate: '1970-01-01',
        setFields: { cost: 3 },
        clearFields: ['room'],
        archived: true,
      },
      stamp,
    );
    expect(u).toMatchObject({
      serverWrite: stamp,
      columnId: 'todo',
      statusCategory: 'open',
      'completion.doneBy': {},
      dueAt: Timestamp.fromMillis(1000),
      dueDate: '1970-01-01',
      'fields.cost': 3,
      archived: true,
    });
    expect(u['fields.room']).toEqual(FieldValue.delete());
  });
});

describe('notifications (E76, E77)', () => {
  const ctx = {
    projectId: 'p',
    taskId: 't',
    actorId: 'amit',
    memberIds: ['amit', 'neha'],
    commenterIds: [],
    columnOf: (id: unknown) => ({
      name: String(id),
      category: id === 'done' ? 'done' : 'open',
      deleted: false,
    }),
    meta: {},
  };
  it('imported and template tasks notify no one', () => {
    expect(
      planTaskNotifications(
        null,
        { origin: 'import', assigneeIds: ['neha'], creatorId: 'amit' },
        ctx,
      ),
    ).toEqual([]);
    expect(planTaskNotifications(null, { origin: 'template', assigneeIds: ['neha'] }, ctx)).toEqual(
      [],
    );
  });
  it('rule-made changes use rule wording', () => {
    expect(
      pushText({
        type: 'assigned',
        actorName: 'X',
        taskTitle: 'Fix',
        projectName: 'Home',
        ruleName: 'R',
      }),
    ).toEqual({
      title: 'A rule assigned you a task',
      body: 'Fix · Home',
    });
    expect(
      pushText({
        type: 'completed',
        actorName: 'X',
        taskTitle: 'Fix',
        projectName: 'Home',
        ruleName: 'R',
      }),
    ).toEqual({ title: 'Fix was completed', body: 'Rule "R" · Home' });
  });
  it('project cards carry live field definitions (E65)', () => {
    const card = cardFields(
      { name: 'P', fieldDefs: { a: def({ name: 'A' }), b: def({ name: 'B', deletedAt: 1 }) } },
      [],
      [],
    );
    expect(Object.keys(card.fieldDefs as object)).toEqual(['a']);
  });
});

const payload = (o: Partial<ImportPayload> = {}): ImportPayload => ({
  format: 'karyavali-import',
  version: 1,
  fileName: 'f.csv',
  sourceKind: 'csv',
  timeZone: 'UTC',
  target: { kind: 'existing', projectId: 'p' },
  addPeopleAsMembers: false,
  statuses: [
    { ref: 's1', columnId: 'todo' },
    { ref: 's2', name: 'Review', category: 'in_progress' },
    { ref: 's3', name: 'doing', category: 'in_progress' },
  ],
  tags: [
    { ref: 't1', name: 'Bug', color: 'red' },
    { ref: 't2', name: 'new', color: 'blue' },
  ],
  fields: [
    { ref: 'f1', name: 'Cost', type: 'number' },
    { ref: 'f2', name: 'Room', type: 'select', options: ['Kitchen'] },
  ],
  people: [],
  tasks: [],
  relations: [],
  skipped: 0,
  problems: [],
  ...o,
});

describe('import job planning (E77)', () => {
  it('adds statuses, tags and fields with deterministic ids, reusing names', () => {
    const s = planStructure('job-123456789', payload(), {
      columns: [
        { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
        { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
        { id: 'done', name: 'Done', category: 'done', order: 'a2' },
      ],
      tags: { bug: { name: 'bug', color: 'gray' } },
      fieldDefs: { cost: def({ name: 'cost', type: 'number' }) },
    });
    expect(s.statusCol.get('s1')).toBe('todo');
    expect(s.statusCol.get('s2')).toBe('ijob12345_s2');
    expect(s.statusCol.get('s3')).toBe('doing');
    expect(s.tagId.get('t1')).toBe('bug');
    expect(s.tagId.get('t2')).toBe('ijob12345_t2');
    expect(s.fieldId.get('f1')).toBe('cost');
    expect(s.fieldDefs['ijob12345_f2']?.options).toEqual([{ id: 'o1', name: 'Kitchen' }]);
    expect((s.projectUpdate.columns as { id: string; order: string }[]).at(-1)).toMatchObject({
      id: 'ijob12345_s2',
    });
    // Same plan again (a retry) gives the same ids.
    const again = planStructure('job-123456789', payload(), {
      columns: s.columns,
      tags: { bug: { name: 'bug', color: 'gray' }, ijob12345_t2: { name: 'new', color: 'blue' } },
      fieldDefs: s.fieldDefs,
    });
    expect(again.projectUpdate).toEqual({});
  });
  it('orders parents before children', () => {
    const t = (row: number, parentRow: number | null) =>
      ({ row, parentRow }) as unknown as ImportPayload['tasks'][number];
    expect(parentsFirst([t(1, 3), t(2, null), t(3, 2)]).map((x) => x.row)).toEqual([2, 3, 1]);
  });
});

describe('export (E79)', () => {
  it('writes the fixed columns, names, guarded text and field columns', () => {
    const rows = projectCsvRows(
      {
        id: 'p',
        role: 'member',
        data: {
          key: 'HOME',
          columns: [{ id: 'todo', name: 'To do', category: 'open', order: 'a0' }],
          tags: { t: { name: 'Bills' } },
          fieldDefs: {
            cost: def({ name: 'Cost', type: 'number' }),
            paid: def({ name: 'Paid', type: 'yesno', order: 'a1' }),
          },
        },
        tasks: [
          {
            id: 'x',
            data: {
              number: 3,
              title: '=HYPERLINK("x")',
              columnId: 'todo',
              priority: 'high',
              tagIds: ['t'],
              assigneeIds: ['amit'],
              creatorId: 'neha',
              dueDate: '2026-12-05',
              checklist: [{ text: 'a', done: true }],
              fields: { cost: -5 },
              archived: false,
            },
          },
        ],
      },
      new Map([
        ['amit', 'Amit'],
        ['neha', 'Neha'],
      ]),
      'Asia/Kolkata',
    );
    expect(rows[0]?.slice(-3)).toEqual(['Archived', 'Cost', 'Paid']);
    const r = rows[1] ?? [];
    expect(r[0]).toEqual({ value: 'HOME-3', guard: false });
    expect(r[1]).toBe('=HYPERLINK("x")'); // toCsv adds the guard
    expect(r[4]).toEqual({ value: 'High', guard: false });
    expect(r.slice(5, 9)).toEqual(['Bills', 'Amit', 'Neha', { value: '2026-12-05', guard: false }]);
    expect(r[11]).toBe('[x] a');
    expect(r.slice(-2)).toEqual([
      { value: '-5', guard: false },
      { value: 'No', guard: false },
    ]);
  });
  it('builds a readable zip', () => {
    const data = Buffer.from('ID,Title\r\nA-1,Tea\r\n', 'utf8');
    const zip = buildZip([{ name: 'A-2026-12-05.csv', data }]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    const nameLen = zip.readUInt16LE(26);
    const size = zip.readUInt32LE(18);
    const body = zip.subarray(30 + nameLen, 30 + nameLen + size);
    expect(inflateRawSync(body).toString('utf8')).toBe(data.toString('utf8'));
    expect(zip.readUInt32LE(14)).toBe(crc32(data));
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });
});
