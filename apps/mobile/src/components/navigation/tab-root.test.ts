import { resetTabToRoot, tabRootReset, tabRootScreen } from './tab-root';

/** A complete stack state, as the navigation tree holds it once the stack has rendered. */
function stack(key: string, routeNames: string[], routes: string[]) {
  return {
    key,
    routeKeySeq: routes.length,
    index: routes.length - 1,
    routeNames,
    type: 'stack',
    stale: false as const,
    routes: routes.map((name, i) => ({ key: `${name}-${i}`, name })),
  };
}

const PROJECT_SCREENS = ['projects', 'project/[projectId]/index', 'project/[projectId]/settings'];

/** The tab navigator's state, with the Projects tab's stack as given. */
function tabs(projects: ReturnType<typeof stack> | undefined) {
  return {
    key: 'tabs-1',
    routeKeySeq: 2,
    index: 1,
    routeNames: ['(my-tasks)', '(projects)'],
    stale: false as const,
    routes: [
      { key: 'my-tasks', name: '(my-tasks)', state: stack('s-my', ['index'], ['index']) },
      { key: 'projects', name: '(projects)', state: projects },
    ],
  };
}

describe('tabRootScreen', () => {
  it('names the first screen of each tab, with or without the group brackets', () => {
    expect(tabRootScreen('(projects)')).toBe('projects');
    expect(tabRootScreen('projects')).toBe('projects');
    expect(tabRootScreen('my-tasks')).toBe('index');
    expect(tabRootScreen('(settings)')).toBe('profile/index');
    expect(tabRootScreen('(search)')).toBe('search');
    expect(tabRootScreen('inbox')).toBe('inbox');
    expect(tabRootScreen('elsewhere')).toBeNull();
  });
});

describe('tabRootReset (KD-31)', () => {
  it('resets a Projects stack that starts at a project (opened from task detail) to the list', () => {
    const projects = stack('s-proj', PROJECT_SCREENS, ['project/[projectId]/index']);
    expect(tabRootReset(tabs(projects), 'projects')).toEqual({
      type: 'RESET',
      target: 's-proj',
      payload: {
        key: 's-proj',
        routeKeySeq: 1,
        routeNames: PROJECT_SCREENS,
        type: 'stack',
        stale: false,
        index: 0,
        routes: [{ name: 'projects' }],
      },
    });
  });

  it('also when project settings is open over that project', () => {
    const projects = stack('s-proj', PROJECT_SCREENS, [
      'project/[projectId]/index',
      'project/[projectId]/settings',
    ]);
    expect(tabRootReset(tabs(projects), '(projects)')?.payload).toMatchObject({
      index: 0,
      routes: [{ name: 'projects' }],
    });
  });

  it('leaves a stack with the list underneath to its own pop to the top', () => {
    const projects = stack('s-proj', PROJECT_SCREENS, ['projects', 'project/[projectId]/index']);
    expect(tabRootReset(tabs(projects), 'projects')).toBeNull();
  });

  it('does nothing on the list itself, an unknown tab or a stack that has not rendered', () => {
    expect(tabRootReset(tabs(stack('s-proj', PROJECT_SCREENS, ['projects'])), 'projects')).toBe(
      null,
    );
    expect(tabRootReset(tabs(undefined), 'projects')).toBeNull();
    expect(tabRootReset(undefined, 'projects')).toBeNull();
    expect(tabRootReset(tabs(undefined), 'elsewhere')).toBeNull();
  });
});

describe('resetTabToRoot', () => {
  it('dispatches the reset to the tab navigator and says so', () => {
    const dispatch = jest.fn();
    const projects = stack('s-proj', PROJECT_SCREENS, ['project/[projectId]/index']);
    expect(resetTabToRoot({ getState: () => tabs(projects), dispatch }, '(projects)')).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ target: 's-proj' }));
  });

  it('does not dispatch when the stack pops to the top on its own', () => {
    const dispatch = jest.fn();
    const projects = stack('s-proj', PROJECT_SCREENS, ['projects', 'project/[projectId]/index']);
    expect(resetTabToRoot({ getState: () => tabs(projects), dispatch }, 'projects')).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
