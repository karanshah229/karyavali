export type ViewerInput = {
  onPage(delta: number): void;
  onZoom(factor: number): void;
  onActive(): void;
};

/** Phones use gestures; a mouse and keyboard get their own controls (viewer-input.web.ts). */
export function useViewerInput(_input: ViewerInput): void {}
