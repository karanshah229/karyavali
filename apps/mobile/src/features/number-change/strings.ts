/** P8 Number changed (ux-spec F9, 12.12, 16.2). */
export const NCS = {
  title: '{name} has a new number',
  someone: 'Someone',
  question: 'What should happen to tasks you created that are assigned to the old number?',
  keepTitle: 'Keep as is',
  keepBody: 'Past tasks stay with the old number. New tasks use the new number.',
  moveTitle: 'Move my tasks to the new number',
  moveBody: '{open} open and {done} done tasks will move to the new number.',
  onKaryavali: '{name} is on Karyavali with this number.',
  confirm: 'Confirm',
  later: 'Decide later',
  done: 'Done',
  step: '{n} of {m}',
  moving: 'Moving {n} tasks…',
  moved: "Moved {n} tasks to {name}'s new number.",
  offline: "Will finish when you're online.",
  failed: "Couldn't move the tasks. Try again.",
} as const;
