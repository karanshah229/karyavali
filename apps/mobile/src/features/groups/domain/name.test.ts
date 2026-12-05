import { nameOnBlur } from './name';

describe('P10 name field', () => {
  it('saves a changed name, restores an empty one', () => {
    expect(nameOnBlur(' Flatmates ', 'Family')).toEqual({ save: 'Flatmates', restore: false });
    expect(nameOnBlur('Family', 'Family')).toEqual({ save: null, restore: false });
    expect(nameOnBlur('   ', 'Family')).toEqual({ save: null, restore: true });
  });
});
