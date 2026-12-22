import { deleteErrorKind, isDeleteConfirmed } from './delete-account';

describe('isDeleteConfirmed (KD-36)', () => {
  it('matches the word, ignoring case and surrounding spaces', () => {
    expect(isDeleteConfirmed('DELETE', 'DELETE')).toBe(true);
    expect(isDeleteConfirmed(' delete ', 'DELETE')).toBe(true);
    expect(isDeleteConfirmed('Löschen', 'LÖSCHEN')).toBe(true);
    expect(isDeleteConfirmed('Lo\u0308schen', 'LÖSCHEN')).toBe(true);
  });
  it('refuses anything else', () => {
    expect(isDeleteConfirmed('', 'DELETE')).toBe(false);
    expect(isDeleteConfirmed('DELET', 'DELETE')).toBe(false);
    expect(isDeleteConfirmed('DELETE ME', 'DELETE')).toBe(false);
    expect(isDeleteConfirmed('', '')).toBe(false);
  });
});

describe('deleteErrorKind', () => {
  it('tells offline, a partial deletion and other failures apart', () => {
    expect(deleteErrorKind({ code: 'functions/unavailable' })).toBe('offline');
    expect(deleteErrorKind({ code: 'deadline-exceeded' })).toBe('offline');
    expect(deleteErrorKind({ code: 'functions/internal', details: { code: 'partial' } })).toBe(
      'partial',
    );
    expect(deleteErrorKind(new Error('x'))).toBe('failed');
    expect(deleteErrorKind(null)).toBe('failed');
  });
});
