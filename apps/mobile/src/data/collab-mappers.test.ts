import { matchesFilters, DEFAULT_FILTERS, countActiveFilters } from './board';
import { projectCardAsProject, toCommentDoc, toRelationDoc } from './collab-mappers';
import { toTaskDoc } from './mappers';

const ts = (ms: number) => ({ toMillis: () => ms }) as never;
const meta = { pending: false, fromCache: false };

describe('collab mappers', () => {
  it('fills comment defaults and flags', () => {
    const c = toCommentDoc(
      'c1',
      { authorId: 'me', body: 'Hi', createdAt: ts(5), editedAt: ts(6) },
      meta,
    );
    expect(c).toMatchObject({
      id: 'c1',
      parentCommentId: null,
      mentionIds: [],
      reactions: {},
      createdAtMs: 5,
      edited: true,
      deleted: false,
    });
    // A just-sent comment has no server time yet ("Sending").
    expect(
      toCommentDoc('c2', { authorId: 'me', body: 'x' }, { ...meta, pending: true }),
    ).toMatchObject({
      createdAtMs: null,
      pending: true,
    });
  });

  it('drops malformed relations', () => {
    expect(toRelationDoc('r', { type: 'blocks' }, meta)).toBeNull();
    expect(
      toRelationDoc('r', { type: 'blocks', otherProjectId: 'p', otherTaskId: 't' }, meta),
    ).toMatchObject({ id: 'r', deletedAt: null });
  });

  it('turns a project card into a ProjectDoc', () => {
    const p = projectCardAsProject({
      id: 'shop',
      name: 'Shop',
      key: 'SHOP',
      color: null,
      avatar: null,
      columns: [
        { id: 'b', name: 'Done', category: 'done', order: 'a1' },
        { id: 'a', name: 'To do', category: 'open', order: 'a0' },
      ],
      tags: {},
      deletedColumns: {},
      archived: false,
      personal: false,
      ownerId: 'amit',
      memberIds: ['amit'],
      taskAccessIds: ['me'],
      accessIds: ['amit', 'me'],
      updatedAt: ts(1),
      ...meta,
    });
    expect(p).toMatchObject({ id: 'shop', name: 'Shop', key: 'SHOP', ownerId: 'amit' });
    expect(p.columns.map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('People filter (J3 Mine, J4 Assignee)', () => {
  const task = toTaskDoc('p', 't', { title: 'x', assigneeIds: ['amit'] });
  it('keeps tasks assigned to any chosen person', () => {
    expect(matchesFilters(task, { ...DEFAULT_FILTERS, assigneeIds: ['amit'] }, 0)).toBe(true);
    expect(matchesFilters(task, { ...DEFAULT_FILTERS, assigneeIds: ['me'] }, 0)).toBe(false);
    expect(countActiveFilters({ ...DEFAULT_FILTERS, assigneeIds: ['me', 'amit'] })).toBe(1);
  });
});
