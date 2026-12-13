import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * Templates strings (ux-spec 16.2 rows "J2 / J22 / J23 (M4)" and "J24 (M4)"). Built-in template
 * names and subtitles come from `builtInTemplates(locale)` in @karyavali/shared. Use `fmt()` and
 * `plural()` (pairs such as `tag` / `tags` are the one / other forms).
 */
const en = {
  j2: {
    startFrom: 'Start from a template',
    template: 'Template',
    useBlank: 'Use a blank project',
    /** Parts joined into "Starts with {statuses}, {n} tags, {n} fields and {n} starter tasks." */
    startsWith: 'Starts with {parts}.',
    tags: '{n} tags',
    tag: '{n} tag',
    fields: '{n} fields',
    field: '{n} field',
    starterTasks: '{n} starter tasks',
    starterTask: '{n} starter task',
    and: 'and',
    chosen: '{name} template chosen',
  },
  j22: {
    title: 'Templates',
    back: 'New Project',
    blank: 'Blank project',
    blankSubtitle: 'To do, In progress and Done.',
    starters: 'Starters',
    yours: 'Your templates',
    savedSubtitle: '{statuses} · {tasks}',
    statuses: '{n} statuses',
    status: '{n} status',
    tasks: '{n} tasks',
    task: '{n} task',
    rename: 'Rename template',
    renameAction: 'Rename',
    delete: 'Delete',
    cancel: 'Cancel',
    save: 'Save',
    nameTaken: 'You already have a template called "{name}".',
    done: 'Done',
    namePlaceholder: 'Name',
    deleteTitle: 'Delete "{template}"?',
    deleteBody: "Projects made from it don't change.",
    menuTitle: '{name}',
  },
  j23: {
    statuses: 'Statuses',
    tags: 'Tags',
    fields: 'Fields',
    rules: 'Rules',
    rulesNote: 'Rules that name a person start paused until you choose one.',
    starterTasks: 'Starter tasks · {n}',
    addStarter: 'Add starter tasks',
    subtasks: '{n} subtasks',
    subtask: '{n} subtask',
    checklist: '{done} of {n}',
    use: 'Use template',
    selectOptions: 'Select · {n} options',
  },
  j24: {
    title: 'Save as Template',
    cancel: 'Cancel',
    /** D14: the one Create button of a new template. */
    save: 'Create',
    name: 'Name',
    includes: 'Includes',
    statuses: 'Statuses: {list}',
    tags: '{n} tags',
    tag: '{n} tag',
    fields: '{n} fields',
    field: '{n} field',
    rules: '{n} rules',
    rule: '{n} rule',
    openTasks: 'Open tasks as starter tasks ({n})',
    openTasksDetail:
      'Titles, notes, subtasks, checklists, priority, tags and fields. No people or dates. Notes written by others are included.',
    firstFifty: 'Only the first 50 are saved.',
    footnote:
      'Only you see your templates. People, dates, comments and History are never included.',
    replaceTitle: 'Replace "{name}"?',
    replaceBody: 'Your old template with this name will be replaced.',
    replace: 'Replace',
    limit: 'You have 20 templates. Delete one in New Project → Templates first.',
    saved: 'Saved as a template',
    nameRequired: 'Give the template a name.',
  },
} as const;

export type TemplatesStrings = typeof en;
export const TS = defineStrings('templates', en, { hi, fr, de });
