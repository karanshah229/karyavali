import { describe, expect, it } from 'vitest';
import { PARAM, TASK_QUERIES } from '../src/index';

describe('TASK_QUERIES', () => {
  it('board filters live tasks and orders by column then order', () => {
    expect(TASK_QUERIES.board.where).toEqual([
      ['archived', '==', false],
      ['deletedAt', '==', null],
    ]);
    expect(TASK_QUERIES.board.orderBy).toEqual([
      ['columnId', 'asc'],
      ['order', 'asc'],
    ]);
  });
  it('My Tasks queries are collection-group queries on my responsibleIds', () => {
    for (const q of [TASK_QUERIES.myTasksOpen, TASK_QUERIES.myTasksDone]) {
      expect(q.scope).toBe('collectionGroup');
      expect(q.where[0]).toEqual(['responsibleIds', 'array-contains', PARAM]);
    }
  });
  it('KD-77: inherited subtasks are asked for in one project only, never in My Tasks', () => {
    expect(TASK_QUERIES.subtasksSharedWithMe).toEqual({
      ...TASK_QUERIES.subtasksAssignedToMe,
      where: [
        ['parentId', '==', PARAM],
        ['inheritedIds', 'array-contains', PARAM],
        ['deletedAt', '==', null],
      ],
    });
    const using = Object.entries(TASK_QUERIES).filter(([, q]) =>
      JSON.stringify(q).includes('inheritedIds'),
    );
    expect(using.map(([name, q]) => [name, q.scope])).toEqual([
      ['subtasksSharedWithMe', 'collection'],
      ['projectBelowMine', 'collection'],
    ]);
  });
  it('every query has a scope', () => {
    for (const q of Object.values(TASK_QUERIES))
      expect(['collection', 'collectionGroup']).toContain(q.scope);
  });
});

describe('KD-91 what waits for my approval', () => {
  it('is one query for every project', () => {
    expect(TASK_QUERIES.waitingForMe).toEqual({
      scope: 'collectionGroup',
      where: [['waitingFor', '==', PARAM]],
      orderBy: [],
    });
  });
});
