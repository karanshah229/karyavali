import { renderHook } from '@testing-library/react-native';

import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { useSharedProject, useSharedProjects } from './shared-projects';

import type { ProjectDoc, TaskDoc } from './types';

const mock: {
  cards: object[];
  projects: ProjectDoc[];
  tasks: TaskDoc[];
  myTasks: TaskDoc[];
  loaded: boolean;
  asked: string[][];
} = { cards: [], projects: [], tasks: [], myTasks: [], loaded: true, asked: [] };
jest.mock('./members', () => ({ useProjectCards: () => ({ data: mock.cards }) }));
jest.mock('./queries', () => ({
  useAllProjects: () => ({ data: mock.projects }),
  useMyTasks: () => ({ data: mock.myTasks }),
  buildTaskQuery: jest.fn(),
}));
jest.mock('./corpus', () => ({
  corpusLoaded: () => mock.loaded,
  useCorpusTasks: (ids: string[]) => {
    mock.asked.push(ids);
    return mock.tasks.filter((t) => ids.includes(t.projectId));
  },
}));

const card = (id: string, patch: object = {}) => ({
  ...makeProject({ id, name: id, ownerId: 'asha', memberIds: ['asha'] }),
  accessIds: ['asha', 'me'],
  taskAccessIds: ['me'],
  ...patch,
});
const mine = (id: string, projectId: string) => makeTask({ id, projectId, assigneeIds: ['me'] });
const below = (id: string, projectId: string) =>
  makeTask({ id, projectId, parentId: 'x', inheritedIds: ['me'] });
const list = async () => (await renderHook(() => useSharedProjects())).result.current;
const one = async (id: string) => (await renderHook(() => useSharedProject(id))).result.current;

describe('projects with tasks shared with me (KD-79)', () => {
  beforeEach(() => {
    useAuthStore.setState({ pid: 'me' });
    Object.assign(mock, {
      cards: [],
      projects: [],
      tasks: [],
      myTasks: [],
      loaded: true,
      asked: [],
    });
  });

  it('has the projects with a task of mine, and each task once', async () => {
    mock.cards = [card('kitchen'), card('garden')];
    const both = { ...mine('b', 'kitchen'), inheritedIds: ['me'] };
    mock.tasks = [mine('a', 'kitchen'), both, both, below('c', 'kitchen')];
    const { projects, tasks } = await list();
    expect(projects.map((p) => p.id)).toEqual(['kitchen']);
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('lists a project from My Tasks until its own tasks have answered (KD-93)', async () => {
    mock.cards = [card('kitchen'), card('garden')];
    mock.myTasks = [mine('a', 'kitchen')];
    mock.loaded = false;
    // "garden" only names me as somebody who made a task there.
    expect((await list()).projects.map((p) => p.id)).toEqual(['kitchen']);
    // Its own tasks have the last word.
    mock.loaded = true;
    expect((await list()).projects).toEqual([]);
  });

  it('drops a project with its last task of mine, before the server has run', async () => {
    // The card still names me and the subtask still lists me: onTaskWrite follows.
    mock.cards = [card('kitchen')];
    mock.tasks = [below('c', 'kitchen')];
    expect(await list()).toMatchObject({ projects: [], tasks: [] });
    expect((await one('kitchen')).project).toBeNull();
  });

  it('KD-103: lists a project I am in, also without a task, until I am out of it', async () => {
    mock.cards = [
      card('empty', { taskAccessIds: [], taskPeopleIds: ['me'] }),
      // Removed, but still assigned: not in the list, and it opens with that task.
      card('removed', { taskPeopleIds: ['ravi'] }),
      // Made a task there, never assigned one.
      card('creator', { taskPeopleIds: [] }),
    ];
    mock.tasks = [mine('a', 'removed')];
    const { projects, tasks, leavable } = await list();
    expect(projects.map((p) => p.id)).toEqual(['empty']);
    expect(tasks).toEqual([]);
    expect([...leavable]).toEqual(['empty']);
    expect(await one('empty')).toMatchObject({ project: { id: 'empty' }, tasks: [] });
    expect(await one('removed')).toMatchObject({
      project: { id: 'removed' },
      tasks: [{ id: 'a' }],
    });
    expect((await one('creator')).project).toBeNull();
  });

  it('KD-103: a Personal project goes by its tasks, and can’t be left', async () => {
    mock.cards = [card('personal_asha', { personal: true, taskPeopleIds: [] })];
    mock.tasks = [mine('a', 'personal_asha')];
    const { projects, leavable } = await list();
    expect(projects).toHaveLength(1);
    expect(leavable.size).toBe(0);
    mock.tasks = [];
    expect((await list()).projects).toEqual([]);
  });

  it('leaves out archived projects and the ones I am in, and asks nothing about them', async () => {
    mock.projects = [makeProject({ id: 'home' })];
    mock.cards = [
      card('home'),
      card('added', { memberIds: ['asha', 'me'] }),
      card('old', { archived: true }),
    ];
    mock.tasks = ['home', 'added', 'old'].map((p) => mine('a', p));
    expect((await list()).projects).toEqual([]);
    expect(mock.asked.flat()).toEqual([]);
    expect(await one('home')).toMatchObject({ project: null, member: true });
  });

  it('somebody else’s Personal project is not my Personal', async () => {
    mock.cards = [card('personal_asha', { personal: true })];
    mock.tasks = [mine('a', 'personal_asha')];
    expect((await list()).projects[0]).toMatchObject({ id: 'personal_asha', personal: false });
  });

  it('one project: loading until its tasks have answered, and only its own listeners', async () => {
    mock.cards = [card('kitchen'), card('garden')];
    mock.loaded = false;
    expect(await one('kitchen')).toMatchObject({ loading: true, project: { id: 'kitchen' } });
    expect(new Set(mock.asked.flat())).toEqual(new Set(['kitchen']));
    mock.tasks = [mine('a', 'kitchen')];
    expect(await one('kitchen')).toMatchObject({ loading: false, tasks: [{ id: 'a' }] });
  });
});
