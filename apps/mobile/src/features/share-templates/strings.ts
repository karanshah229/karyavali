import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * WhatsApp templates strings (F-4d ix, D11; ux-spec 12.6.1). Feature-local like `strings.ts`
 * elsewhere. Placeholders use `{name}`; fill them with `fmt` from '@/i18n'. Built-in template
 * names and bodies live in packages/shared (`builtinShareTemplates(locale)`, all four languages).
 */
const en = {
  row: 'WhatsApp templates',
  title: 'WhatsApp templates',
  newLabel: 'New template',
  builtIn: 'Built-in',
  mine: 'Your templates',
  defaultSection: 'Default',
  defaultRow: 'Used when sharing',
  defaultFootnote:
    'A project, a status or a task can use another template. The most specific one wins: task, then status, then project, then this default.',
  personalFootnote: 'Only you see your templates and where they are used.',
  emptyMine: 'Make your own message, or copy a built-in one and change it.',
  limit: 'You have 20 templates, the most you can have. Delete one to make another.',
  rowLabel: '{name}, {kind}',
  inUse: 'Default',
  delete: 'Delete',
  cancel: 'Cancel',
  deleteTitle: 'Delete {name}?',
  deleteBody: 'Places that use it go back to their default template.',
  copy: 'Make a copy',
  /** Added to a copied template's name ("Detailed (copy)"). */
  copySuffix: ' (copy)',
  edit: 'Edit',
  // Editor (P16)
  newTitle: 'New template',
  create: 'Create',
  name: 'Name',
  nameLabel: 'Template name',
  body: 'Message',
  bodyLabel: 'Message text',
  insert: 'Insert a field',
  insertLabel: 'Insert {field}',
  preview: 'Preview',
  previewOf: 'With {task}',
  previewSample: 'With an example task',
  builtinNote: "Built-in templates can't be changed. Make a copy to change it.",
  nameRequired: 'A template needs a name.',
  bodyRequired: 'A template needs a message.',
  unknown: 'Not a field, sent as written: {names}. Write {{ and }} for a brace.',
  counter: '{n} of {max}',
  deleteTemplate: 'Delete template',
  unavailable: 'This template was deleted.',
  newName: 'My template',
  bodyHelp: 'A line whose fields are all empty is left out. Wrap words in *stars* for bold.',
  variables: {
    name: 'Their name',
    title: 'Title',
    id: 'Task ID',
    status: 'Status',
    project: 'Project',
    due: 'Due date',
    priority: 'Priority',
    assignees: 'Other assignees',
    checklist: 'Checklist progress',
    subtasks: 'Open subtasks',
    blockedBy: 'Blocked by',
    notes: 'Notes',
    link: 'Link',
  },
  // Pickers (project settings, share sheet)
  pickerTitle: 'WhatsApp template',
  defaultOption: 'Default ({name})',
  projectSection: 'WhatsApp template',
  projectRow: 'This project',
  statusRow: 'Status: {name}',
  projectFootnote: 'Your choice for sharing tasks from this project. Only you see it.',
  // T11
  template: 'Template',
  useForTask: 'Use for this task',
  manage: 'Edit templates',
  checklistDone: '{n} of {m} done',
  /** A long list of subtasks, cut (KD-98). */
  moreSubtasks: '{list} and {n} more',
  moreSubtasksOne: '{list} and {n} more',
  sample: {
    title: 'Buy router',
    id: 'HOME-12',
    project: 'Home setup',
    status: 'In progress',
    priority: 'High',
    name: 'Rajesh',
    assignees: 'Amit',
    checklist: '2 of 5 done',
    subtasks: 'Compare prices, Ask about the warranty',
    notes: 'Get the dual-band one, under 5k',
  },
} as const;

export type ShareTemplatesStrings = typeof en;
export const STS = defineStrings('share-templates', en, { hi, fr, de });
