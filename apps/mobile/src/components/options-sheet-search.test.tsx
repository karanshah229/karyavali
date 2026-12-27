import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { offsetIn, SheetSearchFocus, type Measurable } from './options-sheet-search';
import { SearchField } from './search-filter-bar/search-field';

const at = (y: number): Measurable => ({ measureInWindow: (done) => done(0, y, 100, 40) });

describe('search box in a Filter sheet (KD-90)', () => {
  it('measures from the start of the content, also when that is scrolled away', () => {
    const y = jest.fn();
    offsetIn(at(300), at(520), y);
    offsetIn(at(-150), at(70), y);
    expect(y.mock.calls).toEqual([[220], [220]]);
  });

  it('tells the sheet when the box gets and loses focus', async () => {
    const focused = jest.fn();
    const box = at(1);
    function Box() {
      const tell = React.use(SheetSearchFocus);
      return (
        <SearchField
          testID="box"
          value=""
          onChangeText={() => undefined}
          placeholder="Search"
          onFocus={() => tell(box)}
          onBlur={() => tell(null)}
        />
      );
    }
    await render(
      <SheetSearchFocus value={focused}>
        <Box />
      </SheetSearchFocus>,
    );
    await fireEvent(screen.getByTestId('box'), 'focus');
    await fireEvent(screen.getByTestId('box'), 'blur');
    expect(focused.mock.calls).toEqual([[box], [null]]);
  });
});
