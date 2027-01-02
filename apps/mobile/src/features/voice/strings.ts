import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** KD-87: recording a voice note, and playing one on a task or a comment. */
const en = {
  record: 'Record voice note',
  title: 'Voice note',
  /** In the task, where several people add them. */
  from: 'Voice note from {name}',
  mine: 'Your voice note',
  withLength: 'Voice note, {length}',
  chip: 'Voice note · {length}',
  fileName: 'Voice note {date} {time}',
  time: {
    minutes: { one: '{n} minute', other: '{n} minutes' },
    seconds: { one: '{n} second', other: '{n} seconds' },
    of: '{at} of {length}',
  },
  ask: {
    body: 'Karyavali uses the microphone only while you record a voice note.',
    go: 'Continue',
  },
  refused: {
    title: 'Microphone is off',
    body: 'Turn on the microphone for Karyavali in Settings to record a voice note.',
    openSettings: 'Open Settings',
  },
  recording: {
    title: 'Recording',
    paused: 'Paused',
    starting: 'Starting…',
    saving: 'Preparing…',
    limit: 'Up to 5 minutes',
    left: { one: '{n} second left', other: '{n} seconds left' },
    interrupted: 'Paused because you left the app or had a call. Nothing is lost.',
    pause: 'Pause',
    resume: 'Go on',
    stop: 'Stop',
    delete: 'Delete',
  },
  ready: {
    body: 'Only you can hear it until you add it.',
    full: 'It reached 5 minutes, so the recording stopped.',
    again: 'Record again',
    add: 'Add',
  },
  said: {
    started: 'Recording',
    paused: 'Recording paused',
    resumed: 'Recording again',
    stopped: 'Recording stopped, {length}',
  },
  problems: {
    no_microphone: 'No microphone was found.',
    not_started: "The microphone can't be used now. Another app may be using it.",
    not_saved: "The recording couldn't be saved.",
    too_short: 'That was too short to keep.',
    tryAgain: 'Try again',
  },
  discard: {
    title: 'Delete this recording?',
    body: "It isn't added yet, so it will be gone.",
    confirm: 'Delete',
    cancel: 'Keep',
  },
  play: {
    play: 'Play',
    pause: 'Pause',
    loading: 'Loading',
    position: 'Position',
    offline: 'Connect to the internet to play this voice note.',
    not_there: "It hasn't been uploaded yet.",
    failed: "This voice note can't be played.",
    more: 'More about this voice note',
  },
} as const;

export type VoiceStrings = typeof en;
export const VS = defineStrings('voice', en, { hi, fr, de });
