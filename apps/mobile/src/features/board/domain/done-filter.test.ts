import {
  completionCategories,
  completionChoice,
  doneChoiceSelected,
  doneFilterLabel,
} from './done-filter';

describe('Completion filter (D5, KD-10.7)', () => {
  it('maps Not done to Not started + In progress, and All to every category', () => {
    expect(completionCategories('not_done')).toEqual(['open', 'in_progress']);
    expect(completionCategories('done')).toEqual(['done']);
    expect(completionCategories('all')).toEqual(['open', 'in_progress', 'done']);
  });

  it('checks the row the categories stand for', () => {
    expect(completionChoice(['open', 'in_progress', 'done'])).toBe('all');
    expect(completionChoice(['open', 'in_progress'])).toBe('not_done');
    expect(completionChoice(['done'])).toBe('done');
  });

  it('treats an old partial filter (one not-done type) as Not done selected', () => {
    expect(doneChoiceSelected(['in_progress'], 'not_done')).toBe(true);
    expect(doneChoiceSelected(['in_progress'], 'done')).toBe(false);
    expect(completionChoice(['in_progress'])).toBe('not_done');
    expect(completionChoice(['in_progress', 'done'])).toBe('all');
  });

  it('labels the saved-filter summary', () => {
    expect(doneFilterLabel(['open', 'in_progress', 'done'])).toBeNull();
    expect(doneFilterLabel(['done'])).toBe('Done');
    expect(doneFilterLabel(['open', 'in_progress'])).toBe('Not done');
    expect(doneFilterLabel(['open'])).toBe('Not done');
  });
});
