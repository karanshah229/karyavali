import { render, screen } from '@testing-library/react-native';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { IntroShellCover } from './intro-shell-cover';
import { useIntroStore } from '../stores/intro';

beforeEach(() => {
  useAuthStore.setState({ pid: 'p1' });
  useIntroStore.setState({ pendingFor: null, seen: [] });
});

describe('IntroShellCover (D18: no flash of My Tasks before the intro)', () => {
  it('covers the tabs while a new sign-up still has the intro to see', async () => {
    useIntroStore.getState().markNewSignUp('p1');
    await render(<IntroShellCover />);
    expect(
      screen.getByTestId(TestIds.tabs.introCover, { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('is gone once the intro is finished or skipped', async () => {
    useIntroStore.getState().markNewSignUp('p1');
    useIntroStore.getState().finish('p1');
    await render(<IntroShellCover />);
    expect(
      screen.queryByTestId(TestIds.tabs.introCover, { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('never shows for an existing user (or a replay from Settings)', async () => {
    await render(<IntroShellCover />);
    expect(
      screen.queryByTestId(TestIds.tabs.introCover, { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('ignores an intro pending for someone else on this phone', async () => {
    useIntroStore.getState().markNewSignUp('p2');
    await render(<IntroShellCover />);
    expect(
      screen.queryByTestId(TestIds.tabs.introCover, { includeHiddenElements: true }),
    ).toBeNull();
  });
});
