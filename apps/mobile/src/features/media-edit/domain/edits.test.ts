import {
  addStep,
  canRedo,
  canUndo,
  currentEdit,
  editKey,
  isEdited,
  NO_EDIT,
  NO_STEPS,
  redo,
  undo,
  type Edit,
} from './edits';
import { hasEdits, sessionReducer, startSession, type Session } from './session';

const half: Edit = { crop: { x: 0, y: 0, w: 0.5, h: 1 }, turns: 0 };
const turned: Edit = { ...half, turns: 1 };

describe('steps', () => {
  it('undoes and redoes one step at a time', () => {
    const steps = addStep(addStep(NO_STEPS, half), turned);
    expect(currentEdit(steps)).toMatchObject(turned);
    expect(currentEdit(undo(steps))).toMatchObject(half);
    expect(currentEdit(undo(undo(steps)))).toEqual(NO_EDIT);
    expect(canUndo(undo(undo(steps)))).toBe(false);
    expect(undo(undo(undo(steps)))).toMatchObject({ at: 0 });
    expect(currentEdit(redo(undo(steps)))).toMatchObject(turned);
    expect(redo(steps)).toBe(steps);
  });

  it('forgets what was undone once something else is done', () => {
    const steps = addStep(undo(addStep(addStep(NO_STEPS, half), turned)), { ...half, turns: 2 });
    expect(canRedo(steps)).toBe(false);
    expect(steps.list).toHaveLength(2);
    expect(currentEdit(steps).turns).toBe(2);
  });

  it('adds no step when nothing changed', () => {
    expect(addStep(NO_STEPS, NO_EDIT)).toBe(NO_STEPS);
    const steps = addStep(NO_STEPS, half);
    expect(addStep(steps, { ...half, crop: { ...half.crop, x: 0.0001 } })).toBe(steps);
  });

  it('counts a photo turned all the way round as unedited', () => {
    expect(isEdited(addStep(addStep(NO_STEPS, turned), NO_EDIT))).toBe(false);
    expect(isEdited(addStep(NO_STEPS, half))).toBe(true);
    expect(editKey(half)).not.toBe(editKey(turned));
  });
});

describe('the photos in the preview', () => {
  const photo = (name: string) => ({ uri: name, name, mime: 'image/jpeg', size: 1 });
  const names = (s: Session) => s.items.map((i) => i.photo.name);
  const three = startSession([photo('a'), photo('b'), photo('c')]);

  it('keeps the edits of each photo apart', () => {
    let s = sessionReducer(three, { type: 'go', index: 1 });
    s = sessionReducer(s, { type: 'edit', edit: half });
    expect(s.items.map((i) => isEdited(i.steps))).toEqual([false, true, false]);
    expect(hasEdits(s)).toBe(true);
    s = sessionReducer(s, { type: 'undo' });
    expect(hasEdits(s)).toBe(false);
    expect(hasEdits(sessionReducer(s, { type: 'redo' }))).toBe(true);
  });

  it('shows the next photo after one is removed, the last one at the end', () => {
    const middle = sessionReducer(three, { type: 'go', index: 1 });
    expect(sessionReducer(middle, { type: 'remove' })).toMatchObject({ index: 1 });
    expect(names(sessionReducer(middle, { type: 'remove' }))).toEqual(['a', 'c']);
    const last = sessionReducer(sessionReducer(three, { type: 'go', index: 9 }), {
      type: 'remove',
    });
    expect(last.index).toBe(1);
  });

  it('adds photos up to the limit, never reuses an id, and shows the first new one', () => {
    const two = sessionReducer(three, { type: 'remove' });
    const s = sessionReducer(two, {
      type: 'add',
      photos: [photo('d'), photo('e'), photo('f')],
      room: 4,
    });
    expect(names(s)).toEqual(['b', 'c', 'd', 'e']);
    expect(s.index).toBe(2);
    expect(new Set(s.items.map((i) => i.id)).size).toBe(4);
    expect(sessionReducer(s, { type: 'add', photos: [photo('g')], room: 4 })).toBe(s);
  });
});
