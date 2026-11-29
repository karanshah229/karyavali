/* Test fixtures for task screens (TaskDoc / ProjectDoc shapes from src/data). */
import type { ProjectDoc, TaskDoc } from '@/data/types';

export const ts = (ms: number) => ({ toMillis: () => ms });

export function makeProject(patch: Partial<ProjectDoc> = {}): ProjectDoc {
  return {
    id: 'home',
    name: 'Home setup',
    key: 'HOME',
    nextNumber: 20,
    ownerId: 'me',
    memberIds: ['me'],
    columns: [
      { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
      { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
      { id: 'done', name: 'Done', category: 'done', order: 'a2' },
    ],
    tags: { t1: { name: 'Errands', color: 'blue' }, t2: { name: 'Urgent', color: 'red' } },
    defaultCompletionMode: 'any',
    archived: false,
    personal: false,
    color: null,
    avatar: null,
    description: null,
    createdAt: ts(0),
    updatedAt: ts(0),
    lastModifiedBy: 'me',
    pending: false,
    fromCache: false,
    ...patch,
  } as ProjectDoc;
}

export function makeTask(patch: Partial<TaskDoc> = {}): TaskDoc {
  return {
    id: 't1',
    projectId: 'home',
    kind: 'task',
    number: 12,
    title: 'Buy router',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    responsibleIds: ['me'],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'me',
    parentId: null,
    ancestorIds: [],
    checklist: [],
    archived: false,
    deletedAt: null,
    dueAt: null,
    createdAt: ts(new Date(2026, 11, 3).getTime()),
    updatedAt: ts(new Date(2026, 11, 3).getTime()),
    lastModifiedBy: 'me',
    pending: false,
    fromCache: false,
    ...patch,
  } as TaskDoc;
}
