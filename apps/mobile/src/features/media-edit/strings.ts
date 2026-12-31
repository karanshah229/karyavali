import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** KD-87: the photo preview before adding, and its crop editor. */
const en = {
  title: 'Photo',
  counter: '{n} of {m}',
  close: 'Close',
  undo: 'Undo',
  redo: 'Redo',
  remove: 'Remove photo',
  tools: 'Tools',
  crop: 'Crop',
  gif: "GIFs can't be edited.",
  unreadable: "This photo can't be shown.",
  loading: 'Loading photo',
  photo: 'Photo {n} of {m}',
  photoEdited: 'Photo {n} of {m}, edited',
  more: 'Add more photos',
  add: 'Add',
  addMany: 'Add {n}',
  done: 'Done',
  rotate: 'Rotate',
  free: 'Free',
  original: 'Original',
  square: 'Square',
  frame: 'Crop frame',
  sides: { left: 'Left', top: 'Top', right: 'Right', bottom: 'Bottom' },
  sideCut: '{side} {n}%',
  cutMore: {
    left: 'Cut more on the left',
    top: 'Cut more at the top',
    right: 'Cut more on the right',
    bottom: 'Cut more at the bottom',
  },
  cutLess: {
    left: 'Cut less on the left',
    top: 'Cut less at the top',
    right: 'Cut less on the right',
    bottom: 'Cut less at the bottom',
  },
  discard: {
    title: 'Discard changes?',
    body: 'Nothing will be added.',
    confirm: 'Discard',
    cancel: 'Keep editing',
  },
  removeEdited: {
    title: 'Remove this photo?',
    body: 'Your changes to it will be lost.',
    confirm: 'Remove',
    cancel: 'Cancel',
  },
} as const;

export type MediaEditStrings = typeof en;
export const ME = defineStrings('media-edit', en, { hi, fr, de });
