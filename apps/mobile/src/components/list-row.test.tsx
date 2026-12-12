import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { ListRow } from './list-row';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

// The module react-native's useWindowDimensions comes from (spying on the barrel export does not
// reach components that import it).
const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;
const atFontScale = (fontScale: number) =>
  useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale });

describe('ListRow', () => {
  it('keeps the value to half the row so a long value cannot crush the title', async () => {
    atFontScale(1);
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

  it('puts the value under the title at large text', async () => {
    atFontScale(2);
    await render(
      <ListRow title="Default completion" value="Anyone completes" onPress={() => {}} />,
    );
    const value = screen.getByText('Anyone completes');
    expect(value).not.toHaveStyle({ maxWidth: '50%' });
    // Same column as the title.
    expect(value.parent?.parent).toBe(screen.getByText('Default completion').parent?.parent);
  });

  it('reads title and value as one button', async () => {
    atFontScale(1);
    await render(<ListRow title="Appearance" value="System" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Appearance, System' })).toBeOnTheScreen();
  });
});
