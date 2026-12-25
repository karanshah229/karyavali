import * as React from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { storageUrl } from '@/data/attachment-urls';
import { fetchBlob } from '@/lib/web/download';

import { isShowablePdf, takesKeyboardBack } from './pdf-file';
import { AS } from '../../attachment-strings';

import type { PdfSlideProps } from './pdf-slide';

export type { PdfSlideProps };

/**
 * Browsers with a PDF view of their own, on devices with a mouse or trackpad. Touch devices keep
 * the file card: their browsers show no PDF or only its first page, and swipes over it would not
 * reach the viewer.
 */
export function canShowPdf(): boolean {
  return navigator.pdfViewerEnabled === true && window.matchMedia('(pointer: fine)').matches;
}

/** Below this width the PDF uses the whole width, under the arrows, like a photo. */
const WIDE = 768;

/**
 * A PDF in the browser's own PDF view (KD-33). The uploaded file is not trusted:
 * - browsers refuse to show a PDF in a sandboxed frame, so instead the frame only ever gets a copy
 *   whose content was checked and whose type is fixed to PDF: it can't be read as a web page;
 * - the browser runs it in its PDF view, which has no access to this page.
 */
export function PdfSlide({ storagePath, label, top, bottom, onLoaded, onFailed }: PdfSlideProps) {
  const { width } = useWindowDimensions();
  const [src, setSrc] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState(false);
  const host = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const failed = React.useRef(onFailed);
  React.useEffect(() => {
    failed.current = onFailed;
  });

  React.useEffect(() => {
    let alive = true;
    let url: string | null = null;
    const load = async () => {
      const blob = await fetchBlob(await storageUrl(storagePath));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (!alive) return;
      if (!isShowablePdf(bytes)) return failed.current();
      url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      // Without the PDF view's own bar: its page number box needs the keyboard.
      setSrc(`${url}#toolbar=0&navpanes=0&view=FitH`);
    };
    load().catch(() => alive && failed.current());
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [storagePath]);

  // Keys pressed in a frame never reach the page around it, so the viewer keeps the keyboard.
  React.useEffect(() => {
    let lastTab: number | null = null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') lastTab = performance.now();
    };
    // The window loses focus to the frame, or to another window: then the frame is not active.
    const onBlur = () => {
      if (!frame.current || document.activeElement !== frame.current) return;
      if (!takesKeyboardBack(performance.now(), lastTab)) return;
      setTimeout(() => host.current?.focus({ preventScroll: true }));
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <View
      className="flex-1"
      style={{ paddingTop: top, paddingBottom: bottom, paddingHorizontal: width >= WIDE ? 72 : 0 }}
    >
      <div ref={host} tabIndex={-1} style={{ flex: 1, display: 'flex', outline: 'none' }}>
        {src ? (
          <iframe
            ref={frame}
            data-testid={TestIds.viewer.pdf}
            title={label}
            src={src}
            onLoad={() => {
              setShown(true);
              onLoaded();
            }}
            style={{ flex: 1, border: 0 }}
          />
        ) : null}
      </div>
      {shown ? null : (
        <View
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={AS.tile.opening}
        >
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </View>
  );
}
