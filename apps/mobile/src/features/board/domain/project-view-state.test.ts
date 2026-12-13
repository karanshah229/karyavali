import { toProjectDoc } from '@/data/mappers';

import { projectViewState } from './project-view-state';

const pendingProject = toProjectDoc(
  'ul9Ql7ct49lAvVhxt51c',
  { name: 'Home pacxq', key: 'HP', memberIds: ['me'] },
  { pending: true, fromCache: true },
);

describe('J3 project view state (create project, then open it)', () => {
  it('shows the project from the list while its document listener is still loading', () => {
    const state = projectViewState({ data: null, loading: true }, pendingProject);
    expect(state).toEqual({ kind: 'ready', project: pendingProject });
  });

  it('prefers the document once it arrives', () => {
    const fresh = toProjectDoc('ul9Ql7ct49lAvVhxt51c', { name: 'Renamed', key: 'HP' });
    expect(projectViewState({ data: fresh, loading: false }, pendingProject)).toEqual({
      kind: 'ready',
      project: fresh,
    });
  });

  it('is loading only when neither source has it yet', () => {
    expect(projectViewState({ data: null, loading: true }, null)).toEqual({ kind: 'loading' });
  });

  it('is stalled, not unavailable, when the document listener has had no answer yet', () => {
    expect(
      projectViewState({ data: null, loading: false, missing: false, error: 'timeout' }, null),
    ).toEqual({ kind: 'stalled' });
    expect(
      projectViewState(
        { data: null, loading: false, missing: false, error: 'timeout' },
        pendingProject,
      ),
    ).toEqual({ kind: 'ready', project: pendingProject });
  });

  it('is unavailable only after the document listener finished with no project anywhere', () => {
    expect(projectViewState({ data: null, loading: false }, undefined)).toEqual({
      kind: 'unavailable',
    });
  });
});
