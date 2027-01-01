import { addStep, currentEdit, NO_EDIT, NO_STEPS, redo, undo, type Turns } from './edits';
import { LINE_HEIGHT, textWidth, tidyText, wrapText } from './mark-text';
import { endDrag, inkAt, markAt, moveDrag, startDrag } from './marking';
import {
  boundsOf,
  dragHandle,
  handlesOf,
  isShown,
  markInMiddle,
  moveMark,
  moveTip,
  replaceMark,
  resizeMark,
  restyle,
  textBlock,
  textMark,
  turnArrow,
  type Look,
  type Mark,
} from './marks';
import { fromPixels, longSide, rectToPixels, toPixels, type Place } from './place';
import { shapesOf, smoothPath } from './shapes';

const look: Look = { ink: 'red', width: 'medium' };
const whole = { x: 0, y: 0, w: 1, h: 1 };
const screen: Place = { crop: whole, turns: 0, width: 400, height: 300 };
const block: Mark = { id: 1, kind: 'hide', rect: { x: 0.25, y: 0.5, w: 0.25, h: 0.1 } };
const arrow: Mark = {
  id: 2,
  kind: 'arrow',
  from: { x: 0.25, y: 0.5 },
  to: { x: 0.5, y: 0.5 },
  ink: 'red',
  width: 'medium',
  thick: 0.015,
};
const box: Mark = {
  id: 3,
  kind: 'box',
  rect: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
  ink: 'blue',
  width: 'thin',
  thick: 0.01,
};
const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x);
  expect(p.y).toBeCloseTo(y);
};

describe('where a mark is', () => {
  it('goes to pixels and back, whatever is cropped and turned', () => {
    const crop = { x: 0.2, y: 0.1, w: 0.5, h: 0.6 };
    for (const turns of [0, 1, 2, 3] as Turns[]) {
      const place = { crop, turns, width: 320, height: 200 };
      const p = { x: 0.33, y: 0.44 };
      near(fromPixels(toPixels(p, place), place), p.x, p.y);
      // The corner of the crop that is on top left now.
      const corner = [
        { x: 0.2, y: 0.1 },
        { x: 0.2, y: 0.7 },
        { x: 0.7, y: 0.7 },
        { x: 0.7, y: 0.1 },
      ][turns]!;
      near(toPixels(corner, place), 0, 0);
    }
  });

  it('stays on the same spot of the photo after a crop and a quarter turn', () => {
    // 400 x 300 whole; the right half, turned: 300 x 200.
    const place: Place = {
      crop: { x: 0.5, y: 0, w: 0.5, h: 1 },
      turns: 1,
      width: 300,
      height: 200,
    };
    // 75% across and 10% down the photo is the middle of that half, near its top: now on the right.
    near(toPixels({ x: 0.75, y: 0.1 }, place), 270, 100);
    expect(longSide(place)).toBeCloseTo(400);
  });

  it('is as large on the screen as in the file', () => {
    const file = { ...screen, width: 1600, height: 1200 };
    const [small, large] = [shapesOf([arrow], screen), shapesOf([arrow], file)];
    expect(small[1]).toMatchObject({ kind: 'line', width: 6 });
    expect(large[1]).toMatchObject({ kind: 'line', width: 24 });
  });

  it('covers every pixel it touches, whole, and a little more', () => {
    const place: Place = { ...screen, width: 1333, height: 1000 };
    const [, black] = shapesOf([block], place);
    if (black?.kind !== 'block') throw new Error('no block');
    const exact = rectToPixels({ x: 0.25, y: 0.5, w: 0.25, h: 0.1 }, place);
    for (const n of [black.x, black.y, black.w, black.h]) expect(Number.isInteger(n)).toBe(true);
    expect(black.x).toBeLessThanOrEqual(exact.x - 1);
    expect(black.y).toBeLessThanOrEqual(exact.y - 1);
    expect(black.x + black.w).toBeGreaterThanOrEqual(exact.x + exact.w + 1);
    expect(black.y + black.h).toBeGreaterThanOrEqual(exact.y + exact.h + 1);
    expect(black.color).toBe('#000000');
  });

  it('leaves out what was cropped away', () => {
    const place: Place = { ...screen, crop: { x: 0.6, y: 0, w: 0.4, h: 1 } };
    expect(isShown(block, place)).toBe(false);
    expect(shapesOf([block], place)).toEqual([]);
  });
});

describe('without dragging', () => {
  it('puts a mark in the middle of what is left of the photo', () => {
    const place: Place = {
      crop: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
      turns: 3,
      width: 300,
      height: 400,
    };
    for (const kind of ['arrow', 'box', 'hide'] as const) {
      const b = boundsOf(markInMiddle(kind, look, [], place), place);
      near({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 150, 200);
    }
    const second = markInMiddle('box', look, [box], place);
    expect(second.id).toBe(4);
    expect(boundsOf(second, place).x).toBeGreaterThan(
      boundsOf(markInMiddle('box', look, [], place), place).x,
    );
  });

  it('moves on the screen, also on a turned photo, and keeps its middle on the photo', () => {
    const turned: Place = { crop: whole, turns: 1, width: 300, height: 400 };
    const before = boundsOf(block, turned);
    const after = boundsOf(moveMark(block, 20, -10, turned), turned);
    near(after, before.x + 20, before.y - 10);
    expect(after.w).toBeCloseTo(before.w);
    const out = boundsOf(moveMark(arrow, 9999, 0, screen), screen);
    expect(out.x + out.w / 2).toBeCloseTo(400);
  });

  it('gets wider and taller from its middle, and never nothing', () => {
    const wide = boundsOf(resizeMark(block, 1, 0, screen), screen);
    expect(wide).toMatchObject({ w: expect.closeTo(112), h: expect.closeTo(30) });
    expect(wide.x).toBeCloseTo(94);
    let small: Mark = block;
    for (let i = 0; i < 50; i += 1) small = resizeMark(small, -1, 0, screen);
    expect(boundsOf(small, screen).w).toBeCloseTo(8);
    expect(resizeMark(small, -1, 0, screen)).toBe(small);
    let large: Mark = block;
    for (let i = 0; i < 50; i += 1) large = resizeMark(large, 1, 1, screen);
    expect(boundsOf(large, screen)).toMatchObject({ w: expect.closeTo(400) });
  });

  it('makes an arrow longer, turns it, and moves its tip', () => {
    expect(boundsOf(resizeMark(arrow, 1, 0, screen), screen).w).toBeCloseTo(112);
    let turned: Mark = arrow;
    for (let i = 0; i < 2; i += 1) turned = turnArrow(turned, screen);
    const b = boundsOf(turned, screen);
    near({ x: b.w, y: b.h }, 0, 100);
    near(handlesOf(moveTip(arrow, 5, 7, screen), screen)[1]!, 205, 157);
  });

  it('changes the colour and the width, and a colour leaves the width alone', () => {
    expect(restyle(arrow, { ink: 'white' }, screen)).toEqual({ ...arrow, ink: 'white' });
    expect(restyle(arrow, { width: 'thick' }, screen)).toMatchObject({
      thick: expect.closeTo(0.028),
    });
    expect(restyle(block, { ink: 'white' }, screen)).toBe(block);
  });
});

describe('text', () => {
  it('breaks at words, cuts only words that are too long, and keeps line breaks', () => {
    expect(wrapText('Torn here', 20)).toEqual(['Torn here']);
    expect(wrapText('one two\nthree', 99)).toEqual(['one two', 'three']);
    const lines = wrapText(`short ${'x'.repeat(40)}`, 10);
    expect(lines.join('').replace(/\s/g, '')).toBe(`short${'x'.repeat(40)}`);
    for (const line of lines) expect(textWidth(line)).toBeLessThanOrEqual(10);
  });

  it('never cuts a Hindi letter from its signs', () => {
    for (const line of wrapText('क्षतिग्रस्तडिब्बा'.repeat(4), 4))
      expect(line).not.toMatch(/^[\u0900-\u0903\u093a-\u094f]/);
  });

  it('takes at most 200 characters', () => {
    expect(tidyText(`  ${'a'.repeat(300)}`)).toHaveLength(200);
    expect(tidyText(' \n ')).toBe('');
  });

  it('fits 200 characters on the photo, upright as it is turned', () => {
    const place: Place = { crop: whole, turns: 1, width: 300, height: 400 };
    const mark = textMark('word '.repeat(40).trim(), 'red', [], place);
    const b = boundsOf(mark, place);
    expect(b.w).toBeLessThanOrEqual(300);
    expect(b.h).toBeLessThanOrEqual(400);
    const shape = shapesOf([mark], place)[0]!;
    expect(shape).toMatchObject({ kind: 'text', turn: 0 });
    // The photo is turned on: the words turn with it, and lines break where they did.
    const on: Place = { ...place, turns: 2, width: 400, height: 300 };
    expect(shapesOf([mark], on)[0]).toMatchObject({ turn: 90 });
    if (mark.kind !== 'text') throw new Error('no text');
    expect(textBlock(mark, on).lines).toEqual(textBlock(mark, place).lines);
    expect(textBlock(mark, on).h).toBeCloseTo(
      textBlock(mark, on).lines.length * LINE_HEIGHT * textBlock(mark, on).size,
    );
  });
});

describe('a finger on the photo', () => {
  const start = (
    tool: 'draw' | 'arrow' | 'box' | 'hide' | 'text' | null,
    selected: Mark | null = null,
  ) => ({ tool, marks: [box, arrow, block], selected, look }) as const;

  it('draws a line through every point it passes', () => {
    let drag = startDrag(start('draw'), { x: 10, y: 10 }, screen, 24)!;
    expect(endDrag(drag, screen)).toBeNull();
    for (const x of [20, 21, 40, 60]) drag = moveDrag(drag, { x, y: 10 }, screen);
    const mark = endDrag(drag, screen)!;
    expect(mark).toMatchObject({ id: 4, kind: 'draw', ink: 'red' });
    expect(mark.kind === 'draw' && mark.points.length).toBe(4);
  });

  it('makes an arrow, a box and a block from start to end', () => {
    for (const tool of ['arrow', 'box', 'hide'] as const) {
      const drag = startDrag(start(tool), { x: 320, y: 200 }, screen, 24)!;
      expect(drag.how).toBe('new');
      const b = boundsOf(endDrag(moveDrag(drag, { x: 350, y: 290 }, screen), screen)!, screen);
      expect(b).toMatchObject({ w: expect.closeTo(30), h: expect.closeTo(90) });
      // A slip of the finger makes nothing.
      expect(endDrag(moveDrag(drag, { x: 322, y: 203 }, screen), screen)).toBeNull();
    }
  });

  it('moves the mark it is on, and starts a new one inside a box', () => {
    expect(startDrag(start('arrow'), { x: 150, y: 165 }, screen, 24)).toMatchObject({
      how: 'move',
      mark: block,
    });
    expect(startDrag(start('arrow'), { x: 200, y: 80 }, screen, 24)!.how).toBe('new');
    expect(startDrag(start('arrow', box), { x: 200, y: 80 }, screen, 24)!.how).toBe('move');
    expect(startDrag(start(null), { x: 200, y: 80 }, screen, 24)).toBeNull();
  });

  it('takes hold of a handle of the chosen mark first', () => {
    const drag = startDrag(start('box', block), { x: 205, y: 184 }, screen, 24)!;
    expect(drag.how).toBe('bottomRight');
    const b = boundsOf(moveDrag(drag, { x: 300, y: 240 }, screen).mark, screen);
    expect(b).toMatchObject({
      x: expect.closeTo(100),
      w: expect.closeTo(200),
      h: expect.closeTo(90),
    });
    // Dragged past the other corner it stays, small.
    expect(
      boundsOf(dragHandle(block, 'bottomRight', { x: 0, y: 0 }, screen), screen).w,
    ).toBeCloseTo(8);
  });

  it('finds what is drawn before what is only inside', () => {
    expect(inkAt([box], { x: 200, y: 80 }, screen, 12)).toBeUndefined();
    expect(markAt([box], { x: 200, y: 80 }, screen, 12)).toBe(box);
    expect(markAt([box, arrow], { x: 150, y: 152 }, screen, 12)).toBe(arrow);
    expect(markAt([box], { x: 390, y: 290 }, screen, 12)).toBeUndefined();
  });
});

describe('marks as steps', () => {
  it('undoes one mark at a time, and a crop keeps them', () => {
    const one = addStep(NO_STEPS, { ...NO_EDIT, marks: [block] });
    const two = addStep(one, { ...NO_EDIT, marks: replaceMark([block], arrow) });
    const crop = { x: 0, y: 0, w: 0.5, h: 1 };
    const cropped = addStep(two, { ...currentEdit(two), crop });
    expect(currentEdit(cropped).marks).toEqual([block, arrow]);
    expect(currentEdit(undo(cropped))).toEqual({ ...NO_EDIT, marks: [block, arrow] });
    expect(currentEdit(undo(undo(cropped))).marks).toEqual([block]);
    expect(currentEdit(redo(undo(cropped))).crop).toEqual(crop);
    expect(addStep(two, { ...NO_EDIT, marks: [block, arrow] })).toBe(two);
    expect(currentEdit(addStep(one, { ...NO_EDIT, marks: [] }))).toEqual(NO_EDIT);
  });

  it('draws smooth lines', () => {
    expect(smoothPath([{ x: 1, y: 2 }])).toBe('M1 2L1 2');
    expect(
      smoothPath([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toBe('M0 0Q10 0 10 5L10 10');
  });
});
