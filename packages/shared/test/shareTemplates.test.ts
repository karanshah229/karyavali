import { describe, expect, it } from 'vitest';
import {
  BUILTIN_SHARE_TEMPLATES,
  builtinShareTemplates,
  buildShareTemplate,
  buildShareTemplateUse,
  ContractError,
  copyName,
  DEFAULT_SHARE_TEMPLATE_ID,
  editShareTemplate,
  fallbackShareTemplate,
  isBuiltinShareTemplateId,
  paths,
  renderShareTemplate,
  resolveShareTemplate,
  SHARE_TEMPLATE_LIMITS,
  shareTemplateUseAt,
  shareTemplateUseId,
  shareVariablesIn,
  splitShareTemplate,
  unknownShareVariables,
  USER_OWNED_SUBCOLLECTIONS,
  type ShareTemplateUse,
} from '../src/index';

const full = {
  name: 'Rajesh',
  title: 'Buy router',
  id: 'HOME-12',
  status: 'In progress',
  project: 'Home setup',
  due: 'Fri 5 Dec',
  priority: 'High',
  assignees: 'Amit and Karan',
  checklist: '2 of 5 done',
  subtasks: 'Compare prices, Order it',
  blockedBy: null,
  notes: 'Get the dual-band one',
  link: 'Open in Karyavali: karyavali://project/p/task/t',
};

describe('renderShareTemplate', () => {
  it('fills the detailed built-in and leaves out empty lines', () => {
    const body = BUILTIN_SHARE_TEMPLATES[0]!.body;
    expect(renderShareTemplate(body, full)).toBe(
      [
        'Hi Rajesh,',
        '',
        '*Buy router*  (HOME-12)',
        'Project: Home setup',
        'Due: Fri 5 Dec  ·  Priority: High',
        'Status: In progress',
        'Checklist: 2 of 5 done',
        'Subtasks: Compare prices, Order it',
        'Also assigned: Amit and Karan',
        '',
        '"Get the dual-band one"',
        '',
        'Open in Karyavali: karyavali://project/p/task/t',
      ].join('\n'),
    );
  });

  it('has the subtasks in every language where the checklist is, and only there (KD-98)', () => {
    for (const locale of ['en', 'hi', 'fr', 'de'] as const) {
      for (const { id, body } of builtinShareTemplates(locale)) {
        const has = id !== 'builtin_short';
        expect(body.includes('{subtasks}')).toBe(has);
        const text = (subtasks: string | null) =>
          renderShareTemplate(body, { title: 'A', link: 'L', subtasks });
        expect(text('Order it').split('\n').length).toBe(
          text(null).split('\n').length + (has ? 1 : 0),
        );
      }
    }
    expect(unknownShareVariables('{subtasks}')).toEqual([]);
  });

  it('drops lines whose variables are all empty and empty brackets', () => {
    const out = renderShareTemplate(BUILTIN_SHARE_TEMPLATES[0]!.body, {
      title: 'Buy router',
      link: 'L',
    });
    expect(out).toBe('*Buy router*\n\nL');
  });

  it('keeps a line when one of its variables has a value', () => {
    expect(renderShareTemplate('Hi {name}, see {title}', { title: 'A' })).toBe('Hi , see A');
    expect(renderShareTemplate('Due {due}  ·  {priority} · x', { priority: 'High' })).toBe(
      'High  ·  x',
    );
    expect(renderShareTemplate('Due {due} · {priority}', {})).toBe('');
    expect(renderShareTemplate('Plain line\n{due}', {})).toBe('Plain line');
  });

  it('leaves unknown variables and supports escaped braces', () => {
    expect(renderShareTemplate('{foo} {title} {{title}} }}', { title: 'A' })).toBe(
      '{foo} A {title} }',
    );
    expect(unknownShareVariables('{foo} {title} {{bar}} {Baz}')).toEqual(['foo', 'Baz']);
  });

  it('inserts values once, without expanding braces inside them', () => {
    expect(renderShareTemplate('{title} / {id}', { title: '{id} *x*', id: 'ME-1' })).toBe(
      '{id} *x* / ME-1',
    );
  });

  it('keeps multi-line values on one line and collapses blank lines', () => {
    expect(renderShareTemplate('\n\n{notes}\n\n\n\nEnd\n\n', { notes: 'a\nb' })).toBe('a b\n\nEnd');
  });

  it('treats whitespace-only values as empty', () => {
    expect(renderShareTemplate('Due: {due}\nX', { due: '   ' })).toBe('X');
  });
});

describe('splitShareTemplate (KD-98)', () => {
  it.each(['en', 'hi', 'fr', 'de'] as const)(
    'takes the greeting out of the built-ins (%s)',
    (l) => {
      for (const { id, body } of builtinShareTemplates(l)) {
        const parts = splitShareTemplate(body);
        expect(parts.nameInTask).toBe(false);
        expect(shareVariablesIn(parts.task)).not.toContain('name');
        expect(parts.task).toMatch(/\{title\}[^]*\{link\}$/);
        expect(parts.outro).toBe('');
        expect(parts.intro.trim()).toBe(id === 'builtin_short' ? '' : body.split('\n')[0]);
      }
    },
  );

  it.each([
    ['opening words', 'Hi {name},\n\nToday please:\n\n{title}', 'Hi {name},\n\nToday please:\n'],
    ['no blank line', 'Hi {name},\n*{title}*\n{link}', 'Hi {name},'],
    ['a greeting without a name', 'Good morning!\r\n\r\n{title}', 'Good morning!\n'],
    ['the name below it', 'Hello\n{name}\n{title}', 'Hello\n{name}'],
  ])('says it once: %s', (_what, body, intro) => {
    const parts = splitShareTemplate(body);
    expect(parts.intro).toBe(intro);
    expect(parts.nameInTask).toBe(false);
  });

  it('keeps a label with its task, and says a closing line once', () => {
    expect(splitShareTemplate('Hi {name},\nTo do:\n{title}\nSoon!\n\nThanks, {name}')).toEqual({
      intro: 'Hi {name},',
      task: 'To do:\n{title}\nSoon!',
      outro: '\nThanks, {name}',
      nameInTask: false,
    });
  });

  it('leaves a sentence with the name and a task whole', () => {
    expect(splitShareTemplate('Hello\n\n{name}, please do {title}\n{link}')).toEqual({
      intro: 'Hello\n',
      task: '{name}, please do {title}\n{link}',
      outro: '',
      nameInTask: true,
    });
    expect(splitShareTemplate('{title}\n\nFor {name}\n\n{link}').nameInTask).toBe(true);
  });

  it('has no task part without a field of a task', () => {
    const none = { task: '', outro: '', nameInTask: false };
    expect(splitShareTemplate('Hi {name}')).toEqual({ ...none, intro: 'Hi {name}' });
    expect(splitShareTemplate('{{title}} {foo}')).toEqual({ ...none, intro: '{{title}} {foo}' });
  });
});

describe('templates', () => {
  it('has three built-ins and the first is the default', () => {
    expect(BUILTIN_SHARE_TEMPLATES).toHaveLength(3);
    expect(BUILTIN_SHARE_TEMPLATES[0]!.id).toBe(DEFAULT_SHARE_TEMPLATE_ID);
    expect(isBuiltinShareTemplateId('builtin_short')).toBe(true);
    expect(isBuiltinShareTemplateId('abc')).toBe(false);
    for (const t of BUILTIN_SHARE_TEMPLATES) expect(unknownShareVariables(t.body)).toEqual([]);
  });

  it('builds and validates', () => {
    const t = buildShareTemplate(
      { name: '  Team   note ', body: 'Hi {name}', copiedFrom: 'builtin_short', existingCount: 0 },
      1,
    );
    expect(t).toEqual({
      name: 'Team note',
      body: 'Hi {name}',
      copiedFrom: 'builtin_short',
      createdAt: 1,
      updatedAt: 1,
    });
    const err = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return e instanceof ContractError ? `${e.field}:${e.code}` : 'other';
      }
      return 'none';
    };
    expect(err(() => buildShareTemplate({ name: ' ', body: 'x', existingCount: 0 }))).toBe(
      'name:required',
    );
    expect(err(() => buildShareTemplate({ name: 'a', body: ' \n', existingCount: 0 }))).toBe(
      'body:required',
    );
    expect(
      err(() =>
        buildShareTemplate({
          name: 'a',
          body: 'x'.repeat(SHARE_TEMPLATE_LIMITS.body + 1),
          existingCount: 0,
        }),
      ),
    ).toBe('body:too_long');
    expect(
      err(() =>
        buildShareTemplate({ name: 'a', body: 'x', existingCount: SHARE_TEMPLATE_LIMITS.count }),
      ),
    ).toBe('shareTemplates:too_many');
    expect(err(() => editShareTemplate({ name: 'x'.repeat(41) }))).toBe('name:too_long');
    expect(editShareTemplate({ body: 'b' }, 2)).toEqual({ body: 'b', updatedAt: 2 });
  });

  it('names copies within the limit', () => {
    expect(copyName('Detailed')).toBe('Detailed (copy)');
    expect(copyName('x'.repeat(40)).length).toBe(SHARE_TEMPLATE_LIMITS.name);
  });
});

describe('uses and resolution', () => {
  const use = (
    scope: ShareTemplateUse['scope'],
    templateId: string,
    o: Partial<ShareTemplateUse> = {},
  ) => ({ scope, templateId, projectId: null, statusId: null, taskId: null, ...o });
  const uses = [
    use('global', 'g'),
    use('project', 'p', { projectId: 'P' }),
    use('status', 's', { projectId: 'P', statusId: 'doing' }),
    use('task', 't', { projectId: 'P', taskId: 'T1' }),
  ];
  const exists = () => true;

  it('task > status > project > global > first built-in', () => {
    const where = { projectId: 'P', statusId: 'doing', taskId: 'T1' };
    expect(resolveShareTemplate(uses, where, exists)).toEqual({ templateId: 't', source: 'task' });
    expect(resolveShareTemplate(uses, { ...where, taskId: 'T2' }, exists).source).toBe('status');
    expect(resolveShareTemplate(uses, { projectId: 'P', statusId: 'todo' }, exists).source).toBe(
      'project',
    );
    expect(resolveShareTemplate(uses, { projectId: 'Q', taskId: 'T1' }, exists).source).toBe(
      'global',
    );
    expect(resolveShareTemplate([], { projectId: 'Q' }, exists)).toEqual({
      templateId: DEFAULT_SHARE_TEMPLATE_ID,
      source: 'default',
    });
  });

  it('skips uses of deleted templates', () => {
    const where = { projectId: 'P', statusId: 'doing', taskId: 'T1' };
    expect(resolveShareTemplate(uses, where, (id) => id !== 't' && id !== 's').source).toBe(
      'project',
    );
    expect(resolveShareTemplate(uses, where, () => false).templateId).toBe(
      DEFAULT_SHARE_TEMPLATE_ID,
    );
  });

  it('finds the exact use and the fallback of a place', () => {
    expect(
      shareTemplateUseAt(uses, { scope: 'status', projectId: 'P', statusId: 'doing' })?.templateId,
    ).toBe('s');
    expect(
      shareTemplateUseAt(uses, { scope: 'status', projectId: 'P', statusId: 'todo' }),
    ).toBeNull();
    expect(
      fallbackShareTemplate(uses, { scope: 'task', projectId: 'P', taskId: 'T1' }, exists, 'doing'),
    ).toEqual({
      templateId: 's',
      source: 'status',
    });
    expect(
      fallbackShareTemplate(uses, { scope: 'status', projectId: 'P', statusId: 'doing' }, exists)
        .source,
    ).toBe('project');
    expect(fallbackShareTemplate(uses, { scope: 'project', projectId: 'P' }, exists).source).toBe(
      'global',
    );
    expect(fallbackShareTemplate(uses, { scope: 'global' }, exists).source).toBe('default');
  });

  it('builds use docs with deterministic ids', () => {
    expect(shareTemplateUseId({ scope: 'global' })).toBe('global');
    expect(shareTemplateUseId({ scope: 'status', projectId: 'P', statusId: 'doing' })).toBe(
      'status~P~doing',
    );
    expect(buildShareTemplateUse({ scope: 'task', projectId: 'P', taskId: 'T' }, 'x', 3)).toEqual({
      id: 'task~P~T',
      data: {
        scope: 'task',
        projectId: 'P',
        statusId: null,
        taskId: 'T',
        templateId: 'x',
        updatedAt: 3,
      },
    });
    expect(() => shareTemplateUseId({ scope: 'project', projectId: 'a/b' })).toThrow(ContractError);
    expect(() => buildShareTemplateUse({ scope: 'global' }, '')).toThrow(ContractError);
  });

  it('stores under the person', () => {
    expect(paths.shareTemplate('me', 'x')).toBe('people/me/shareTemplates/x');
    expect(paths.shareTemplateUse('me', 'global')).toBe('people/me/shareTemplateUses/global');
    expect(USER_OWNED_SUBCOLLECTIONS).toContain('shareTemplates');
  });
});
