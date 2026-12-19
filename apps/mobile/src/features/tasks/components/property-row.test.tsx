import { render, screen } from '@testing-library/react-native';
import { Calendar } from 'lucide-react-native';
import * as React from 'react';

import { Text } from '@/components/ui/text';

import { PropertyRow, ROW_HAIRLINE_TEST_ID, RowHairline } from './property-row';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;
const atFontScale = (fontScale: number) =>
  useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale });

const row = (last?: boolean) => (
  <PropertyRow
    icon={Calendar}
    label="Due date"
    accessibilityLabel="Due date: none"
    onPress={() => {}}
    last={last}
  >
    <Text>Add</Text>
  </PropertyRow>
);

describe('PropertyRow (KD-10.11)', () => {
  it('draws the inset hairline under a row that is not last, from the text column', async () => {
    atFontScale(1);
    await render(row());
    const line = screen.getByTestId(ROW_HAIRLINE_TEST_ID, { includeHiddenElements: true });
    // 16 padding + 20 icon + 12 gap: the hairline starts under the label, not under the icon.
    expect(line).toHaveStyle({ left: 48, bottom: 0, right: 0 });
  });

  it('draws no hairline under the last row of the group', async () => {
    atFontScale(1);
    await render(row(true));
    expect(screen.queryByTestId(ROW_HAIRLINE_TEST_ID, { includeHiddenElements: true })).toBeNull();
  });

  it('moves the hairline with the icon as the text grows', async () => {
    atFontScale(2);
    await render(row());
    // The 20 icon grows to 30 (capped at 1.5x), so the text column starts at 58.
    expect(screen.getByTestId(ROW_HAIRLINE_TEST_ID, { includeHiddenElements: true })).toHaveStyle({
      left: 58,
    });
  });

  it('takes a fixed inset for the 48 circle and checkbox columns, and can sit on top', async () => {
    atFontScale(2);
    await render(<RowHairline inset={48} top />);
    expect(screen.getByTestId(ROW_HAIRLINE_TEST_ID, { includeHiddenElements: true })).toHaveStyle({
      left: 48,
      top: 0,
    });
  });
});
