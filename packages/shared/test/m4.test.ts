import { describe, expect, it } from 'vitest';
import { JIRA_ALL_FIELDS_CSV } from './fixtures/jiraCsv';
import {
  addFieldDef,
  autoMapColumns,
  buildImportJob,
  buildImportPayload,
  buildRule,
  defaultRuleName,
  buildTemplateFromProject,
  BUILT_IN_TEMPLATES,
  conditionsMatch,
  ContractError,
  datesAmbiguous,
  decodeImportBytes,
  defaultColumns,
  deleteFieldDef,
  detectCsvKind,
  distinctValues,
  encodeUtf8,
  exportFileName,
  fieldValueLabel,
  guardCell,
  guessStatusCategory,
  importSummary,
  importTaskId,
  INBOX_PUSH_CATEGORY,
  invalidFieldKeys,
  isValidFieldValue,
  mapFieldsByName,
  mapImportPriority,
  matchesFieldFilter,
  matchPersonByName,
  nextRunWindow,
  parseChecklistCell,
  parseCsv,
  parseFieldInput,
  parseImportDate,
  pauseReasonFor,
  planProjectFromTemplate,
  planRuleActions,
  readCsvRows,
  readImportFile,
  ruleEventsOf,
  ruleCauseStatusName,
  ruleExamples,
  ruleWriteStamp,
  ruleReferences,
  ruleSentence,
  RULE_LIMITS,
  setColumnTarget,
  setFieldDefOptions,
  setRuleEnabled,
  stripRulePeople,
  toCsv,
  triggerMatches,
  unguardCell,
  validateFieldName,
  validateFieldOptions,
  validateImportPayload,
  validateRule,
  writeOriginOf,
  type Column,
  type FieldDef,
  type ImportChoices,
  type RuleDoc,
  type RuleProjectContext,
} from '../src';

const NOW = 1;
const columns: Column[] = [
  { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
  { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
  { id: 'review', name: 'Review', category: 'in_progress', order: 'a2' },
  { id: 'done', name: 'Done', category: 'done', order: 'a3' },
];
const fieldDefs: Record<string, FieldDef<number>> = {
  cost: { name: 'Cost', type: 'number', options: [], order: 'a0', createdAt: 1, deletedAt: null },
  room: {
    name: 'Room',
    type: 'select',
    options: [
      { id: 'k', name: 'Kitchen' },
      { id: 'h', name: 'Hall' },
    ],
    order: 'a1',
    createdAt: 1,
    deletedAt: null,
  },
  paid: { name: 'Paid', type: 'yesno', options: [], order: 'a2', createdAt: 1, deletedAt: null },
  note: { name: 'Ref', type: 'text', options: [], order: 'a3', createdAt: 1, deletedAt: null },
  gone: { name: 'Old', type: 'date', options: [], order: 'a4', createdAt: 1, deletedAt: 2 },
};
const project: RuleProjectContext = {
  columns,
  tags: { t1: { name: 'Bug' }, t2: { name: 'Home' } },
  fieldDefs,
  memberIds: ['owner', 'amit', 'neha'],
};

describe('custom fields', () => {
  it('validates names: required, length, reserved, duplicates (ignoring case and accents)', () => {
    expect(validateFieldName('', fieldDefs)).toBe('required');
    expect(validateFieldName('x'.repeat(25), fieldDefs)).toBe('too_long');
    expect(validateFieldName('due date', fieldDefs)).toBe('reserved');
    expect(validateFieldName('COST', fieldDefs)).toBe('duplicate');
    expect(validateFieldName('Cost', fieldDefs, 'cost')).toBeNull();
    expect(validateFieldName('Old', fieldDefs)).toBeNull(); // deleted names are free
  });

  it('validates options', () => {
    expect(validateFieldOptions([])).toBe('required');
    expect(validateFieldOptions([{ id: 'a', name: ' ' }])).toBe('empty_option');
    expect(
      validateFieldOptions([
        { id: 'a', name: 'Hall' },
        { id: 'b', name: 'hall' },
      ]),
    ).toBe('duplicate');
    expect(
      validateFieldOptions(Array.from({ length: 21 }, (_, i) => ({ id: `o${i}`, name: `O${i}` }))),
    ).toBe('too_many');
  });

  it('adds at the end, refuses an 11th live field, deletes softly', () => {
    const patch = addFieldDef(
      { fieldDefs },
      { fieldId: 'size', name: 'Size', type: 'text' },
      'owner',
      NOW,
    );
    const def = patch['fieldDefs.size'] as FieldDef<number>;
    expect(def.order > 'a3').toBe(true);
    expect(def.deletedAt).toBeNull();
    const ten = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `f${i}`,
        { name: `F${i}`, type: 'text', options: [], order: `a${i}`, createdAt: 1, deletedAt: null },
      ]),
    ) as Record<string, FieldDef<number>>;
    expect(() =>
      addFieldDef({ fieldDefs: ten }, { fieldId: 'x', name: 'X', type: 'text' }, 'o', NOW),
    ).toThrow(ContractError);
    expect(deleteFieldDef({ fieldDefs }, 'cost', 'owner', NOW)['fieldDefs.cost.deletedAt']).toBe(
      NOW,
    );
    expect(() =>
      setFieldDefOptions({ fieldDefs }, 'cost', [{ id: 'a', name: 'A' }], 'o', NOW),
    ).toThrow();
  });

  it('checks and parses values by type', () => {
    expect(isValidFieldValue(fieldDefs.cost!, 1250.5)).toBe(true);
    expect(isValidFieldValue(fieldDefs.cost!, 1234567890123456)).toBe(false);
    expect(isValidFieldValue(fieldDefs.room!, 'k')).toBe(true);
    expect(isValidFieldValue(fieldDefs.room!, 'x')).toBe(false);
    expect(isValidFieldValue(fieldDefs.paid!, true)).toBe(true);
    expect(isValidFieldValue(fieldDefs.note!, 'a\nb')).toBe(false);
    expect(parseFieldInput(fieldDefs.cost!, '1,250.123456')).toEqual({ value: 1250.1235 });
    expect(parseFieldInput(fieldDefs.cost!, 'abc')).toEqual({ error: 'number' });
    expect(parseFieldInput(fieldDefs.note!, '  ')).toEqual({ value: null });
    expect(fieldValueLabel(fieldDefs.room!, 'h')).toBe('Hall');
    expect(fieldValueLabel(fieldDefs.paid!, undefined)).toBe('No');
    expect(
      invalidFieldKeys(fieldDefs, { cost: 'x', gone: '2026-01-01', room: 'k', nope: 1 }).sort(),
    ).toEqual(['cost', 'gone', 'nope']);
  });

  it('maps values across projects by name and type (E68)', () => {
    const to: Record<string, FieldDef<number>> = {
      c2: { name: 'cost', type: 'number', options: [], order: 'a0', createdAt: 1, deletedAt: null },
      r2: {
        name: 'ROOM',
        type: 'select',
        options: [{ id: 'kk', name: 'kitchen' }],
        order: 'a1',
        createdAt: 1,
        deletedAt: null,
      },
      p2: { name: 'Paid', type: 'text', options: [], order: 'a2', createdAt: 1, deletedAt: null },
    };
    const r = mapFieldsByName({ cost: 5, room: 'k', paid: true }, fieldDefs, to);
    expect(r.fields).toEqual({ c2: 5, r2: 'kk' });
    expect(r.droppedFieldNames).toEqual(['Paid']);
    expect(mapFieldsByName({ room: 'h' }, fieldDefs, to).droppedFieldNames).toEqual(['Room']);
  });

  it('filters by field (E69)', () => {
    const today = { todayKey: '2026-12-05', weekEndKey: '2026-12-07' };
    expect(
      matchesFieldFilter(
        { fields: { room: 'k' } },
        fieldDefs,
        'room',
        { kind: 'options', optionIds: ['k'] },
        today,
      ),
    ).toBe(true);
    expect(
      matchesFieldFilter(
        { fields: {} },
        fieldDefs,
        'room',
        { kind: 'options', optionIds: ['k'], empty: true },
        today,
      ),
    ).toBe(true);
    expect(
      matchesFieldFilter(
        { kind: 'mirror' },
        fieldDefs,
        'room',
        { kind: 'options', optionIds: ['k'] },
        today,
      ),
    ).toBe(false);
    expect(
      matchesFieldFilter({}, fieldDefs, 'deleted-field', { kind: 'presence', has: true }, today),
    ).toBe(true);
    expect(
      matchesFieldFilter(
        { fields: { paid: true } },
        fieldDefs,
        'paid',
        { kind: 'yesno', value: true },
        today,
      ),
    ).toBe(true);
  });
});

const baseRule = (over: Partial<RuleDoc> = {}): RuleDoc => ({
  name: 'R',
  enabled: true,
  order: 'a0',
  trigger: { type: 'moved_to', columnId: 'review' },
  conditions: [],
  actions: [{ kind: 'assign', value: 'amit' }],
  state: 'active',
  pausedReason: null,
  createdAt: 1,
  updatedAt: 1,
  lastModifiedBy: 'owner',
  ...over,
});

describe('automation rules', () => {
  it('validates shapes and references', () => {
    expect(validateRule(baseRule(), project)).toEqual([]);
    expect(validateRule(baseRule({ actions: [] }), project)[0]?.code).toBe('no_actions');
    expect(
      validateRule(baseRule({ actions: [{ kind: 'move', value: 'review' }] }), project)[0]?.code,
    ).toBe('same_status');
    expect(
      validateRule(baseRule({ actions: [{ kind: 'assign', value: 'stranger' }] }), project)[0]
        ?.code,
    ).toBe('choose_person');
    expect(
      validateRule(
        baseRule({
          actions: [
            { kind: 'priority', value: 'high' },
            { kind: 'priority', value: 'low' },
          ],
        }),
        project,
      )[0]?.code,
    ).toBe('changes_twice');
    // Archive only after completion-type Whens (decisions-log M4 validation 2).
    expect(validateRule(baseRule({ actions: [{ kind: 'archive' }] }), project)[0]?.code).toBe(
      'archive_not_allowed',
    );
    expect(
      validateRule(
        baseRule({ trigger: { type: 'completed' }, actions: [{ kind: 'archive' }] }),
        project,
      ),
    ).toEqual([]);
    expect(
      validateRule(
        baseRule({
          trigger: { type: 'moved_to', columnId: 'done' },
          actions: [{ kind: 'archive' }],
        }),
        project,
      ),
    ).toEqual([]);
    expect(
      validateRule(
        baseRule({ conditions: [{ kind: 'field', fieldId: 'cost', op: 'gt', value: 'x' }] }),
        project,
      )[0]?.code,
    ).toBe('enter_number');
    expect(
      validateRule(
        baseRule({ actions: [{ kind: 'field', fieldId: 'gone', value: '2026-01-01' }] }),
        project,
      )[0]?.code,
    ).toBe('choose_value');
  });

  it('cuts a long default rule name at a whole word with an ellipsis, within 40', () => {
    expect(defaultRuleName('When all subtasks are done, move the task to Done.')).toBe(
      'When all subtasks are done, move the…',
    );
    expect(defaultRuleName('  When a task is created, pin it.  ')).toBe(
      'When a task is created, pin it.',
    );
    // Exactly 40 stays whole; a word ending at 39 is kept whole.
    expect(defaultRuleName('a'.repeat(40))).toBe('a'.repeat(40));
    expect(defaultRuleName(`${'a'.repeat(39)} more`)).toBe(`${'a'.repeat(39)}…`);
    // No space in the second half: cut at 39, still 40 with the ellipsis.
    expect(defaultRuleName('x'.repeat(60))).toBe(`${'x'.repeat(39)}…`);
    // Never half an emoji.
    const emoji = defaultRuleName(`${'y'.repeat(38)}😀😀😀`);
    expect(emoji).toBe(`${'y'.repeat(38)}…`);
    for (const s of ['When all subtasks are done, move the task to Done.', 'x'.repeat(60)])
      expect(defaultRuleName(s).length).toBeLessThanOrEqual(40);
  });

  it('builds a rule with the sentence as the default name', () => {
    const names = {
      status: (id: string) => columns.find((c) => c.id === id)?.name ?? null,
      tag: (id: string) => project.tags[id]?.name ?? null,
      person: (id: string) => ({ amit: 'Amit' })[id] ?? null,
      field: (id: string) => fieldDefs[id] ?? null,
    };
    const input = {
      trigger: { type: 'moved_to' as const, columnId: 'review' },
      conditions: [{ kind: 'priority' as const, value: ['high', 'urgent'] }],
      actions: [
        { kind: 'assign' as const, value: 'amit' },
        { kind: 'due' as const, value: { mode: 'in_days', days: 2 } },
      ],
    };
    const sentence = ruleSentence(input, names);
    expect(sentence).toBe(
      'When a task moves to Review, if priority is High or Urgent, assign Amit and set the due date to in 2 days.',
    );
    const doc = buildRule({ ...input, order: 'a0', sentence }, project, 'owner', NOW);
    expect(doc.name).toBe('When a task moves to Review, if…');
    expect(doc.state).toBe('active');
    expect(() =>
      buildRule({ ...input, actions: [], order: 'a0', sentence }, project, 'owner', NOW),
    ).toThrow();
  });

  it('knows who made a write (only people start rules)', () => {
    expect(writeOriginOf(null, { title: 'x' })).toBe('person');
    expect(writeOriginOf(null, { origin: 'import' })).toBe('import');
    expect(writeOriginOf(null, { origin: 'template' })).toBe('template');
    expect(writeOriginOf(null, { serverOrigin: 'recurrence' })).toBe('recurrence');
    expect(writeOriginOf(null, { movedFrom: { projectId: 'p' } })).toBe('move');
    expect(writeOriginOf({ kind: 'mirror' }, { kind: 'mirror' })).toBe('mirror');
    const stamp = { kind: 'rule', id: 'run1' };
    expect(writeOriginOf({ serverWrite: null }, { serverWrite: stamp })).toBe('rule');
    // A later person write keeps the old stamp: it is the person's.
    expect(writeOriginOf({ serverWrite: stamp }, { serverWrite: stamp })).toBe('person');
    expect(writeOriginOf({}, { serverWrite: { kind: 'bulk', id: 'b1' } })).toBe('bulk');
    expect(writeOriginOf({}, { serverNote: { code: 'member_removed', at: 5 } })).toBe('bulk');
    expect(writeOriginOf(null, null)).toBe('system');
  });

  it('detects events from status types, not from a statusCategory correction', () => {
    const e = ruleEventsOf(
      {
        columnId: 'doing',
        statusCategory: 'in_progress',
        priority: null,
        tagIds: [],
        fields: { cost: 1 },
      },
      {
        columnId: 'done',
        statusCategory: 'done',
        priority: 'high',
        tagIds: ['t1'],
        fields: { cost: 2 },
      },
      columns,
    );
    expect(e).toEqual({
      created: false,
      movedTo: 'done',
      completed: true,
      changed: ['priority', 'tagIds', 'custom:cost'],
    });
    expect(triggerMatches({ type: 'completed' }, e)).toBe(true);
    expect(triggerMatches({ type: 'moved_to', columnId: 'done' }, e)).toBe(true);
    expect(triggerMatches({ type: 'field_changed', field: 'custom:cost' }, e)).toBe(true);
    const fix = ruleEventsOf(
      { columnId: 'done', statusCategory: 'open' },
      { columnId: 'done', statusCategory: 'done' },
      columns,
    );
    expect(fix.completed).toBe(false);
    expect(ruleEventsOf(null, { columnId: 'todo' }, columns).created).toBe(true);
  });

  it('matches conditions on the task as it is', () => {
    const task = {
      priority: 'high',
      columnId: 'review',
      tagIds: ['t1'],
      assigneeIds: ['amit'],
      parentId: 'p',
      fields: { cost: 10, room: 'k' },
    };
    const ctx = { causeActorId: 'amit', fieldDefs };
    expect(
      conditionsMatch(
        [
          { kind: 'priority', value: ['high'] },
          { kind: 'assignee', value: 'actor' },
        ],
        task,
        ctx,
      ),
    ).toBe(true);
    expect(
      conditionsMatch([{ kind: 'field', fieldId: 'cost', op: 'gt', value: 5 }], task, ctx),
    ).toBe(true);
    expect(
      conditionsMatch([{ kind: 'field', fieldId: 'room', op: 'is_any', value: [null] }], task, ctx),
    ).toBe(false);
    expect(conditionsMatch([{ kind: 'not_subtask' }], task, ctx)).toBe(false);
    expect(
      conditionsMatch([{ kind: 'no_tag', value: 't2' }, { kind: 'unassigned' }], task, ctx),
    ).toBe(false);
  });

  it('plans actions, skipping no-ops, blocked completion and full assignees', () => {
    const ctx = {
      ...project,
      causeActorId: 'neha',
      todayKey: '2026-12-05',
      timeZone: 'Asia/Kolkata',
    };
    const task = {
      columnId: 'review',
      statusCategory: 'in_progress',
      priority: 'high',
      tagIds: [],
      assigneeIds: ['amit'],
      creatorId: 'owner',
      openBlockerCount: 1,
      fields: {},
    };
    const plan = planRuleActions(
      [
        { kind: 'move', value: 'done' },
        { kind: 'priority', value: 'high' },
        { kind: 'assign', value: 'actor' },
        { kind: 'due', value: { mode: 'tomorrow' } },
        { kind: 'field', fieldId: 'room', value: 'h' },
      ],
      task,
      ctx,
    );
    expect(plan.skipped).toEqual([
      { kind: 'move', reason: 'blocked' },
      { kind: 'priority', reason: 'no_change' },
    ]);
    expect(plan.change.assigneeIds).toEqual(['amit', 'neha']);
    expect(plan.change.dueDate).toBe('2026-12-06');
    expect(plan.change.dueHasTime).toBe(false);
    expect(plan.change.setFields).toEqual({ room: 'h' });
    const full = planRuleActions(
      [{ kind: 'assign', value: 'creator' }],
      { ...task, assigneeIds: Array.from({ length: 10 }, (_, i) => `p${i}`) },
      ctx,
    );
    expect(full.skipped[0]?.reason).toBe('assignees_full');
    // Leaving Done clears completion; a timed due keeps its time of day (A90).
    const timed = planRuleActions(
      [
        { kind: 'move', value: 'todo' },
        { kind: 'due', value: { mode: 'today' } },
      ],
      {
        ...task,
        columnId: 'done',
        statusCategory: 'done',
        dueAt: Date.UTC(2026, 0, 1, 4, 30),
        dueHasTime: true,
      },
      ctx,
    );
    expect(timed.change.clearCompletion).toBe(true);
    expect(timed.change.dueAtMs).toBe(Date.UTC(2026, 11, 5, 4, 30)); // 10:00 IST kept
  });

  it('pauses on removed references and strips people for templates', () => {
    const rule = baseRule({
      conditions: [
        { kind: 'has_tag', value: 't1' },
        { kind: 'field', fieldId: 'room', op: 'is_any', value: ['k'] },
      ],
    });
    expect(ruleReferences(rule)).toMatchObject({
      columnIds: ['review'],
      tagIds: ['t1'],
      personIds: ['amit'],
      optionIds: { room: ['k'] },
    });
    expect(pauseReasonFor(rule, { columns: [{ id: 'review', name: 'Review' }] })).toEqual({
      code: 'status_deleted',
      label: 'Review',
    });
    expect(
      pauseReasonFor(rule, { options: [{ fieldId: 'room', id: 'k', name: 'Kitchen' }] })?.code,
    ).toBe('option_deleted');
    expect(pauseReasonFor(rule, { people: [{ id: 'amit', name: 'Amit' }] })?.code).toBe(
      'person_left',
    );
    expect(pauseReasonFor(rule, { tags: [{ id: 't2', name: 'Home' }] })).toBeNull();
    const s = stripRulePeople(rule);
    expect(s.strippedPerson).toBe(true);
    expect(s.rule.actions[0]?.value).toBeNull();
    expect(
      stripRulePeople(baseRule({ actions: [{ kind: 'assign', value: 'actor' }] })).strippedPerson,
    ).toBe(false);
  });

  it('switch: paused rules turn on directly only after "ran too often"', () => {
    expect(
      setRuleEnabled(
        { state: 'paused', pausedReason: { code: 'tag_deleted', label: 'x' } },
        true,
        'o',
        NOW,
      ),
    ).toBeNull();
    expect(
      setRuleEnabled(
        { state: 'paused', pausedReason: { code: 'too_often', label: null } },
        true,
        'o',
        NOW,
      ),
    ).toMatchObject({
      enabled: true,
      state: 'active',
    });
  });

  it('runaway guard pauses at 100 runs in an hour', () => {
    let w = nextRunWindow(null, 0);
    for (let i = 2; i < RULE_LIMITS.runawayRuns; i++) w = nextRunWindow(w.window, i);
    expect(w.pause).toBe(false);
    expect(nextRunWindow(w.window, 1000).pause).toBe(true);
    expect(nextRunWindow(w.window, 3_600_001).window.count).toBe(1);
  });

  it('stamps the status name of a "moves to a status" cause (16.3)', () => {
    expect(ruleCauseStatusName({ type: 'moved_to', columnId: columns[1]!.id }, columns)).toBe(
      columns[1]!.name,
    );
    expect(ruleCauseStatusName({ type: 'moved_to', columnId: 'gone' }, columns)).toBeNull();
    expect(ruleCauseStatusName({ type: 'created' }, columns)).toBeNull();
    const base = {
      ruleId: 'r',
      runId: 'x',
      ruleName: 'R',
      causeActorId: 'a',
      causeEventId: 'e',
      causeType: 'moved_to',
    };
    expect(ruleWriteStamp({ ...base, causeStatusName: 'Review' }).causeStatusName).toBe('Review');
    expect(ruleWriteStamp(base).causeStatusName).toBeNull();
  });

  it('offers examples', () => {
    expect(ruleExamples(columns).map((e) => e.key)).toEqual([
      'subtasks-done',
      'assign-mover',
      'urgent-due',
    ]);
  });
});

describe('templates', () => {
  it('has the four built-ins with valid statuses', () => {
    expect(BUILT_IN_TEMPLATES.map((t) => t.key)).toEqual(['home', 'trip', 'event', 'software']);
    expect(BUILT_IN_TEMPLATES.every((t) => t.rules.length === 0)).toBe(true);
  });

  it('makes a project with starter tasks (template origin, no people or dates)', () => {
    let n = 0;
    const trip = BUILT_IN_TEMPLATES[1]!;
    const docs = planProjectFromTemplate(
      {
        template: trip,
        projectId: 'p1',
        name: 'Goa',
        key: 'GOA',
        ownerId: 'me',
        includeStarterTasks: true,
        newId: () => `id${++n}`,
      },
      NOW,
    );
    expect(docs.project.columns.map((c) => c.name)).toEqual(['Ideas', 'Planning', 'Booked']);
    expect(Object.keys(docs.project.fieldDefs ?? {})).toEqual(['cost', 'booking_ref']);
    expect(docs.tasks).toHaveLength(5);
    const packing = docs.tasks.find((t) => t.doc.title === 'Make a packing list')!;
    expect(packing.doc.checklist?.map((c) => c.done)).toEqual([false, false, false]);
    expect(packing.doc.origin).toBe('template');
    expect(packing.doc.templateName).toBe('Trip');
    expect(packing.doc.assigneeIds).toEqual([]);
    expect(packing.doc.dueAt).toBeNull();
    expect(docs.tasks.every((t) => t.doc.columnId === 'ideas')).toBe(true);
  });

  it('saves a project as a template: people stripped, rules start paused when they named a person', () => {
    const tpl = buildTemplateFromProject(
      {
        name: 'Reno',
        project: {
          columns,
          tags: { t1: { name: 'Bug', color: 'red' } },
          defaultCompletionMode: 'all',
          color: 'blue',
          avatar: null,
          fieldDefs,
        },
        rules: [
          baseRule({ name: 'Hand off' }),
          baseRule({ name: 'Mine', order: 'a1', actions: [{ kind: 'assign', value: 'actor' }] }),
        ],
        tasks: [
          {
            id: 'a',
            title: 'Top',
            statusCategory: 'open',
            order: 'a0',
            fields: { room: 'k', gone: 'x' },
            checklist: [{ text: 'c1' }],
          },
          { id: 'b', title: 'Sub', parentId: 'a', statusCategory: 'open', order: 'a0' },
          { id: 'c', title: 'Done one', statusCategory: 'done', order: 'a1' },
        ],
        includeOpenTasks: true,
      },
      NOW,
    );
    expect(tpl.rules.map((r) => r.needsPerson)).toEqual([true, false]);
    expect(tpl.starterTasks).toHaveLength(1);
    expect(tpl.starterTasks[0]?.subtasks[0]?.title).toBe('Sub');
    expect(tpl.starterTasks[0]?.fields).toEqual({ room: 'k' });
    expect(tpl.fieldDefs.map((f) => f.id)).toEqual(['cost', 'room', 'paid', 'note']);
    let n = 0;
    const docs = planProjectFromTemplate(
      {
        template: tpl,
        projectId: 'p2',
        name: 'Reno 2',
        key: 'REN',
        ownerId: 'me',
        includeStarterTasks: false,
        newId: () => `r${++n}`,
      },
      NOW,
    );
    expect(docs.rules.map((r) => [r.doc.state, r.doc.pausedReason?.code ?? null])).toEqual([
      ['paused', 'needs_person'],
      ['active', null],
    ]);
    expect(docs.tasks).toHaveLength(0);
  });
});

describe('CSV', () => {
  it('parses quotes, doubled quotes, line breaks and semicolons', () => {
    const r = parseCsv('a;b;c\r\n"x;1";"say ""hi""";"line\nbreak"\r\n\r\n1;2;3');
    expect(r.delimiter).toBe(';');
    expect(r.rows).toEqual([
      ['a', 'b', 'c'],
      ['x;1', 'say "hi"', 'line\nbreak'],
      ['1', '2', '3'],
    ]);
    expect(r.badRows).toEqual([]);
    expect(parseCsv('a,b\n"open,1').badRows).toEqual([1]);
  });

  it('decodes UTF-8 with and without BOM, UTF-16, and refuses other encodings', () => {
    const text = 'Title\nचाय बनाओ';
    const utf8 = encodeUtf8(text);
    expect(decodeImportBytes(utf8)).toEqual({ text, encoding: 'utf-8' });
    expect(decodeImportBytes(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]))).toEqual({
      text,
      encoding: 'utf-8-bom',
    });
    const le = [0xff, 0xfe];
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      le.push(c & 0xff, c >> 8);
    }
    expect(decodeImportBytes(Uint8Array.from(le))).toEqual({ text, encoding: 'utf-16le' });
    const noBom = le.slice(2);
    expect(decodeImportBytes(Uint8Array.from(noBom))).toMatchObject({ text, encoding: 'utf-16le' });
    // "café" in Windows-1252.
    expect(decodeImportBytes(Uint8Array.from([0x63, 0x61, 0x66, 0xe9]))).toEqual({
      error: 'encoding',
    });
    expect(decodeImportBytes(new Uint8Array())).toEqual({ error: 'empty' });
  });

  it('guards formulas on export and removes the guard on import', () => {
    expect(guardCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(guardCell('-5 apples')).toBe("'-5 apples");
    expect(guardCell('plain')).toBe('plain');
    expect(unguardCell("'@here")).toBe('@here');
    expect(unguardCell("'quoted")).toBe("'quoted");
    const csv = toCsv([
      ['ID', 'Title'],
      ['A-1', '=1+1'],
      ['A-2', { value: '-3', guard: false }],
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain("A-1,'=1+1\r\n");
    expect(csv).toContain('A-2,-3\r\n');
  });
});

describe('import parsing', () => {
  it('reads Jira dates and other formats', () => {
    expect(parseImportDate('05/Dec/26 3:15 PM', true)).toEqual({
      date: '2026-12-05',
      time: '15:15',
    });
    expect(parseImportDate('12/Dec/26 12:00 AM', true)).toEqual({
      date: '2026-12-12',
      time: '00:00',
    });
    expect(parseImportDate('2026-12-05T09:30:00Z', true)).toEqual({
      date: '2026-12-05',
      time: '09:30',
    });
    expect(parseImportDate('5 Dec 2026', true)).toEqual({ date: '2026-12-05', time: null });
    expect(parseImportDate('Dec 5, 2026', true)).toEqual({ date: '2026-12-05', time: null });
    expect(parseImportDate('03/04/2026', true)?.date).toBe('2026-04-03');
    expect(parseImportDate('03/04/2026', false)?.date).toBe('2026-03-04');
    expect(parseImportDate('25/04/2026', false)?.date).toBe('2026-04-25');
    expect(parseImportDate('31/Feb/26 12:00 AM', true)).toBeNull();
    expect(datesAmbiguous(['03/04/2026'])).toBe(true);
    expect(datesAmbiguous(['25/04/2026', '2026-01-01'])).toBe(false);
  });

  it('maps priorities, status types, checklists and names', () => {
    expect(mapImportPriority('Blocker')).toBe('urgent');
    expect(mapImportPriority('Major')).toBe('high');
    expect(mapImportPriority('P2')).toBe('unknown');
    expect(guessStatusCategory('In Review', 'In Progress')).toBe('in_progress');
    expect(guessStatusCategory('Closed')).toBe('done');
    expect(guessStatusCategory('Backlog')).toBe('open');
    expect(parseChecklistCell('[x] Chargers; [ ] Medicines')).toEqual([
      { text: 'Chargers', done: true },
      { text: 'Medicines', done: false },
    ]);
    expect(parseChecklistCell('just text')).toBeNull();
    const people = [
      { personId: 'a', names: ['Amit Shah'] },
      { personId: 'b', names: ['Amit'] },
      { personId: 'c', names: ['Amit', 'Amit K'] },
      { personId: 'd', names: ['Zoë'] },
    ];
    expect(matchPersonByName('amit shah', people)).toEqual({ personId: 'a' });
    expect(matchPersonByName('Amit', people)).toEqual({ ambiguous: 2 });
    expect(matchPersonByName('zoe', people)).toEqual({ personId: 'd' });
    expect(
      matchPersonByName('amit@example.com', [{ personId: 'e', names: ['amit@example.com'] }]),
    ).toBeNull();
  });

  it('reads a Jira "CSV (all fields)" export end to end', () => {
    const file = readImportFile(encodeUtf8(JIRA_ALL_FIELDS_CSV), 'jira.csv');
    if ('error' in file || file.kind === 'karyavali_json') throw new Error('not read');
    expect(file.kind).toBe('jira_csv');
    const mappings = autoMapColumns(file.headers, [{ id: 'room', name: 'Room' }], 'jira_csv');
    const target = (h: string) => mappings.filter((m) => m.header === h).map((m) => m.target);
    expect(target('Summary')).toEqual(['title']);
    expect(target('Issue key')).toEqual(['id']);
    expect(target('Labels')).toEqual(['tags', 'tags']);
    expect(target('Custom field (Start date)')).toEqual(['start']);
    expect(target('Custom field (Room)')).toEqual(['field']);
    expect(target('Status Category')).toEqual(['status_type']);
    expect(target('Parent id')).toEqual(['parent']);
    expect(target('Sprint')).toEqual(['skip']);
    const { rows, problems, skipped } = readCsvRows(file, mappings, { dayFirst: true });
    expect(skipped).toBe(1);
    expect(problems).toContainEqual({ code: 'no_title', row: 4 });
    expect(problems).toContainEqual({
      code: 'bad_date',
      row: 3,
      value: '31/Feb/26 12:00 AM',
      target: 'Due date',
    });
    const first = rows[0]!;
    expect(first).toMatchObject({
      title: 'Fix login button',
      ref: 'ABC-1',
      status: 'In Review',
      statusType: 'In Progress',
      priority: 'Highest',
      tags: ['web', 'urgent'],
      assignees: ['Amit Shah'],
      due: { date: '2026-12-12', time: '00:00' },
      start: { date: '2026-12-01', time: '09:00' },
      blockedBy: ['ABC-3'],
      relatesTo: ['ABC-2'],
    });
    expect(first.notes).toBe('Steps:\n1. Open the app\n2. Tap "Log in"');
    expect(rows[1]?.parentRef).toBe('10001');
    expect(distinctValues(rows, (r) => r.status)).toEqual([
      { value: 'In Review', count: 1 },
      { value: 'To Do', count: 1 },
      { value: 'Done', count: 1 },
    ]);

    const choices: ImportChoices = {
      fileName: 'jira.csv',
      sourceKind: 'jira_csv',
      timeZone: 'Asia/Kolkata',
      target: { kind: 'new', projectId: 'np1', name: 'ABC', key: 'ABC' },
      addPeopleAsMembers: false,
      statuses: {
        'in review': { name: 'In Review', category: 'in_progress' },
        'to do': { name: 'To Do', category: 'open' },
        done: { name: 'Done', category: 'done' },
      },
      defaultStatus: { name: 'To Do', category: 'open' },
      priorities: {},
      existingTags: {},
      fields: { 'field:room': { name: 'Room', type: 'select' } },
      people: { 'amit shah': 'pid-amit' },
    };
    const payload = buildImportPayload(rows, choices, problems, skipped);
    expect(validateImportPayload(payload)).toBeNull();
    expect(payload.statuses.map((s) => s.name)).toEqual(['In Review', 'To Do', 'Done']);
    expect(payload.tasks[1]?.parentRow).toBe(1);
    expect(payload.tasks[0]?.priority).toBe('urgent');
    expect(payload.tasks[0]?.assigneeRefs).toEqual(['p1']);
    expect(payload.people).toEqual([{ ref: 'p1', personId: 'pid-amit' }]);
    expect(payload.fields[0]?.options).toEqual(['Kitchen', 'Hall']);
    expect(payload.relations).toEqual([
      { fromRow: 1, toRow: 3, type: 'blocked_by' },
      { fromRow: 1, toRow: 2, type: 'relates_to' },
    ]);
    expect(payload.tasks[2]?.notes).toBe('=SUM(A1:A2)'); // Jira file: no guard to strip
    expect(importSummary(payload)).toMatchObject({
      tasks: 2,
      subtasks: 1,
      newStatuses: 3,
      newTags: 3,
      relations: 2,
    });
    const job = buildImportJob(payload, 'ABC', NOW);
    expect(job).toMatchObject({ state: 'queued', total: 3, skipped: 1, projectId: 'np1' });
    expect(importTaskId('job1', 3)).toBe('imp_job1_3');
  });

  it('reads Date field values in the step 3 date order', () => {
    const row = {
      row: 1,
      title: 'Pay rent',
      notes: '',
      status: null,
      statusType: null,
      priority: null,
      tags: [],
      assignees: [],
      due: null,
      start: null,
      ref: null,
      issueId: null,
      parentRef: null,
      checklist: [],
      fields: { 'new:5': '03/04/2026' },
      blockedBy: [],
      relatesTo: [],
      archived: false,
    };
    const choices: ImportChoices = {
      fileName: 'a.csv',
      sourceKind: 'csv',
      timeZone: 'Asia/Kolkata',
      target: { kind: 'new', projectId: 'np1', name: 'A', key: 'A' },
      addPeopleAsMembers: false,
      statuses: {},
      defaultStatus: { name: 'To Do', category: 'open' },
      priorities: {},
      existingTags: {},
      fields: { 'new:5': { name: 'Paid on', type: 'date' } },
      people: {},
    };
    const value = (c: ImportChoices) => {
      const p = buildImportPayload([row], c);
      return p.tasks[0]?.fields[p.fields[0]!.ref];
    };
    expect(value(choices)).toBe('2026-04-03'); // day first by default
    expect(value({ ...choices, dayFirst: true })).toBe('2026-04-03');
    expect(value({ ...choices, dayFirst: false })).toBe('2026-03-04');
  });

  it('reads a Karyavali CSV back (guard removed, Archived=Yes kept) and caps depth', () => {
    const csv = toCsv([
      ['ID', 'Title', 'Status', 'Status type', 'Parent ID', 'Checklist', 'Archived', 'Notes'],
      ['H-1', '=top', 'Doing', 'In progress', '', '[x] a; [ ] b', 'Yes', '@note'],
      ['H-2', 'L2', 'Doing', 'In progress', 'H-1', '', 'No', ''],
      ['H-3', 'L3', 'Doing', 'In progress', 'H-2', '', 'No', ''],
      ['H-4', 'L4', 'Doing', 'In progress', 'H-3', '', 'No', ''],
    ]);
    const file = readImportFile(encodeUtf8(csv), 'h.csv');
    if ('error' in file || file.kind === 'karyavali_json') throw new Error('not read');
    expect(file.kind).toBe('karyavali_csv');
    expect(detectCsvKind(file.headers)).toBe('karyavali_csv');
    const mappings = autoMapColumns(file.headers, [], 'karyavali_csv');
    const { rows } = readCsvRows(file, mappings, { dayFirst: true });
    expect(rows[0]).toMatchObject({
      title: '=top',
      notes: '@note',
      archived: true,
      checklist: [
        { text: 'a', done: true },
        { text: 'b', done: false },
      ],
    });
    const payload = buildImportPayload(rows, {
      fileName: 'h.csv',
      sourceKind: 'karyavali_csv',
      timeZone: 'UTC',
      target: { kind: 'existing', projectId: 'p' },
      addPeopleAsMembers: false,
      statuses: { doing: { columnId: 'doing' } },
      defaultStatus: { columnId: 'todo' },
      priorities: {},
      existingTags: {},
      fields: {},
      people: {},
    });
    expect(payload.tasks.map((t) => t.parentRow)).toEqual([null, 1, 2, 2]);
    expect(payload.problems).toContainEqual({ code: 'too_deep', row: 4, ref: 'H-2' });
    expect(payload.tasks[0]?.archived).toBe(true);
  });

  it('moves a taken single target and refuses bad files', () => {
    const m = autoMapColumns(['Summary', 'Name']);
    expect(m.map((x) => x.target)).toEqual(['title', 'skip']);
    const r = setColumnTarget(m, 1, 'title');
    expect(r.movedFrom).toBe('Summary');
    expect(r.mappings.map((x) => x.target)).toEqual(['skip', 'title']);
    expect(readImportFile(new Uint8Array(), 'x.csv')).toEqual({ error: 'empty' });
    expect(
      readImportFile(encodeUtf8('{"format":"karyavali","version":2,"projects":[]}'), 'x.json'),
    ).toEqual({
      error: 'newer_version',
    });
    expect(readImportFile(encodeUtf8('{"hello":1}'), 'x.json')).toEqual({ error: 'not_supported' });
    expect(validateImportPayload({ format: 'nope' })).toBe('format');
  });
});

describe('export and inbox', () => {
  it('names files and keeps new Inbox types Inbox-only', () => {
    expect(exportFileName('project', 'csv', '2026-12-05', 'HOME')).toBe('HOME-2026-12-05.csv');
    expect(exportFileName('all', 'csv', '2026-12-05')).toBe('karyavali-2026-12-05.zip');
    expect(exportFileName('all', 'json', '2026-12-05')).toBe('karyavali-2026-12-05.json');
    for (const t of ['rule_paused', 'import_assigned', 'import_done', 'import_stopped'] as const)
      expect(INBOX_PUSH_CATEGORY[t]).toBeNull();
  });

  it('default columns stay valid for templates', () => {
    expect(defaultColumns()).toHaveLength(3);
  });
});
