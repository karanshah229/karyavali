import { defineStrings } from '@/i18n/catalog';

import { de } from './attachment-strings.de';
import { fr } from './attachment-strings.fr';
import { hi } from './attachment-strings.hi';

/**
 * M2b strings for attachments and cover (ux-spec §16.2 "T3 (M2)" attachments rows, T14, composer
 * "Attach"). Feature-local like `collab-strings.ts`. Placeholders use `{name}`; fill with `fmt`.
 */
const en = {
  section: {
    header: 'Attachments',
    headerCount: 'Attachments · {n}',
    showAll: 'Show all ({n})',
    add: 'Add',
    addLabel: 'Add attachment',
    cover: 'Cover',
    addDetailsItem: 'Attachment',
  },
  add: {
    title: 'Add attachment',
    takePhoto: 'Take photo',
    choosePhotos: 'Choose photos',
    chooseFile: 'Choose file',
  },
  menu: {
    open: 'Open',
    share: 'Share',
    setCover: 'Set as cover',
    removeCover: 'Remove cover',
    delete: 'Delete',
    cancelUpload: 'Cancel upload',
    tryAgain: 'Try again',
    remove: 'Remove',
  },
  tile: {
    waiting: 'Waiting to upload',
    uploading: 'Uploading, {n} percent',
    failed: "Didn't upload",
    imageLabel: 'Photo {name}',
    fileLabel: '{name}, {size}',
    coverSuffix: 'Cover',
    offlineFile: 'Connect to the internet to open this file.',
    noApp: 'No app on this phone can open this file.',
    opening: 'Opening',
  },
  errors: {
    tooBig: '{name} is over 10 MB.',
    video: "Videos can't be attached.",
    invalid: "{name} can't be attached.",
    failed: "{name} couldn't be prepared.",
    tooMany: 'Up to 4 files per comment.',
    tooManyAtOnce: 'Up to {n} files at a time.',
  },
  drop: {
    task: 'Drop to add to the task',
    comment: 'Drop to add to the comment',
    commentAdded: 'Added to the comment',
  },
  preparing: 'Preparing…',
  deleteDialog: {
    title: 'Delete {name}?',
    body: 'It will be removed for everyone.',
    confirm: 'Delete',
    cancel: 'Cancel',
  },
  /** D15: "Remove" on a file that didn't upload asks first. */
  removeDialog: {
    title: 'Remove {name}?',
    body: "It didn't upload, so it's only on this phone.",
    confirm: 'Remove',
  },
  camera: {
    title: 'Camera is off',
    body: 'Turn on the camera for Karyavali in Settings to take a photo.',
    openSettings: 'Open Settings',
    cancel: 'Cancel',
  },
  photos: {
    title: 'Photos access is off',
    body: 'Turn on Photos access for Karyavali in Settings to save.',
    openSettings: 'Open Settings',
    cancel: 'Cancel',
    saved: 'Saved',
  },
  composer: {
    attach: 'Attach',
    remove: 'Remove {name}',
  },
  viewer: {
    close: 'Close',
    counter: '{n} of {m}',
    more: 'More',
    share: 'Share',
    saveIos: 'Save to Photos',
    saveAndroid: 'Save to device',
    caption: '{name} · {date}',
    inComment: 'In a comment',
    imageLabel: 'Photo, added by {name} on {date}, {n} of {m}',
    fileLabel: '{file}, {size}, added by {name} on {date}, {n} of {m}',
    next: 'Next attachment',
    previous: 'Previous attachment',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
  },
  coverLabel: 'Cover photo. Opens the photo.',
  someone: 'Someone',
  you: 'You',
} as const;

export type AttachmentStrings = typeof en;
export const attachmentStrings = defineStrings('tasks-attachments', en, { hi, fr, de });

export const AS = attachmentStrings;
