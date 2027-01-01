import * as React from 'react';

import { previewEdit, previewThumb } from '../data/compress-photo';
import { discard, type Written } from '../data/engine';
import { currentEdit, editKey, isReshaped } from '../domain/edits';

import type { Session, SessionItem } from '../domain/session';

type Made = Written | 'failed';

const thumbKey = (item: SessionItem) => `${item.id}`;
const lookKey = (item: SessionItem) => `${item.id}:${editKey(currentEdit(item.steps))}`;

export type Pictures = {
  /** Small upright picture of the chosen photo; it also tells its shape. */
  thumb(item: SessionItem): Written | null;
  /** The photo cropped and turned, without its marks; null when it is neither or being made. */
  edited(item: SessionItem): Written | null;
  failed(item: SessionItem): boolean;
};

/**
 * The small and the cropped or turned pictures the preview shows, made one after the other: ten large photos
 * are never read at the same time. They are working copies, deleted when the preview closes.
 */
export function usePreviewPictures({ items, index }: Session): Pictures {
  const [made, setMade] = React.useState<Readonly<Record<string, Made>>>({});
  const started = React.useRef(new Set<string>());
  const files = React.useRef(new Set<string>());
  const open = React.useRef(true);

  React.useEffect(() => {
    open.current = true;
    const copies = files.current;
    return () => {
      open.current = false;
      copies.forEach(discard);
    };
  }, []);

  // The photo on screen first.
  const shown = items[index];
  const jobs = [...(shown ? [shown] : []), ...items].flatMap((item) => [
    ...(isReshaped(currentEdit(item.steps)) ? [{ key: lookKey(item), item, edited: true }] : []),
    { key: thumbKey(item), item, edited: false },
  ]);
  const next = jobs.find((job) => !made[job.key]);

  React.useEffect(() => {
    if (!next || started.current.has(next.key)) return;
    const { key, item, edited } = next;
    started.current.add(key);
    const work = edited
      ? previewEdit(item.photo, currentEdit(item.steps))
      : previewThumb(item.photo.uri);
    work
      .then((picture): Made => {
        if (open.current) files.current.add(picture.uri);
        else discard(picture.uri);
        return picture;
      })
      .catch((): Made => 'failed')
      .then((result) => {
        if (open.current) setMade((all) => ({ ...all, [key]: result }));
      });
  }, [next]);

  const at = (key: string): Written | null => {
    const picture = made[key];
    return picture && picture !== 'failed' ? picture : null;
  };
  return {
    thumb: (item) => at(thumbKey(item)),
    edited: (item) => (isReshaped(currentEdit(item.steps)) ? at(lookKey(item)) : null),
    failed: (item) =>
      made[thumbKey(item)] === 'failed' ||
      (isReshaped(currentEdit(item.steps)) && made[lookKey(item)] === 'failed'),
  };
}
