import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { DEFAULT_FILTERS, type BoardFilters } from '@/data/board';

import { FilterSheet } from './filter-sheet';

jest.mock('@/data', () => jest.requireActual('@/data/board'));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));

const onChange = jest.fn();
const show = (over: Partial<BoardFilters> = {}, approval?: boolean) =>
  render(
    <FilterSheet
      open
      onClose={jest.fn()}
      filters={{ ...DEFAULT_FILTERS, ...over }}
      onChange={onChange}
      onReset={jest.fn()}
      count={2}
      tags={{}}
      approval={approval}
    />,
  );
const waiting = TestIds.filters.approval('waiting');

beforeEach(() => onChange.mockClear());

describe('Approval in the filter (KD-91)', () => {
  it('is there when a task here has an approver, and can be chosen', async () => {
    await show({}, true);
    expect(screen.getByTestId(TestIds.filters.approval('all'))).toBeChecked();
    expect(screen.getByTestId(waiting)).not.toBeChecked();
    await fireEvent.press(screen.getByTestId(waiting));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, waitingForApproval: true });
  });

  it('is not there without an approver, unless it is on and has to be switched off', async () => {
    const view = await show();
    expect(screen.queryByTestId(waiting)).toBeNull();
    await view.unmount();
    await show({ waitingForApproval: true });
    expect(screen.getByTestId(waiting)).toBeChecked();
    await fireEvent.press(screen.getByTestId(TestIds.filters.approval('all')));
    expect(onChange).toHaveBeenCalledWith(DEFAULT_FILTERS);
  });
});
