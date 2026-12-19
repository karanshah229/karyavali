import { render, screen } from '@testing-library/react-native';
import { Folder } from 'lucide-react-native';
import * as React from 'react';

import { IconTile } from './icon-tile';

describe('IconTile', () => {
  it('is one shape: control radius, primary tint, hidden from screen readers', async () => {
    await render(<IconTile testID="tile" icon={Folder} />);
    const tile = screen.getByTestId('tile', { includeHiddenElements: true });
    expect(tile.props.className).toContain('rounded-control');
    expect(tile.props.className).toContain('bg-primary-tint');
    expect(tile.props.className).toContain('size-14');
    expect(tile.props.accessibilityElementsHidden).toBe(true);
  });

  it('has a 40 size for rows', async () => {
    await render(<IconTile testID="tile" icon={Folder} size="md" />);
    expect(screen.getByTestId('tile', { includeHiddenElements: true }).props.className).toContain(
      'size-10',
    );
  });
});
