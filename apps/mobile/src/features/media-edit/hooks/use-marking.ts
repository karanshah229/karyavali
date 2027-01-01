import * as React from 'react';

import { marksOf, type Edit } from '../domain/edits';
import {
  markInMiddle,
  moveMark,
  moveTip,
  nextMarkId,
  replaceMark,
  resizeMark,
  restyle,
  stepIn,
  textMark,
  turnArrow,
  type Look,
  type Mark,
  type Tool,
} from '../domain/marks';

import type { Place } from '../domain/place';

/**
 * Draw, Arrow, Box, Text and Hide in the photo preview (KD-87 slice 3): the tool in use, the chosen
 * mark, the colour and width for the next one, and everything the buttons and keys do. Each change
 * is one step of the photo's edits.
 */
export function useMarking({
  itemId,
  edit,
  place,
  onEdit,
}: {
  itemId: number;
  edit: Edit;
  /** The photo on screen; null until it is there. */
  place: Place | null;
  onEdit(edit: Edit): void;
}) {
  const [tool, setTool] = React.useState<Tool | null>(null);
  const [chosen, setChosen] = React.useState<{ itemId: number; id: number } | null>(null);
  const [look, setLook] = React.useState<Look>({ ink: 'red', width: 'medium' });
  const [writing, setWriting] = React.useState<'new' | 'edit' | null>(null);

  const marks = marksOf(edit);
  // Gone after an undo, or on another photo: nothing is chosen.
  const selected = (chosen?.itemId === itemId && marks.find(({ id }) => id === chosen.id)) || null;
  const select = (mark: Mark | null) => setChosen(mark && { itemId, id: mark.id });
  const setMarks = (next: readonly Mark[]) => onEdit({ ...edit, marks: next });
  const put = (mark: Mark) => {
    setMarks(replaceMark(marks, mark));
    if (mark.kind !== 'draw') select(mark);
  };
  const change = (to: (mark: Mark, on: Place) => Mark) => {
    if (selected && place) setMarks(replaceMark(marks, to(selected, place)));
  };

  return {
    tool,
    marks,
    selected,
    look,
    writing,
    /** A tool is on or a mark is chosen: a drag is for marks, not for the next photo. */
    active: tool !== null || selected !== null,
    chooseTool(next: Tool) {
      select(null);
      setTool(next === tool ? null : next);
      if (next === 'text' && next !== tool) setWriting('new');
    },
    /** Esc and Back: first the chosen mark, then the tool. False: there was neither. */
    stepBack(): boolean {
      if (writing) setWriting(null);
      else if (selected) select(null);
      else if (tool) setTool(null);
      else return false;
      return true;
    },
    leave() {
      select(null);
      setTool(null);
    },
    select,
    put,
    restyle(next: Partial<Look>) {
      setLook({ ...look, ...next });
      change((mark, on) => restyle(mark, next, on));
    },
    /** The tool's mark in the middle of the photo, for who doesn't drag. */
    add() {
      if (tool === 'text') setWriting('new');
      else if (tool && tool !== 'draw' && place) put(markInMiddle(tool, look, marks, place));
    },
    startEditText: () => setWriting('edit'),
    cancelText: () => setWriting(null),
    write(text: string) {
      if (writing === 'edit' && selected?.kind === 'text') {
        if (!text) setMarks(marks.filter((mark) => mark !== selected));
        else if (text !== selected.text) put({ ...selected, text });
      } else if (text && place) {
        put({ ...textMark(text, look.ink, marks, place), id: nextMarkId(marks) });
      }
      setWriting(null);
    },
    remove() {
      if (selected) setMarks(marks.filter((mark) => mark !== selected));
    },
    /** In steps to the right and down. */
    move: (dx: number, dy: number) =>
      change((mark, on) => moveMark(mark, dx * stepIn(on), dy * stepIn(on), on)),
    resize: (across: number, along: number) =>
      change((mark, on) => resizeMark(mark, across, along, on)),
    turn: () => change(turnArrow),
    /** Shift and an arrow key: the tip of an arrow, else wider, narrower, taller or less tall. */
    resizeByKey: (dx: number, dy: number) =>
      change((mark, on) =>
        mark.kind === 'arrow'
          ? moveTip(mark, dx * stepIn(on), dy * stepIn(on), on)
          : resizeMark(mark, dx, dy, on),
      ),
  };
}

export type Marking = ReturnType<typeof useMarking>;
