import type { Column, FieldDef, RuleProjectContext } from '@karyavali/shared';

import {
  actionChoices,
  canSaveDraft,
  conditionChoices,
  draftChanged,
  draftErrorList,
  draftFrom,
  editDraft,
  EMPTY_DRAFT,
  errorText,
  needsValue,
  partLabel,
  pausedText,
  rowError,
  ruleNames,
  toggleValue,
  watchedFieldChoices,
  whenLabel,
  type RuleDraft,
} from './rule-draft';
import { runLine, skipText } from './run-line';

const columns: Column[] = [
  { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
  { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
  { id: 'done', name: 'Done', category: 'done', order: 'a2' },
];
const fieldDefs: Record<string, FieldDef<unknown>> = {
  cost: {
    name: 'Cost',
    type: 'number',
    options: [],
    order: 'a0',
    createdAt: null,
    deletedAt: null,
  },
  room: {
    name: 'Room',
    type: 'select',
    options: [{ id: 'k', name: 'Kitchen' }],
    order: 'a1',
    createdAt: null,
    deletedAt: null,
  },
};
const ctx: RuleProjectContext = {
  columns,
  tags: { t1: { name: 'Bills' } },
  fieldDefs,
  memberIds: ['me', 'amit'],
};
const names = ruleNames(ctx, (id) => (id === 'amit' ? 'Amit' : 'You'));

const apply = (d: RuleDraft, ...edits: Parameters<typeof editDraft>[1][]) =>
  edits.reduce(editDraft, d);

describe('rule builder state (12B.9)', () => {
  it('starts empty and cannot save without When and Then', () => {
    expect(canSaveDraft(EMPTY_DRAFT, ctx)).toBe(false);
    const withWhen = apply(EMPTY_DRAFT, { type: 'trigger', trigger: { type: 'completed' } });
    expect(canSaveDraft(withWhen, ctx)).toBe(false);
  });

  it('saves once a valid action is picked', () => {
    const d = apply(
      EMPTY_DRAFT,
      { type: 'trigger', trigger: { type: 'moved_to', columnId: 'doing' } },
      { type: 'addAction', action: { kind: 'assign' } },
    );
    expect(canSaveDraft(d, ctx)).toBe(false);
    expect(errorText(rowError(draftErrorList(d, ctx), 'action', 0), d, names)).toBe(
      'Choose a person.',
    );
    const ok = editDraft(d, {
      type: 'setAction',
      index: 0,
      action: { kind: 'assign', value: 'actor' },
    });
    expect(canSaveDraft(ok, ctx)).toBe(true);
  });

  it('refuses moving to the status the rule starts from', () => {
    const d = apply(
      EMPTY_DRAFT,
      { type: 'trigger', trigger: { type: 'moved_to', columnId: 'doing' } },
      { type: 'addAction', action: { kind: 'move', value: 'doing' } },
    );
    expect(errorText(rowError(draftErrorList(d, ctx), 'action', 0), d, names)).toBe(
      'The task is already in Doing when this rule starts. Choose another status.',
    );
  });

  it('catches the same thing changed twice', () => {
    const d = apply(
      EMPTY_DRAFT,
      { type: 'trigger', trigger: { type: 'created' } },
      { type: 'addAction', action: { kind: 'priority', value: 'high' } },
      { type: 'addAction', action: { kind: 'priority', value: 'low' } },
    );
    expect(errorText(rowError(draftErrorList(d, ctx), 'action', 1), d, names)).toBe(
      'This rule changes the priority twice. Remove one.',
    );
  });

  it('caps conditions at 3 and actions at 3, and reorders actions', () => {
    let d = apply(EMPTY_DRAFT, { type: 'trigger', trigger: { type: 'created' } });
    for (let i = 0; i < 4; i++)
      d = editDraft(d, { type: 'addCondition', condition: { kind: 'unassigned' } });
    expect(d.conditions).toHaveLength(3);
    d = apply(
      d,
      { type: 'addAction', action: { kind: 'priority', value: 'high' } },
      { type: 'addAction', action: { kind: 'add_tag', value: 't1' } },
      { type: 'addAction', action: { kind: 'due', value: { mode: 'today' } } },
      { type: 'addAction', action: { kind: 'archive' } },
    );
    expect(d.actions).toHaveLength(3);
    d = editDraft(d, { type: 'moveAction', index: 0, by: 1 });
    expect(d.actions.map((a) => a.kind)).toEqual(['add_tag', 'priority', 'due']);
    d = editDraft(d, { type: 'removeCondition', index: 0 });
    expect(d.conditions).toHaveLength(2);
  });

  it('offers "Archive the task" only after completion-type Whens', () => {
    const has = (trigger: Parameters<typeof actionChoices>[0]) =>
      actionChoices(trigger, ctx).some((c) => c.key === 'archive');
    expect(has({ type: 'created' })).toBe(false);
    expect(has({ type: 'completed' })).toBe(true);
    expect(has({ type: 'subtasks_done' })).toBe(true);
    expect(has({ type: 'moved_to', columnId: 'done' })).toBe(true);
    expect(has({ type: 'moved_to', columnId: 'doing' })).toBe(false);
  });

  it('lists custom fields in Only if, Then and "A field changes"', () => {
    expect(conditionChoices(fieldDefs).map((c) => c.key)).toContain('field-room');
    expect(actionChoices({ type: 'created' }, ctx).map((c) => c.key)).toContain('field-cost');
    expect(watchedFieldChoices(fieldDefs).map((c) => c.value)).toEqual([
      'priority',
      'dueAt',
      'tagIds',
      'assigneeIds',
      'custom:cost',
      'custom:room',
    ]);
    const select = conditionChoices(fieldDefs).find((c) => c.key === 'field-room');
    expect(select?.value).toEqual({ kind: 'field', fieldId: 'room', op: 'is_any', value: [] });
  });

  it('knows which parts need a value', () => {
    expect(needsValue({ kind: 'unassigned' })).toBe(false);
    expect(needsValue({ kind: 'archive' })).toBe(false);
    expect(needsValue({ kind: 'status', value: [] })).toBe(true);
  });

  it('reads rows as sentences', () => {
    expect(whenLabel({ type: 'moved_to', columnId: 'doing' }, names)).toBe('A task moves to Doing');
    expect(whenLabel({ type: 'field_changed', field: 'custom:cost' }, names)).toBe('Cost changes');
    expect(
      partLabel(
        { kind: 'condition', value: { kind: 'priority', value: ['high', 'urgent'] } },
        names,
      ),
    ).toBe('Priority is High or Urgent');
    expect(partLabel({ kind: 'condition', value: { kind: 'has_tag', value: 't1' } }, names)).toBe(
      'Has the tag Bills',
    );
    expect(partLabel({ kind: 'action', value: { kind: 'assign', value: 'amit' } }, names)).toBe(
      'Assign Amit',
    );
  });

  it('tracks changes from the starting point', () => {
    const start = draftFrom({
      trigger: { type: 'completed' },
      actions: [{ kind: 'archive' }],
    });
    expect(draftChanged(start, start)).toBe(false);
    expect(draftChanged(start, editDraft(start, { type: 'name', name: 'Tidy' }))).toBe(true);
    expect(editDraft(start, { type: 'name', name: 'x'.repeat(60) }).name).toHaveLength(40);
  });

  it('toggles multi-pick values', () => {
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('paused and runs', () => {
  it('says why a rule is paused', () => {
    expect(pausedText({ code: 'status_deleted', label: 'Review' })).toBe(
      'Paused: the status Review was deleted',
    );
    expect(pausedText({ code: 'person_left', label: null })).toBe(
      "Paused: Someone isn't in the project anymore",
    );
    expect(pausedText({ code: 'too_often', label: null })).toBe('Paused: it ran too often');
    expect(pausedText(null)).toBeNull();
  });

  it('describes a run or its skip', () => {
    const n = {
      personName: (id: string) => (id === 'amit' ? 'Amit' : 'Someone'),
      fieldName: () => 'Cost',
    };
    expect(
      runLine(
        {
          outcome: 'done',
          shortId: 'HOME-3',
          skipReason: null,
          skipped: [],
          applied: [
            { kind: 'assign', value: 'amit', label: 'Amit P' },
            { kind: 'due', value: '2026-12-05', label: null },
          ],
        },
        n,
      ),
    ).toBe('Assigned Amit, set due Sat 5 Dec');
    expect(
      runLine(
        { outcome: 'skipped', shortId: 'HOME-12', skipReason: 'blocked', skipped: [], applied: [] },
        n,
      ),
    ).toBe('Skipped: HOME-12 is blocked');
    expect(skipText('no_change', null)).toBe('Nothing to change');
  });
});
