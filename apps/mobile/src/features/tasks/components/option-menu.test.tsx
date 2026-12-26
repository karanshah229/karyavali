import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { resetSheetQueue } from '@/components/ui/sheet-queue';

import { OptionMenu, type MenuHandle } from './option-menu';

async function open(options: { key: string; label: string; checked?: boolean }[]) {
  const ref = React.createRef<MenuHandle>();
  const onSelect = jest.fn();
  await render(<OptionMenu ref={ref} title="Menu" sections={[{ options }]} onSelect={onSelect} />);
  await act(async () => ref.current?.present());
  return onSelect;
}

describe('OptionMenu (KD-92)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetSheetQueue();
  });
  afterEach(() => jest.useRealTimers());

  it('applies a value at once, while the menu still closes', async () => {
    const onSelect = await open([
      { key: 'high', label: 'High', checked: false },
      { key: 'none', label: 'None', checked: true },
    ]);
    await fireEvent.press(screen.getByText('High'));
    expect(onSelect).toHaveBeenCalledWith('high');
  });

  it('waits for the close before an action, which may open a dialog', async () => {
    const onSelect = await open([{ key: 'delete', label: 'Delete' }]);
    await fireEvent.press(screen.getByText('Delete'));
    expect(onSelect).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(2000));
    expect(onSelect).toHaveBeenCalledWith('delete');
  });
});
