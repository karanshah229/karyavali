import {
  eventSentences,
  matchesFilter,
  type HistoryEvent,
  type SentenceContext,
} from './history-sentences';

const ctx: SentenceContext = {
  viewerId: 'me',
  nameOf: (id) => (id === 'karan' ? 'Karan' : null),
  columns: [],
  tags: {},
  nowMs: new Date(2026, 11, 5, 9).getTime(),
};

const ev = (patch: Partial<HistoryEvent>): HistoryEvent => ({
  id: 'e1',
  atMs: 1,
  actorId: 'karan',
  actorKind: 'user',
  type: 'field_changed',
  field: null,
  old: null,
  new: null,
  meta: null,
  ...patch,
});

const text = (e: HistoryEvent) => eventSentences(e, ctx).map((s) => s.text);

describe('M4 History sentences (16.3)', () => {
  it('describes custom field changes with formatted values', () => {
    const meta = { fieldName: 'Cost', fieldType: 'number' };
    expect(
      text(
        ev({
          field: 'custom:f1',
          new: 1250.5,
          meta: { ...meta, oldLabel: null, newLabel: '1250.5' },
        }),
      ),
    ).toEqual(['Karan set Cost to 1,250.5']);
    expect(
      text(ev({ field: 'custom:f1', old: 3, meta: { ...meta, oldLabel: '3', newLabel: null } })),
    ).toEqual(['Karan cleared Cost (it was 3)']);
    expect(
      text(
        ev({
          field: 'custom:f2',
          new: true,
          meta: { fieldName: 'Paid', fieldType: 'yesno', oldLabel: 'No', newLabel: 'Yes' },
        }),
      ),
    ).toEqual(['Karan turned on Paid']);
    expect(
      text(
        ev({
          field: 'custom:f3',
          meta: { fieldName: 'Ref', fieldType: 'text', oldLabel: 'A', newLabel: 'B' },
        }),
      ),
    ).toEqual(['Karan changed Ref']);
  });

  it('describes imports and templates', () => {
    expect(
      text(ev({ type: 'task_imported', meta: { fileName: 'jira.csv', importRef: 'ABC-12' } })),
    ).toEqual(['Karan imported this from jira.csv (ABC-12)']);
    expect(text(ev({ type: 'created_from_template', meta: { templateName: 'Trip' } }))).toEqual([
      'Karan created this from the template Trip',
    ]);
  });

  it('names the rule and the change that started it', () => {
    const [s] = eventSentences(
      ev({
        actorId: 'rule1',
        actorKind: 'automation',
        type: 'assignee_added',
        new: 'karan',
        meta: { ruleName: 'Review handoff', causeActorId: 'me', causeType: 'created' },
      }),
      ctx,
    );
    expect(s?.text).toBe('Automation "Review handoff" assigned Karan');
    expect(s?.automation).toEqual({
      ruleId: 'rule1',
      ruleName: 'Review handoff',
      cause: 'After you created this',
    });
  });

  it('names the status a "moves to a status" rule saw (16.3)', () => {
    const cause = (meta: Record<string, unknown>) =>
      eventSentences(
        ev({
          actorId: 'rule1',
          actorKind: 'automation',
          type: 'assignee_added',
          new: 'karan',
          meta: { ruleName: 'Review handoff', causeType: 'moved_to', ...meta },
        }),
        ctx,
      )[0]?.automation?.cause;
    expect(cause({ causeActorId: 'karan', causeStatusName: 'Review' })).toBe(
      'After Karan moved this to Review',
    );
    expect(cause({ causeActorId: 'me', causeStatusName: 'Review' })).toBe(
      'After you moved this to Review',
    );
    // Older entries without the status name.
    expect(cause({ causeActorId: 'karan' })).toBe('After Karan changed the status');
  });

  it('files field clean-ups under Field changes', () => {
    expect(matchesFilter(ev({ type: 'field_deleted' }), 'fields')).toBe(true);
    expect(matchesFilter(ev({ type: 'field_option_deleted' }), 'fields')).toBe(true);
  });
});
