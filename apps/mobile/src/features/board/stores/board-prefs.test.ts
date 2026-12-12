import { act, renderHook } from '@testing-library/react-native';

import { migrateBoardPrefs, useBoardPrefs, useProjectPrefs } from './board-prefs';

describe('project view default (F-5a)', () => {
  beforeEach(async () => {
    await act(async () => useBoardPrefs.getState().reset());
  });

  it('opens a project in List until the user picks a view', async () => {
    const { result } = await renderHook(() => useProjectPrefs('p1'));
    expect(result.current.view).toBe('list');
    // Touching filters or sections does not store a view.
    await act(async () => useBoardPrefs.getState().toggleSection('p1', 'todo', true));
    expect(useBoardPrefs.getState().byProject.p1?.view).toBeUndefined();
    expect(result.current.view).toBe('list');
  });

  it('keeps the view the user picked', async () => {
    await act(async () => useBoardPrefs.getState().setView('p1', 'board'));
    const { result } = await renderHook(() => useProjectPrefs('p1'));
    expect(result.current.view).toBe('board');
  });

  it('migrates v1: the old default Board is dropped, other picked views stay', () => {
    const v1 = {
      byProject: {
        a: { view: 'board', filters: {}, collapsed: [], touched: [] },
        b: { view: 'calendar', filters: {}, collapsed: [], touched: [] },
      },
    };
    const v2 = migrateBoardPrefs(v1, 1) as typeof v1;
    expect(v2.byProject.a).not.toHaveProperty('view');
    expect(v2.byProject.b.view).toBe('calendar');
    expect(migrateBoardPrefs(v1, 2)).toBe(v1);
  });
});
