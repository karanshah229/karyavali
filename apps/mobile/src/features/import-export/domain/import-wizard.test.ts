import { readImportFile, type ImportFile, type KaryavaliExport } from '@karyavali/shared';

import { useLocaleStore } from '@/i18n/locale';

import {
  buildPayload,
  chooseTarget,
  defaultPersonChoices,
  defaultStatusChoices,
  fieldChoices,
  fieldLimitExceeded,
  initialMappings,
  isCsv,
  neededSteps,
  newFieldName,
  newStatusChoice,
  nextStep,
  personValues,
  phoneDayFirst,
  previousStep,
  readRows,
  setNewStatusDone,
  statusPlan,
  statusValues,
  stepNumber,
  targetMenu,
  toImportChoices,
  unknownPriorityValues,
  type CsvFile,
  type TargetInfo,
  type WizardChoices,
} from './import-wizard';

const enc = (s: string) => new TextEncoder().encode(s);

function csvFile(text: string, name = 'jira.csv'): CsvFile {
  const f = readImportFile(enc(text), name);
  if ('error' in f || !isCsv(f)) throw new Error('not csv');
  return f;
}

const JIRA = [
  'Summary,Issue key,Issue id,Status,Status Category,Priority,Assignee,Labels,Labels,Issue Type,Due date,Custom field (Room)',
  'Fix login,HOME-1,100,In Review,In Progress,Highest,Amit Shah,ui,bug,Bug,05/12/2026,Kitchen',
  'Paint wall,HOME-2,101,Done,Done,Weird,amit shah,,,Task,,Hall',
  'Buy tiles,HOME-3,102,To Do,To Do,,Neha,,,Task,,Kitchen',
].join('\n');

const NEW: TargetInfo = { kind: 'new', name: 'Home' };
const EXISTING: TargetInfo = {
  kind: 'existing',
  projectId: 'p1',
  name: 'Home',
  personal: false,
  columns: [
    { id: 'c1', name: 'To do', category: 'open', order: 'a' },
    { id: 'c2', name: 'In review', category: 'in_progress', order: 'b' },
    { id: 'c3', name: 'Done', category: 'done', order: 'c' },
  ],
  tags: { t1: { name: 'UI' } },
  fieldDefs: {
    f1: {
      name: 'Room',
      type: 'select',
      options: [{ id: 'o1', name: 'Kitchen' }],
      order: 'a',
      createdAt: null,
      deletedAt: null,
    },
  },
};

describe('steps', () => {
  it('numbers only the steps a CSV needs', () => {
    const file = csvFile(JIRA);
    const mappings = initialMappings(file, NEW);
    const steps = neededSteps({ file, mappings, target: 'new', rows: [] });
    expect(steps).toEqual(['file', 'where', 'columns', 'values', 'people', 'review']);
    expect(stepNumber('review', steps, true)).toEqual({ n: 6, m: 6 });
    expect(stepNumber('importing', steps, true)).toBeNull();
    expect(nextStep('review', steps)).toBe('importing');
    expect(previousStep('where', steps)).toBe('file');
    expect(previousStep('file', steps)).toBeNull();
  });

  it('closes up numbers when Values and People are not needed', () => {
    const file = csvFile('Title,Notes\nA,b\n', 'x.csv');
    const mappings = initialMappings(file, NEW);
    const steps = neededSteps({ file, mappings, target: 'new', rows: [] });
    expect(steps).toEqual(['file', 'where', 'columns', 'review']);
    expect(stepNumber('review', steps, true)).toEqual({ n: 4, m: 4 });
  });

  it('gives step 1 no total until a file is chosen, then one count for every step', () => {
    const before = neededSteps({ file: null, mappings: [], target: 'new', rows: [] });
    expect(stepNumber('file', before, false)).toEqual({ n: 1, m: null });
    const file = csvFile('Title,Status\nA,Done\n', 'x.csv');
    const mappings = initialMappings(file, NEW);
    const steps = neededSteps({ file, mappings, target: 'new', rows: [] });
    const totals = steps.filter((s) => s !== 'importing').map((s) => stepNumber(s, steps, true)?.m);
    expect(new Set(totals)).toEqual(new Set([steps.length]));
    expect(stepNumber('file', steps, true)).toEqual({ n: 1, m: steps.length });
  });
});

describe('column mapping', () => {
  it('maps Jira headers automatically and existing fields by name', () => {
    const file = csvFile(JIRA);
    const m = initialMappings(file, EXISTING);
    const t = (h: string) => m.filter((x) => x.header === h).map((x) => x.target);
    expect(t('Summary')).toEqual(['title']);
    expect(t('Labels')).toEqual(['tags', 'tags']);
    expect(t('Status Category')).toEqual(['status_type']);
    expect(m.find((x) => x.header === 'Custom field (Room)')).toMatchObject({
      target: 'field',
      fieldId: 'f1',
    });
  });

  it('moves a single target and reports where it came from', () => {
    const file = csvFile(JIRA);
    const m = initialMappings(file, NEW);
    const issueType = m.find((x) => x.header === 'Issue Type')!.index;
    const res = chooseTarget(m, issueType, { kind: 'status' });
    expect(res.mappings.find((x) => x.header === 'Status')!.target).toBe('skip');
    expect(res.mappings.find((x) => x.index === issueType)!.target).toBe('status');
    expect(res.moved).toEqual({ target: 'status', from: 'Status', to: 'Issue Type' });
  });

  it('makes a new field from the column header', () => {
    const file = csvFile(JIRA);
    const m = initialMappings(file, NEW);
    const room = m.find((x) => x.header === 'Custom field (Room)')!.index;
    const res = chooseTarget(m, room, { kind: 'new_field', type: 'select' });
    expect(res.mappings.find((x) => x.index === room)!.newField).toEqual({
      name: 'Room',
      type: 'select',
    });
    expect(newFieldName('A very long header name over twenty four')).toHaveLength(24);
  });

  it('offers Tags first for Issue Type and fields of an existing project', () => {
    const file = csvFile(JIRA);
    const m = initialMappings(file, EXISTING);
    const issueType = m.find((x) => x.header === 'Issue Type')!;
    const menu = targetMenu(file, issueType, EXISTING);
    expect(menu[0]).toEqual({ kind: 'tags' });
    expect(menu).toContainEqual({ kind: 'field', fieldId: 'f1', name: 'Room' });
    expect(menu.some((x) => x.kind === 'checklist')).toBe(false);
    expect(menu[menu.length - 1]).toEqual({ kind: 'skip' });
  });

  it('flags more new fields than the 10-field limit', () => {
    const headers = Array.from({ length: 11 }, (_, i) => `C${i}`);
    const file = csvFile(`Title,${headers.join(',')}\nA,${headers.map(() => 'x').join(',')}\n`);
    let m = initialMappings(file, NEW);
    for (let i = 1; i <= 11; i++)
      m = chooseTarget(m, i, { kind: 'new_field', type: 'text' }).mappings;
    expect(fieldLimitExceeded(m, NEW)).toBe(true);
    expect(fieldLimitExceeded(m.slice(0, 10), NEW)).toBe(false);
  });
});

describe('values and people defaults', () => {
  const file = csvFile(JIRA);
  const mappings = initialMappings(file, NEW);
  const { rows } = readRows(file, { mappings, dayFirst: true, jsonIndex: 0 });

  it('guesses new statuses from Jira categories', () => {
    const choices = defaultStatusChoices(statusValues(rows), NEW);
    expect(choices['in review']).toEqual({ name: 'In Review', category: 'in_progress' });
    expect(choices.done).toEqual({ name: 'Done', category: 'done' });
    expect(statusPlan(choices, NEW)).toEqual({
      defaultStatus: { name: 'To Do', category: 'open' },
      added: [],
    });
  });

  it('maps to existing statuses by name, else the first Not started', () => {
    const choices = defaultStatusChoices(statusValues(rows), EXISTING);
    expect(choices['in review']).toEqual({ columnId: 'c2' });
    expect(choices.done).toEqual({ columnId: 'c3' });
    expect(choices['to do']).toEqual({ columnId: 'c1' });
  });

  it('adds Done and To do when a new project lacks them', () => {
    expect(statusPlan({ x: { name: 'Doing', category: 'in_progress' } }, NEW).added).toEqual([
      { name: 'To do', category: 'open' },
      { name: 'Done', category: 'done' },
    ]);
  });

  it('names the added statuses in the app language (D16)', () => {
    useLocaleStore.setState({ locale: 'de' });
    try {
      expect(statusPlan({ x: { name: 'Doing', category: 'in_progress' } }, NEW).added).toEqual([
        { name: 'Offen', category: 'open' },
        { name: 'Erledigt', category: 'done' },
      ]);
    } finally {
      useLocaleStore.setState({ locale: 'en' });
    }
  });

  it('makes a new status from the value, typed from its hint or name', () => {
    expect(newStatusChoice({ value: ' Closed ', hint: null })).toEqual({
      name: 'Closed',
      category: 'done',
    });
    expect(newStatusChoice({ value: 'Waiting', hint: 'In Progress' })).toEqual({
      name: 'Waiting',
      category: 'in_progress',
    });
  });

  it('D5: "Counts as done" sets done, off goes back to In progress, shared statuses follow', () => {
    const shared = { name: 'Review', category: 'in_progress' as const };
    const choices = {
      review: shared,
      extra: shared,
      todo: { name: 'To do', category: 'open' as const },
      old: { columnId: 'c1' },
    };
    const on = setNewStatusDone(choices, 'review', true);
    expect(on).toEqual({
      review: { name: 'Review', category: 'done' },
      extra: { name: 'Review', category: 'done' },
    });
    const off = setNewStatusDone({ ...choices, ...on }, 'extra', false);
    expect(off.review).toEqual({ name: 'Review', category: 'in_progress' });
    // Off keeps a not-done type (the first default stays Not started).
    expect(setNewStatusDone(choices, 'todo', false)).toEqual({
      todo: { name: 'To do', category: 'open' },
    });
    expect(setNewStatusDone(choices, 'old', true)).toEqual({});
  });

  it('asks only for unrecognised priorities', () => {
    expect(unknownPriorityValues(rows)).toEqual([{ key: 'weird', value: 'Weird', count: 1 }]);
  });

  it('matches unique names, leaves ambiguous and unknown names unassigned', () => {
    const values = personValues(rows, false);
    expect(values.map((v) => [v.key, v.count])).toEqual([
      ['amit shah', 2],
      ['neha', 1],
    ]);
    const people = defaultPersonChoices(
      values,
      [
        { personId: 'a', names: ['Amit Shah'] },
        { personId: 'n1', names: ['Neha'] },
        { personId: 'n2', names: ['Neha'] },
      ],
      false,
    );
    expect(people['amit shah']).toEqual({ personId: 'a', reason: 'name' });
    expect(people.neha).toEqual({ personId: null, reason: null, ambiguous: 2 });
  });
});

describe('choices and payload', () => {
  it('builds the payload for a new project with people and fields', () => {
    const file = csvFile(JIRA);
    let mappings = initialMappings(file, NEW);
    const room = mappings.find((x) => x.header === 'Custom field (Room)')!.index;
    mappings = chooseTarget(mappings, room, { kind: 'new_field', type: 'select' }).mappings;
    const read = readRows(file, { mappings, dayFirst: true, jsonIndex: 0 });
    const c: WizardChoices = {
      fileName: 'jira.csv',
      sourceKind: file.kind,
      timeZone: 'Asia/Kolkata',
      target: { kind: 'new', projectId: 'np', name: 'Home', key: 'HOME' },
      targetInfo: NEW,
      addPeopleAsMembers: true,
      mappings,
      statuses: defaultStatusChoices(statusValues(read.rows), NEW),
      priorities: { weird: 'low' },
      people: { 'amit shah': { personId: 'a', reason: 'name' } },
    };
    const choices = toImportChoices(c);
    expect(choices.dayFirst).toBe(true);
    expect(toImportChoices({ ...c, dayFirst: false }).dayFirst).toBe(false);
    expect(choices.people).toEqual({ 'amit shah': 'a' });
    expect(Object.values(choices.fields)).toEqual([{ name: 'Room', type: 'select' }]);
    const payload = buildPayload(read.rows, read, c);
    expect(payload.tasks).toHaveLength(3);
    expect(payload.tasks[1]!.priority).toBe('low');
    expect(payload.tasks[0]!.dueDate).toBe('2026-12-05');
    expect(payload.people).toEqual([{ ref: 'p1', personId: 'a' }]);
    expect(payload.fields[0]!.options).toEqual(['Kitchen', 'Hall']);
    expect(payload.statuses.some((s) => s.category === 'done')).toBe(true);
  });

  it('honours "Leave unassigned" for Karyavali JSON person ids', () => {
    const data: KaryavaliExport = {
      format: 'karyavali',
      version: 1,
      exportedAt: '2026-12-05',
      people: { P1: { name: 'Amit' } },
      projects: [
        {
          id: 'x',
          name: 'Trip',
          key: 'TRIP',
          description: null,
          color: null,
          icon: null,
          archived: false,
          defaultCompletionMode: 'any',
          columns: [{ id: 'c', name: 'To do', category: 'open' }],
          tags: {},
          fields: [{ id: 'f', name: 'Cost', type: 'number', options: [] }],
          tasks: [
            {
              id: 't1',
              shortId: 'TRIP-1',
              title: 'Book',
              description: '',
              columnId: 'c',
              status: 'To do',
              statusType: 'open',
              priority: null,
              tagIds: [],
              assigneeIds: ['P1'],
              creatorId: null,
              dueDate: null,
              dueAt: null,
              startDate: null,
              startAt: null,
              parentId: null,
              checklist: [],
              fields: { f: 12.5 },
              timeLoggedMinutes: 0,
              archived: true,
              createdAt: null,
              updatedAt: null,
            },
          ],
        },
      ],
    };
    const file: ImportFile = { kind: 'karyavali_json', data };
    const read = readRows(file, { mappings: [], dayFirst: true, jsonIndex: 0 });
    const values = personValues(read.rows, true);
    expect(values).toEqual([{ key: 'p1', name: 'Amit', count: 1 }]);
    expect(defaultPersonChoices(values, [], true, ['P1']).p1).toEqual({
      personId: 'P1',
      reason: 'account',
    });
    const base: WizardChoices = {
      fileName: 'trip.json',
      sourceKind: 'karyavali_json',
      timeZone: 'UTC',
      target: { kind: 'new', projectId: 'np', name: 'Trip', key: 'TRIP' },
      targetInfo: { kind: 'new', name: 'Trip' },
      addPeopleAsMembers: false,
      mappings: [],
      jsonFields: data.projects[0]!.fields,
      statuses: defaultStatusChoices(statusValues(read.rows), { kind: 'new', name: 'Trip' }),
      priorities: {},
      people: { p1: { personId: null, reason: null } },
    };
    expect(fieldChoices(base)).toEqual({ 'json:f': { name: 'Cost', type: 'number' } });
    const payload = buildPayload(read.rows, read, base);
    expect(payload.people).toEqual([]);
    expect(payload.tasks[0]!.assigneeRefs).toEqual([]);
    expect(payload.tasks[0]!.archived).toBe(true);
    expect(payload.tasks[0]!.fields).toEqual({ f1: 12.5 });
  });
});

describe('phoneDayFirst', () => {
  it('reads the region order', () => {
    expect(phoneDayFirst('en-GB')).toBe(true);
    expect(phoneDayFirst('en-US')).toBe(false);
  });
});
