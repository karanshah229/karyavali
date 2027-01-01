import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** KD-87: the photo preview before adding, its crop editor and its drawing tools. */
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
  toolNames: {
    draw: 'Draw',
    arrow: 'Arrow',
    box: 'Box',
    text: 'Text',
    hide: 'Hide',
  },
  markNames: {
    draw: 'Drawing',
    arrow: 'Arrow',
    box: 'Box',
    text: 'Text',
    hide: 'Block',
  },
  addMark: {
    arrow: 'Add arrow',
    box: 'Add box',
    text: 'Add text',
    hide: 'Add block',
  },
  deleteMark: {
    draw: 'Delete drawing',
    arrow: 'Delete arrow',
    box: 'Delete box',
    text: 'Delete text',
    hide: 'Delete block',
  },
  inks: {
    red: 'Red',
    yellow: 'Yellow',
    blue: 'Blue',
    white: 'White',
    black: 'Black',
  },
  widths: {
    thin: 'Thin line',
    medium: 'Medium line',
    thick: 'Thick line',
  },
  move: {
    left: 'Move left',
    up: 'Move up',
    down: 'Move down',
    right: 'Move right',
  },
  size: {
    narrower: 'Narrower',
    wider: 'Wider',
    lower: 'Less tall',
    taller: 'Taller',
    smaller: 'Smaller',
    larger: 'Larger',
    shorter: 'Shorter',
    longer: 'Longer',
  },
  marks: {
    look: 'Colour and width',
    actions: 'Change the mark',
    nOf: '{mark}, {n} of {m}',
    textOf: 'Text "{text}", {n} of {m}',
    turnArrow: 'Turn arrow',
    editText: 'Edit text',
    textLabel: 'Text on the photo',
    textHint: 'Up to 200 characters',
    textCount: '{n} of {m}',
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
