import { doneChoiceSelected, doneFilterLabel, toggleDoneChoice } from './done-filter';

describe('Completion filter (D5)', () => {
  it('maps Not done to Not started + In progress', () => {
    expect(toggleDoneChoice(['open', 'in_progress', 'done'], 'not_done')).toEqual(['done']);
    expect(toggleDoneChoice(['done'], 'not_done')).toEqual(['done', 'open', 'in_progress']);
    expect(toggleDoneChoice(['open', 'in_progress', 'done'], 'done')).toEqual([
      'open',
      'in_progress',
    ]);
  });

  it('never filters out everything', () => {
    expect(toggleDoneChoice(['done'], 'done')).toBeNull();
    expect(toggleDoneChoice(['in_progress'], 'not_done')).toBeNull();
  });

  it('treats an old partial filter (one not-done type) as Not done selected', () => {
    expect(doneChoiceSelected(['in_progress'], 'not_done')).toBe(true);
    expect(doneChoiceSelected(['in_progress'], 'done')).toBe(false);
    expect(toggleDoneChoice(['in_progress', 'done'], 'not_done')).toEqual(['done']);
  });

  it('labels the saved-filter summary', () => {
    expect(doneFilterLabel(['open', 'in_progress', 'done'])).toBeNull();
    expect(doneFilterLabel(['done'])).toBe('Done');
    expect(doneFilterLabel(['open', 'in_progress'])).toBe('Not done');
    expect(doneFilterLabel(['open'])).toBe('Not done');
  });
});
