import * as React from 'react';

/** What can be measured on the screen: a `View` or a DOM element behind one. */
type Measurable = {
  measureInWindow(done: (x: number, y: number, width: number, height: number) => void): void;
};

/**
 * Tells the body of the sheet which search box has focus (null: none). The body then keeps it at
 * its top, so what is found shows between it and the keyboard (KD-90).
 */
export const SheetSearchFocus = React.createContext<(box: Measurable | null) => void>(
  () => undefined,
);

/** How far down the content of a scroll view `box` starts; `top` is the start of the content. */
export function offsetIn(top: Measurable, box: Measurable, done: (y: number) => void) {
  top.measureInWindow((_x, start) => box.measureInWindow((_bx, y) => done(Math.max(0, y - start))));
}

export type { Measurable };
