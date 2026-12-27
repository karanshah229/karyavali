import { defineStrings } from '@/i18n/catalog';

import { de } from './photo-strings.de';
import { fr } from './photo-strings.fr';
import { hi } from './photo-strings.hi';

/** KD-91 Needs a photo: the switch, the sheet when finishing, and waiting for the photo. */
const en = {
  row: 'Needs a photo',
  hint: 'Whoever finishes this adds a new photo',
  on: 'Yes',
  waiting: 'Waiting for the photo',
  mine: 'Your photo is being sent. It is saved on this phone until then.',
  elsewhere:
    "Your photo hasn't arrived yet. If the phone you took it on no longer has it, add a new one.",
  newPhoto: 'Add a new photo',
  failed: "Your photo didn't upload.",
  tryAgain: 'Try again',
  others: '{names} finished this. The photo is on its way.',
  photos: 'Photos of the finished task',
  photo: 'Photo by {name}',
  sheet: {
    title: 'Add a photo to finish',
    note: 'The task is done once your photo has arrived.',
    noteApprover: 'The approver is asked once your photo has arrived.',
    take: 'Take photo',
    choose: 'Choose photo',
    without: 'Complete without a photo',
  },
  preparing: 'Preparing your photo…',
  notPrepared: "Your photo couldn't be prepared, so the task isn't finished. Try again.",
  sent: 'Sending your photo. The task is done once it has arrived.',
  sentPart: 'Sending your photo. Your part is done once it has arrived.',
  sentApprover: 'Sending your photo. The approver is asked once it has arrived.',
  theirs: 'Everyone assigned finishes this with their own photo.',
  none: {
    title: 'No photo yet',
    body: 'Complete anyway?',
    line: 'There is no photo yet.',
    confirm: 'Complete',
    cancel: 'Cancel',
  },
} as const;

export type PhotoStrings = typeof en;
export const PHS = defineStrings('photo', en, { hi, fr, de });
