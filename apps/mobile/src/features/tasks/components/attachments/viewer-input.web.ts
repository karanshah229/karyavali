import * as React from 'react';

import type { ViewerInput } from './viewer-input';

export type { ViewerInput };

/** Arrow keys page, + / - / wheel zoom, and any movement brings the bar back. */
export function useViewerInput(input: ViewerInput): void {
  const latest = React.useRef(input);
  React.useEffect(() => {
    latest.current = input;
  });
  React.useEffect(() => {
    // A menu or alert over the photo has the keys and the wheel for itself.
    const covered = () => document.querySelectorAll('[role=dialog], [role=alertdialog]').length > 1;
    const onKey = (event: KeyboardEvent) => {
      latest.current.onActive();
      if (covered()) return;
      if (event.key === 'ArrowRight') latest.current.onPage(1);
      else if (event.key === 'ArrowLeft') latest.current.onPage(-1);
      else if (event.key === '+' || event.key === '=') latest.current.onZoom(1.5);
      else if (event.key === '-') latest.current.onZoom(1 / 1.5);
    };
    const onWheel = (event: WheelEvent) => {
      if (covered()) return;
      event.preventDefault();
      latest.current.onZoom(Math.exp(-event.deltaY * 0.002));
    };
    const onMove = () => latest.current.onActive();
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousemove', onMove);
    };
  }, []);
}
