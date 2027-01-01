import { cropReducer, croppedEdit, currentLook, startCrop, type CropAction } from './crop-session';
import { NO_EDIT, sameEdit, type Edit } from './edits';

const run = (edit: Edit, ...actions: CropAction[]) =>
  actions.reduce(cropReducer, startCrop({ aspect: 4 / 3, edit }));

it('changes nothing until something is done', () => {
  expect(sameEdit(croppedEdit(run(NO_EDIT)), NO_EDIT)).toBe(true);
  expect(
    sameEdit(
      croppedEdit(
        run(NO_EDIT, { type: 'grab', part: 'inside', at: { x: 0.5, y: 0.5 } }, { type: 'drop' }),
      ),
      NO_EDIT,
    ),
  ).toBe(true);
});

it('follows a drag and makes one step of it', () => {
  const s = run(
    NO_EDIT,
    { type: 'grab', part: 'topLeft', at: { x: 0.5, y: 0.5 } },
    { type: 'drag', at: { x: 0.6, y: 0.6 } },
    { type: 'drag', at: { x: 0.75, y: 1 } },
  );
  expect(currentLook(s).rect).toMatchObject({ x: 0.25, y: 0.5, w: 0.75, h: 0.5 });
  expect(s.looks).toHaveLength(1);
  const dropped = cropReducer(s, { type: 'drop' });
  expect(dropped.looks).toHaveLength(2);
  expect(sameEdit(croppedEdit(cropReducer(dropped, { type: 'undo' })), NO_EDIT)).toBe(true);
});

it('keeps the same part of the photo when it is turned', () => {
  const edit: Edit = { crop: { x: 0, y: 0, w: 0.5, h: 0.25 }, turns: 0 };
  const turned = run(edit, { type: 'turn' });
  expect(sameEdit(croppedEdit(turned), { crop: edit.crop, turns: 1 })).toBe(true);
  expect(currentLook(turned).rect.x).toBeCloseTo(0.75);
  const around = run(edit, { type: 'turn' }, { type: 'turn' }, { type: 'turn' }, { type: 'turn' });
  expect(sameEdit(croppedEdit(around), edit)).toBe(true);
});

it('opens again where it was left', () => {
  const done = croppedEdit(
    run(NO_EDIT, { type: 'turn' }, { type: 'side', side: 'left', direction: 1 }),
  );
  expect(sameEdit(croppedEdit(run(done)), done)).toBe(true);
  // The left side on screen was the bottom of the photo.
  expect(done.crop).toMatchObject({ x: 0, y: 0, w: 1 });
  expect(done.crop.h).toBeCloseTo(0.95);
});

it('a square stays square while a corner is dragged, and one side makes it free', () => {
  const square = run(
    NO_EDIT,
    { type: 'shape', shape: 'square' },
    { type: 'arrow', dx: -2, dy: 0, resize: true },
  );
  const { rect } = currentLook(square);
  expect((rect.w * (4 / 3)) / rect.h).toBeCloseTo(1);
  expect(rect.w).toBeLessThan(0.75);
  const free = cropReducer(square, { type: 'side', side: 'top', direction: 1 });
  expect(currentLook(free).shape).toBe('free');
});

it('does not undo past the start', () => {
  const s = run(NO_EDIT, { type: 'undo' }, { type: 'undo' });
  expect(s.looks).toHaveLength(1);
});
