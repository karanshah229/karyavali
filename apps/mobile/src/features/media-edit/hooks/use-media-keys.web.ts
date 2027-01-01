import * as React from 'react';

import type { MediaKeys } from './use-media-keys';

export type { MediaKeys };

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Arrows, Delete, Ctrl/Cmd+Z and Ctrl+Y (or Shift+Ctrl/Cmd+Z). Esc closes by the window itself. */
export function useMediaKeys(keys: MediaKeys): void {
  const latest = React.useRef(keys);
  React.useEffect(() => {
    latest.current = keys;
  });
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // An alert over the photo has the keys for itself.
      if (document.querySelector('[role=alertdialog]')) return;
      const { onArrow, onDelete, onUndo, onRedo } = latest.current;
      const arrow = ARROWS[event.key];
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (arrow && !command && !event.altKey) onArrow(arrow[0], arrow[1], event.shiftKey);
      else if (event.key === 'Delete' && onDelete) onDelete();
      else if (command && key === 'z') (event.shiftKey ? onRedo : onUndo)?.();
      else if (command && key === 'y') onRedo?.();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
