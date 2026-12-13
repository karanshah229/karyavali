import type { FieldDef } from '@karyavali/shared';

import {
  draftDirty,
  draftErrors,
  draftValid,
  fieldDisplay,
  fieldRowLabel,
  fieldTypeLabel,
  initialDraft,
  liveFields,
  numberForEditing,
  readFieldInput,
  removedOptions,
  todayKeys,
  toPlainNumber,
  ymdToMs,
} from './field-format';

// Dates and numbers follow the phone's region (D16); pin it so expectations are stable.
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const def = (patch: Partial<FieldDef<unknown>>): FieldDef<unknown> => ({
  name: 'Cost',
  type: 'number',
  options: [],
  order: 'a0',
  createdAt: null,
  deletedAt: null,
  ...patch,
});

const room = def({
  name: 'Room',
  type: 'select',
  options: [
    { id: 'o1', name: 'Kitchen' },
    { id: 'o2', name: 'Bath' },
  ],
});

describe('field input parsing (12B.5)', () => {
  it('reads numbers typed in the phone format', () => {
    expect(toPlainNumber('1,250.5', '.')).toBe('1250.5');
    expect(toPlainNumber('1.250,5', ',')).toBe('1250.5');
    expect(readFieldInput(def({}), '1,250.5', '.')).toEqual({ ok: true, value: 1250.5 });
    expect(readFieldInput(def({}), '1.250,75', ',')).toEqual({ ok: true, value: 1250.75 });
  });

  it('rounds to 4 decimals and refuses words', () => {
    expect(readFieldInput(def({}), '3.141592', '.')).toEqual({ ok: true, value: 3.1416 });
    expect(readFieldInput(def({}), 'abc', '.')).toEqual({ ok: false, error: 'Enter a number.' });
    expect(readFieldInput(def({}), '12a', '.')).toEqual({ ok: false, error: 'Enter a number.' });
  });

  it('treats an empty value as clear', () => {
    expect(readFieldInput(def({}), '', '.')).toEqual({ ok: true, value: null });
    expect(readFieldInput(def({ type: 'text' }), '   ', '.')).toEqual({ ok: true, value: null });
  });

  it('keeps text on one line', () => {
    expect(readFieldInput(def({ type: 'text' }), ' A-12\nB ', '.')).toEqual({
      ok: true,
      value: 'A-12 B',
    });
  });

  it('puts the number back in the phone format for editing', () => {
    expect(numberForEditing(1250.5, ',')).toBe('1250,5');
    expect(numberForEditing(1250.5, '.')).toBe('1250.5');
  });
});

describe('field display', () => {
  it('formats values for the reader', () => {
    expect(fieldDisplay(def({ type: 'yesno' }), undefined)).toBe('No');
    expect(fieldDisplay(def({ type: 'yesno' }), true)).toBe('Yes');
    expect(fieldDisplay(room, 'o2')).toBe('Bath');
    expect(fieldDisplay(room, 'gone')).toBeNull();
    expect(fieldDisplay(def({ type: 'date' }), '2026-12-05')).toBe('Sat 5 Dec');
    expect(fieldDisplay(def({ type: 'date' }), '2026-12-05', { short: true })).toBe('5 Dec');
    expect(fieldDisplay(def({}), undefined)).toBeNull();
  });

  it('labels rows for screen readers', () => {
    expect(fieldRowLabel('Room', room, undefined)).toBe('Room, empty');
    expect(fieldRowLabel('Paid', def({ type: 'yesno' }), true)).toBe('Paid, on');
  });

  it('labels types in J18', () => {
    expect(fieldTypeLabel(room)).toBe('Select · 2 options');
    expect(fieldTypeLabel(def({ type: 'yesno' }))).toBe('Yes or no');
  });

  it('lists live fields in order', () => {
    const defs = {
      b: def({ name: 'B', order: 'a2' }),
      a: def({ name: 'A', order: 'a1' }),
      x: def({ name: 'X', order: 'a0', deletedAt: 1 }),
    };
    expect(liveFields(defs).map((f) => f.id)).toEqual(['a', 'b']);
  });

  it('reads a calendar day at local noon', () => {
    const ms = ymdToMs('2026-03-04') as number;
    expect(new Date(ms).getDate()).toBe(4);
    expect(new Date(ms).getHours()).toBe(12);
    expect(ymdToMs('nope')).toBeNull();
  });

  it('gives today and the end of the week as day keys', () => {
    const now = new Date(2026, 11, 5, 9).getTime();
    expect(todayKeys(now)).toEqual({ todayKey: '2026-12-05', weekEndKey: '2026-12-11' });
  });
});

describe('J19 draft', () => {
  const defs = { f1: room };

  it('needs a name and a type', () => {
    const d = initialDraft();
    expect(draftValid(d, defs)).toBe(false);
    expect(draftErrors(d, defs).name).toBe('Give the field a name.');
    expect(draftValid({ ...d, name: 'Cost', type: 'number' }, defs)).toBe(true);
  });

  it('refuses duplicate and built-in names', () => {
    expect(draftErrors({ name: 'room', type: 'text', options: [] }, defs).name).toBe(
      'There\'s already a field called "room".',
    );
    expect(draftErrors({ name: 'Due date', type: 'text', options: [] }, defs).name).toBe(
      'Karyavali already uses "Due date". Try another name.',
    );
    // Its own name is fine when editing.
    expect(draftErrors(initialDraft(room), defs, 'f1').name).toBeNull();
  });

  it('checks Select options', () => {
    const base = { name: 'Size', type: 'select' as const };
    expect(draftErrors({ ...base, options: [] }, defs).options).toBe('Add at least one option.');
    expect(draftErrors({ ...base, options: [{ id: 'a', name: ' ' }] }, defs).options).toBe(
      'Each option needs a name.',
    );
    expect(
      draftErrors(
        {
          ...base,
          options: [
            { id: 'a', name: 'S' },
            { id: 'b', name: 's' },
          ],
        },
        defs,
      ).options,
    ).toBe('"s" is already in the list.');
  });

  it('knows what changed and which options go', () => {
    const d = initialDraft(room);
    expect(draftDirty(d, room)).toBe(false);
    const edited = { ...d, options: [d.options[0] as { id: string; name: string }] };
    expect(draftDirty(edited, room)).toBe(true);
    expect(removedOptions(room, edited).map((o) => o.id)).toEqual(['o2']);
  });
});
