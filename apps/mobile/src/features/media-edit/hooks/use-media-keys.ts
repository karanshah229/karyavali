export type MediaKeys = {
  /** An arrow key, in steps to the right and down. */
  onArrow(dx: number, dy: number, shift: boolean): void;
  onDelete?(): void;
  onUndo(): void;
  onRedo?(): void;
};

/** Phones have no keys here; browsers do (use-media-keys.web.ts). */
export function useMediaKeys(_keys: MediaKeys): void {}
