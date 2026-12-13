import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * Custom field strings (ux-spec 16.2 rows J5, J18, J19, T3 / T23, J4 / J14 (M4)). Feature-local
 * until merged into src/i18n/en.ts. Use `fmt()` from '@/i18n' for {placeholders}.
 */
const en = {
  settings: {
    advanced: 'Advanced',
    fields: 'Fields',
    rules: 'Rules',
    none: 'None',
    rulesOn: '{n} on',
    rulesPaused: '{n} paused',
    data: 'Data',
    exportProject: 'Export project…',
    saveTemplate: 'Save as template…',
  },
  list: {
    title: 'Fields',
    add: 'Add field',
    intro:
      'Fields add your own details to every task in {project}, like Cost or Room. They show in each task, after Assignees.',
    addRow: '+ Add field',
    footnote: "Up to 10 fields. Fields don't show on cards.",
    options: '{n} options',
    edit: 'Edit',
    moveUp: 'Move up',
    moveDown: 'Move down',
    delete: 'Delete',
    emptyTitle: 'No fields yet',
    emptyBody: 'Add your own details to tasks, like Cost or Room.',
    emptyAction: 'Add field',
    rowLabel: '{name}, {type} field',
    rowHint: 'Double-tap to edit.',
    readOnly: 'Only the owner can change fields.',
  },
  types: {
    text: 'Text',
    number: 'Number',
    date: 'Date',
    select: 'Select',
    yesno: 'Yes or no',
  },
  typeHelp: {
    text: 'A line of words or numbers',
    number: 'Amounts, counts and sizes',
    date: 'A day on the calendar',
    select: 'One choice from a list',
    yesno: "A switch that's on or off",
  },
  deleteField: {
    title: 'Delete the field {field}?',
    body: "It's removed from {n} tasks. History keeps a record.",
    bodyOne: "It's removed from 1 task. History keeps a record.",
    unused: 'No tasks use it yet.',
    rules: "{n} rules use it. They'll be paused.",
    rulesOne: "1 rule uses it. It'll be paused.",
    confirm: 'Delete',
    cancel: 'Cancel',
  },
  deleteOption: {
    title: 'Delete the option "{option}"?',
    body: '{field} is cleared on {n} tasks. History keeps a record.',
    confirm: 'Delete',
    cancel: 'Cancel',
  },
  edit: {
    newTitle: 'New field',
    editTitle: 'Edit field',
    cancel: 'Cancel',
    add: 'Add',
    save: 'Save',
    name: 'Name',
    namePlaceholder: 'Cost',
    type: 'Type',
    typeSection: 'Type',
    typeLocked: "A field's type can't change. Add a new field instead.",
    options: 'Options',
    addOption: '+ Add option',
    optionsFootnote: 'Up to 20 options.',
    optionLabel: 'Option {n}',
    deleteOption: 'Delete option',
    deleteField: 'Delete field',
    discardTitle: 'Discard changes?',
    discard: 'Discard',
    keepEditing: 'Keep editing',
    // D14: Edit field autosaves; Done closes.
    done: 'Done',
    nameReverted: "A field needs a name. It's back to {name}.",
  },
  errors: {
    required: 'Give the field a name.',
    duplicate: 'There\'s already a field called "{name}".',
    reserved: 'Karyavali already uses "{name}". Try another name.',
    optionsRequired: 'Add at least one option.',
    optionEmpty: 'Each option needs a name.',
    optionDuplicate: '"{option}" is already in the list.',
  },
  task: {
    add: 'Add',
    none: 'None',
    more: 'more',
    enterNumber: 'Enter a number.',
    yes: 'Yes',
    no: 'No',
    searchOptions: 'Search options',
    done: 'Done',
    deleted: 'That field was deleted.',
    empty: 'empty',
    on: 'on',
    off: 'off',
    numberLabel: '{field}, number',
    rowLabel: '{field}, {value}',
  },
  filters: {
    section: 'Fields',
    any: 'Any',
    empty: 'Empty',
    hasValue: 'Has a value',
    yes: 'Yes',
    no: 'No',
    beforeToday: 'Before today',
    today: 'Today',
    thisWeek: 'This week',
    later: 'Later',
    noValue: 'No {field}',
    dash: '—',
    groupBy: 'Group by {field}',
  },
} as const;

export type FieldsStrings = typeof en;
export const FS = defineStrings('fields', en, { hi, fr, de });
