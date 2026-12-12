import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { ListRow } from './list-row';

describe('ListRow', () => {
  it('keeps the value to half the row so a long value cannot crush the title', async () => {
    await render(
      <ListRow title="Default completion" value="Anyone completes" onPress={() => {}} />,
    );
    expect(screen.getByText('Default completion')).toBeOnTheScreen();
    expect(screen.getByText('Anyone completes')).toHaveStyle({
      maxWidth: '50%',
      flexShrink: 1,
      textAlign: 'right',
    });
  });

  it('reads title and value as one button', async () => {
    await render(<ListRow title="Appearance" value="System" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Appearance, System' })).toBeOnTheScreen();
  });
});
