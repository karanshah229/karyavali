import { resolveDefaultProject } from './default-project';
import { makeProject } from '../__fixtures__/tasks';

type Input = Parameters<typeof resolveDefaultProject>[0];

const home = makeProject();
const resolve = (over: Partial<Input> = {}) =>
  resolveDefaultProject({
    prefsLoading: false,
    chosenId: 'home',
    projects: { data: [home], loading: false, error: null, answered: true },
    role: { canAdd: true, loading: false },
    online: true,
    gaveUp: false,
    ...over,
  });
const personal = { id: null, loading: false };
const waiting = { id: null, loading: true };
const without = (over: Partial<Input['projects']> = {}) => ({
  data: [],
  loading: false,
  error: null,
  ...over,
});

describe('resolveDefaultProject (KD-101)', () => {
  it('is the chosen project, or Personal when none is chosen', () => {
    expect(resolve()).toEqual({ id: 'home', loading: false });
    expect(resolve({ chosenId: null })).toEqual(personal);
  });

  it('is Personal when the project is archived, gone or left, or tasks cannot be added', () => {
    const archived = { ...home, archived: true };
    expect(resolve({ projects: { data: [archived], loading: false, error: null } })).toEqual(
      personal,
    );
    expect(resolve({ projects: without({ answered: true }) })).toEqual(personal);
    expect(resolve({ role: { canAdd: false, loading: false } })).toEqual(personal);
  });

  it('waits for the setting, the project and the role', () => {
    expect(resolve({ prefsLoading: true })).toEqual(waiting);
    expect(resolve({ projects: without({ loading: true }) })).toEqual(waiting);
    // Not among the projects stored here, and the server has not answered yet.
    expect(resolve({ projects: without() })).toEqual(waiting);
    expect(resolve({ role: { canAdd: false, loading: true } })).toEqual(waiting);
  });

  it('does not wait for a server that cannot answer', () => {
    expect(resolve({ projects: without(), online: false })).toEqual(personal);
    expect(resolve({ projects: without({ error: 'unavailable' }) })).toEqual(personal);
    expect(resolve({ prefsLoading: true, gaveUp: true })).toEqual(personal);
    expect(resolve({ projects: without(), gaveUp: true })).toEqual(personal);
  });

  it('works offline with what is stored here', () => {
    const projects = { data: [home], loading: false, error: null };
    expect(resolve({ projects, online: false })).toEqual({ id: 'home', loading: false });
  });
});
