import { render, screen } from '@testing-library/react-native';
import { Folder } from 'lucide-react-native';
import * as React from 'react';

import { EmptyRow, EmptyScreen, EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('shows the title as a heading and the body', async () => {
    await render(
      <EmptyState icon={Folder} title="No projects yet" body="Projects will show up here." />,
    );
    expect(screen.getByRole('heading', { name: 'No projects yet' })).toBeOnTheScreen();
    expect(screen.getByText('Projects will show up here.')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renders the optional action as a button', async () => {
    await render(
      <EmptyState
        icon={Folder}
        title="Add your first task"
        body="Tasks you create show up here."
        action={{ label: 'Add your first task', onPress: () => {} }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Add your first task' })).toBeOnTheScreen();
  });
});

describe('EmptyRow', () => {
  it('shows one muted line and no heading or button', async () => {
    await render(<EmptyRow testID="empty" text="No changes yet." />);
    expect(screen.getByTestId('empty')).toHaveTextContent('No changes yet.');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('EmptyScreen', () => {
  it('fills the screen, so the content is centred, and scrolls when it does not fit', async () => {
    await render(
      <EmptyScreen
        testID="empty"
        icon={Folder}
        title="No tags yet"
        body="Tags help you group tasks."
        action={{ label: 'New tag', onPress: () => {} }}
      />,
    );
    expect(screen.getByRole('button', { name: 'New tag' })).toBeOnTheScreen();
    expect(screen.getByTestId('empty').props.className).toContain('flex-1');
    expect(screen.root?.type).toBe('RCTScrollView');
  });
});
