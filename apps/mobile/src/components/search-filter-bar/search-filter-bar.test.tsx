import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { SavedFilterList } from './saved-filter-list';
import { SearchField } from './search-field';
import { SearchFilterBar, searchFilterBarTestIDs } from './search-filter-bar';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;
const atFontScale = (fontScale: number) =>
  useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale });

const ids = searchFilterBarTestIDs('project');

/** className of the search field's box (walk up from the input to the rounded control). */
function fieldBox(inputTestID: string): string {
  let box = screen.getByTestId(inputTestID).parent;
  while (box && !String(box.props.className ?? '').includes('rounded-control')) box = box.parent;
  return String(box?.props.className);
}

function Bar(props: Partial<React.ComponentProps<typeof SearchFilterBar>>) {
  const [search, setSearch] = React.useState('');
  return (
    <SearchFilterBar
      search={search}
      onSearchChange={setSearch}
      placeholder="Search in this project"
      searchLabel="Search in project"
      onFilterPress={jest.fn()}
      onSortPress={jest.fn()}
      testIDs={ids}
      {...props}
    />
  );
}

describe('SearchFilterBar', () => {
  beforeEach(() => atFontScale(1));

  it('has a search box, a filter button and a sort button with labels', async () => {
    const onFilterPress = jest.fn();
    const onSortPress = jest.fn();
    await render(<Bar onFilterPress={onFilterPress} onSortPress={onSortPress} />);
    expect(screen.getByLabelText('Search in project')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Filter'));
    await fireEvent.press(screen.getByLabelText('Sort'));
    expect(onFilterPress).toHaveBeenCalled();
    expect(onSortPress).toHaveBeenCalled();
  });

  it('shows the filter count, a saved filter and the sort as on', async () => {
    await render(<Bar filterCount={2} activeSort="Due date" />);
    expect(screen.getByTestId(ids.filter)).toBeSelected();
    expect(screen.getByLabelText('Filter, 2 on')).toBeOnTheScreen();
    expect(screen.getByText('2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Sort, Due date')).toBeOnTheScreen();
    await render(<Bar activeSavedFilter="Urgent" />);
    expect(screen.getByLabelText('Filter, saved filter Urgent on')).toBeOnTheScreen();
  });

  it('clears the search and hides sort when not given', async () => {
    await render(<Bar onSortPress={undefined} />);
    expect(screen.queryByTestId(ids.sort)).toBeNull();
    await fireEvent.changeText(screen.getByTestId(ids.input), 'milk');
    await fireEvent.press(screen.getByTestId(ids.clear));
    expect(screen.getByTestId(ids.input)).toHaveProp('value', '');
    expect(screen.queryByTestId(ids.clear)).toBeNull();
  });

  it('keeps the search box full width at large text', async () => {
    atFontScale(2);
    await render(<Bar />);
    expect(fieldBox(ids.input)).toContain('w-full');
  });

  it('gives the three controls one style: card fill, radius 12, hairline (O5)', async () => {
    await render(<Bar />);
    const box = fieldBox(ids.input);
    for (const c of ['min-h-12', 'rounded-control', 'border-border', 'bg-card']) {
      expect(box).toContain(c);
    }
    expect(box).not.toContain('border-input');
    for (const id of [ids.filter, ids.sort]) {
      const cls = String(screen.getByTestId(id).props.className);
      for (const c of ['size-12', 'rounded-control', 'border-border', 'bg-card']) {
        expect(cls).toContain(c);
      }
    }
  });

  it('marks a filter or sort that is on with tint, primary edge and badge', async () => {
    await render(<Bar filterCount={3} />);
    const filter = String(screen.getByTestId(ids.filter).props.className);
    expect(filter).toContain('bg-primary-tint');
    expect(filter).toContain('border-primary');
    expect(String(screen.getByTestId(ids.sort).props.className)).toContain('bg-card');
    expect(screen.getByText('3')).toBeOnTheScreen();
  });
});

describe('SearchField', () => {
  beforeEach(() => atFontScale(1));

  function Field(props: Partial<React.ComponentProps<typeof SearchField>>) {
    const [value, setValue] = React.useState('');
    return (
      <SearchField
        testID="f.search"
        value={value}
        onChangeText={setValue}
        placeholder="Search names or numbers"
        {...props}
      />
    );
  }

  it('labels itself from the placeholder and clears', async () => {
    await render(<Field />);
    await fireEvent.changeText(screen.getByLabelText('Search names or numbers'), 'ami');
    await fireEvent.press(screen.getByTestId('f.search-clear'));
    expect(screen.getByTestId('f.search')).toHaveProp('value', '');
  });

  it('flips its fill on a sheet so it still stands out from the surface', async () => {
    await render(<Field surface="sheet" />);
    const box = fieldBox('f.search');
    expect(box).toContain('bg-background');
    expect(box).toContain('border-border');
  });

  it('grows the search icon with the text, up to 1.5x', async () => {
    atFontScale(2);
    await render(<Field />);
    // 20 x 1.5 (the cap) = 30; the clear button's icon is fixed and absent without text.
    expect(JSON.stringify(screen.toJSON())).toMatch(/"width":30\b/);
  });
});

describe('SavedFilterList', () => {
  const items = [
    { id: 'a', name: 'Urgent' },
    { id: 'b', name: 'Mine' },
  ];
  const handlers = () => ({
    onApply: jest.fn(),
    onClear: jest.fn(),
    onMove: jest.fn(),
    onOptions: jest.fn(),
  });

  beforeEach(() => atFontScale(1));

  it('applies a filter, and clears the selected one on a second tap (F-5e)', async () => {
    const h = handlers();
    await render(<SavedFilterList items={items} activeId="a" {...h} />);
    await fireEvent.press(screen.getByLabelText('Saved filter, Mine'));
    expect(h.onApply).toHaveBeenCalledWith('b');
    const on = screen.getByLabelText('Saved filter, Urgent');
    expect(on).toBeSelected();
    await fireEvent.press(on);
    expect(h.onClear).toHaveBeenCalledWith('a');
  });

  it('moves up and down, disabled at the ends, and opens options (F-5d)', async () => {
    const h = handlers();
    await render(<SavedFilterList items={items} activeId={null} {...h} />);
    expect(screen.getByLabelText('Move Urgent up')).toBeDisabled();
    expect(screen.getByLabelText('Move Mine down')).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Move Mine up'));
    expect(h.onMove).toHaveBeenCalledWith('b', 'up');
    await fireEvent.press(screen.getByLabelText('Options for Urgent'));
    expect(h.onOptions).toHaveBeenCalledWith('a');
  });

  it('renders nothing without saved filters', async () => {
    await render(<SavedFilterList items={[]} activeId={null} {...handlers()} />);
    expect(screen.queryByText('Saved filters')).toBeNull();
  });
});
