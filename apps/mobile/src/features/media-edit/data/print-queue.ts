import { AppState } from 'react-native';
import { create } from 'zustand';

import type { Size } from '../domain/compression';
import type { Shape } from '../domain/shapes';

/** A part of the photo as a file, and where it belongs. */
export type Tile = { uri: string; x: number; y: number; width: number; height: number };
/** Something to draw: the photo in parts, then the marks. */
export type PrintJob = Size & { tiles: readonly Tile[]; shapes: readonly Shape[] };
export type QueuedJob = PrintJob & {
  id: number;
  /** The picture as a PNG in base64. */
  done(base64: string): void;
};

/** Time enough for a slow phone; only while the app is on screen, as nothing is drawn behind. */
export const PRINT_LIMIT_MS = 20_000;

/** What `MarkPrinter` (in the root layout) has to draw, one after the other. */
export const usePrintQueue = create<{ jobs: readonly QueuedJob[] }>(() => ({ jobs: [] }));

let seq = 0;
/** Resolves with the drawn picture; rejects when it takes too long. */
export function requestPrint(job: PrintJob): Promise<string> {
  seq += 1;
  const id = seq;
  return new Promise<string>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(timer);
      subscription.remove();
      usePrintQueue.setState(({ jobs }) => ({ jobs: jobs.filter((other) => other.id !== id) }));
    };
    const watch = (state: string | null | undefined) => {
      clearTimeout(timer);
      if (state === 'background' || state === 'inactive') return;
      timer = setTimeout(() => {
        end();
        reject(new Error('marks not drawn in time'));
      }, PRINT_LIMIT_MS);
    };
    const subscription = AppState.addEventListener('change', watch);
    const done = (base64: string) => {
      end();
      if (base64) resolve(base64);
      else reject(new Error('marks not drawn'));
    };
    usePrintQueue.setState(({ jobs }) => ({ jobs: [...jobs, { ...job, id, done }] }));
    watch(AppState.currentState);
  });
}
