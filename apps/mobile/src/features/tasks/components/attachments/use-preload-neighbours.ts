import { Image } from 'expo-image';
import * as React from 'react';

import { storageUrl } from '@/data/attachment-urls';
import type { AttachmentDoc } from '@/data/attachments';

import { neighbours, slideKind } from './viewer-math';

/**
 * Has the photos before and after the one on screen ready when the person pages (KD-55): their
 * thumbnails at once, their full files when `ready` (the photo on screen has loaded, so they never
 * compete with it for a slow connection). Files are not fetched: "Open" downloads those.
 */
export function usePreloadNeighbours(
  items: readonly AttachmentDoc[],
  index: number,
  ready: boolean,
  isLocal: (id: string) => boolean,
): void {
  const requested = React.useRef(new Set<string>());
  React.useEffect(() => {
    const preload = (path: string | null) => {
      if (!path || requested.current.has(path)) return;
      requested.current.add(path);
      const retryLater = () => requested.current.delete(path);
      storageUrl(path)
        .then((url) => Image.prefetch(url, 'disk'))
        .then((ok) => {
          if (!ok) retryLater();
        }, retryLater);
    };
    for (const a of neighbours(items, index)) {
      // Still in the outbox: shown from this device, and not in Storage yet.
      if (slideKind(a) !== 'image' || isLocal(a.id)) continue;
      preload(a.thumbPath);
      if (ready) preload(a.storagePath);
    }
  }, [items, index, ready, isLocal]);
}
