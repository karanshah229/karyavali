export type PdfSlideProps = {
  storagePath: string;
  /** Name of the frame for screen readers. */
  label: string;
  /** Space the viewer's bars take at the top and bottom. */
  top: number;
  bottom: number;
  /** The PDF is on screen. */
  onLoaded(): void;
  /** It can't be shown here: the viewer shows the file card instead. */
  onFailed(): void;
};

/** Phones have no built-in PDF view: PDFs keep the file card with "Open" (pdf-slide.web.tsx). */
export function canShowPdf(): boolean {
  return false;
}

export function PdfSlide(_props: PdfSlideProps): React.ReactNode {
  return null;
}
