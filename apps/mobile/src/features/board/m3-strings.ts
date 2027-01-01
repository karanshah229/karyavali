import { defineStrings } from '@/i18n/catalog';

import { de } from './m3-strings.de';
import { fr } from './m3-strings.fr';
import { hi } from './m3-strings.hi';

/**
 * M3 board strings (ux-spec 12A.2–12A.12, 16.2): Linked tasks, Move to project, Make a copy, the
 * view switcher, Table, Calendar and Swimlanes. Feature-local. Never say "link", "mirror",
 * "source" or "Share" here (glossary watch-outs).
 */
const en = {
  // ---------- Linked task (12A.6) ----------
  linked: {
    meta: '{project} · {status}',
    archivedIn: 'Archived in {project}',
    stopped: 'No longer updated',
    followsOriginal: 'Follows its original',
    /** D5: names the original's status, never its type. */
    followsStatus: 'Follows the original: {status}',
    note: 'Linked from {project}. Only its project can change it.',
    openOriginal: 'Open original',
    originalStatus: 'In {project}: {status}',
    originalArchived: 'The original is archived.',
    alsoShown: 'Also shown in {n} other projects',
    alsoShownOne: 'Also shown in 1 other project',
    frozenDeleted: 'This stopped updating on {date} because the original was deleted.',
    frozenNoAccessYou:
      'This stopped updating on {date} because you can no longer see the original.',
    frozenNoAccessName:
      'This stopped updating on {date} because {name} can no longer see the original.',
    refused: "Couldn't add this Linked task. You can't see the original anymore.",
    dismiss: 'Dismiss',
    removedTitle: 'This Linked task was removed',
    removedBody: '{name} removed it from {project} on {date}.',
    removedBodyUnknown: 'It was removed from {project}.',
    restore: 'Restore',
    goBack: 'Go back',
    removeFrom: 'Remove from {project}',
    removeTitle: 'Remove from {project}?',
    removeBody: 'The original stays in {original}. Comments here are removed too.',
    remove: 'Remove',
    cancel: 'Cancel',
    originalDeleteNoteOne: "It's also shown in 1 other project. It will stop updating there.",
    originalDeleteNote: "It's also shown in {n} other projects. It will stop updating there.",
    rowLabel: 'Linked task from {project}. {title}. {status} in {project}. {here} here.',
    rowDue: 'Due {date}.',
    youCanView: 'You can view this task.',
    dueDate: 'Due date',
    none: 'None',
    pin: 'Pin',
    unpin: 'Unpin',
    copyId: 'Copy task ID',
    more: 'More',
    you: 'You',
    someone: 'Someone',
  },

  // ---------- T3 ⋯ M3 section ----------
  menu: {
    move: 'Move to project',
    copy: 'Make a copy',
    showIn: 'Show in another project',
  },

  // ---------- T15 project picker (12A.3) ----------
  picker: {
    addTitle: 'Add to another project',
    moveTitle: 'Move to project',
    done: 'Done',
    cancel: 'Cancel',
    close: 'Close',
    search: 'Search projects',
    onlyYou: 'Only you',
    people: '{n} people',
    onePerson: '1 person',
    added: 'Added',
    alreadyHere: 'Already here',
    viewOnly: 'You can view this project',
    addHelp: 'It shows there and stays up to date. Only its own project can change it.',
    addFootnote:
      "Everyone in the project you pick sees this task's title, status, due date and project name.",
    moveFootnote: 'Comments, History, attachments and time spent move with it.',
    addedTo: 'Added to {project}',
    removedFrom: 'Removed from {project}',
    /** Move: the task's own project, first in the list (KD-2). */
    current: 'This task is here now',
    emptyTitle: 'No other projects',
    emptyBody: 'Make another project to move tasks into it.',
    offline: 'Connect to the internet to move this task.',
    rowSelected: '{name}, {sub}, added',
    rowNotSelected: '{name}, {sub}, not selected',
    rowDimmed: '{name}, {reason}, dimmed',
  },

  // ---------- T18 (12A.4) ----------
  warning: {
    title: 'Show this task in {project}?',
    body: "Everyone in {project} will see this task's title, status and due date, and the name of its project. Its notes, comments and people stay private.",
    add: 'Add',
    cancel: 'Cancel',
  },

  // ---------- T17 task picker (12A.5) ----------
  taskPicker: {
    title: 'Add a task',
    done: 'Done',
    close: 'Close',
    help: 'It shows here and stays up to date. Only its own project can change it.',
    footnote: 'Everyone in {project} sees its title, status, due date and project name.',
    search: 'Search tasks or IDs',
    assigned: 'Assigned to you',
    recent: 'Recent',
    results: 'Tasks',
    alreadyHere: 'Already here',
    cantSee: "You can't see the original",
    nothing: 'Search for a task in your other projects.',
    noResults: 'No tasks match "{q}"',
    count: '{n} tasks',
    countOne: '1 task',
    rowLabel: '{title}, {project}, {status}, {state}',
    selected: 'added',
    notSelected: 'not selected',
    menuItem: 'Add a task from another project',
  },

  // ---------- T19 move (12A.7) ----------
  move: {
    title: 'Move to {project}?',
    goesTo: 'It goes to {status} with a new ID.',
    subtasks: 'Its {n} subtasks move with it.',
    subtasksOne: 'Its 1 subtask moves with it.',
    topLevel: 'It will no longer be a subtask of {id}.',
    tags: "Tags {project} doesn't have are removed: {tags}.",
    /** M4 (12B.18 T19). */
    fields: "Fields {project} doesn't have are removed: {fields}.",
    assigneeOne: "{name} isn't a Member of {project} and will see only their own tasks there.",
    assignees: "{n} assignees aren't Members of {project} and will see only their own tasks there.",
    linked: 'Its Linked tasks in other projects keep following it.',
    confirm: 'Move',
    cancel: 'Cancel',
    moving: 'Moving to {project}…',
    failed: "Couldn't move this task.",
    /** KD-94: it, or an open subtask, has an approver who is someone else. */
    needsApprover:
      "Only the approver of this task and its subtasks, or the project's Owner, can move it.",
    /** KD-91 */
    needsPhoto:
      "This task or a subtask needs a photo. Only its creator or the project's Owner can move it.",
    retry: 'Try again',
    movedAnnouncement: 'Moved to {project}. New ID {id}.',
    movedTo: 'Moved to {project}',
    nowId: 'Now {id}',
    movedTitle: 'This task was moved',
    movedBody: '{name} moved it to a project you can’t see.',
    goBack: 'Go back',
    aStatus: 'the first status',
  },

  // ---------- T16 copy (12A.8) ----------
  copy: {
    title: 'Make a copy',
    create: 'Copy',
    cancel: 'Cancel',
    titleLabel: 'Title',
    project: 'Project',
    include: 'Include',
    subtasks: 'Subtasks ({n})',
    loadingSubtasks: 'Loading subtasks…',
    someSubtasksMissing: 'Some subtasks may not have loaded. Those are left out of the copy.',
    noSubtasksHere: 'Subtasks are left out: you only have access to this task.',
    checklist: 'Checklist ({n})',
    checklistHint: 'Items start unchecked.',
    assignees: 'Assignees',
    assigneesHint: "People who aren't Members of {project} see only their own tasks there.",
    footnote:
      'Notes, priority, tags, dates and repeat are copied. Comments, History, attachments and time spent are not. The copy and the original show each other under Relations.',
    tagsNote: 'Tags not in {project} are left out: {tags}.',
    /** M4 (12B.18 T16). */
    fieldsNote: "Fields {project} doesn't have are left out: {fields}.",
  },

  // ---------- J3 view switcher (12A.9) ----------
  views: {
    label: 'View',
    board: 'Board',
    list: 'List',
    table: 'Table',
    calendar: 'Calendar',
    swimlanes: 'Swimlanes',
  },

  // ---------- J14 / J17 Table (12A.10) ----------
  table: {
    task: 'Task',
    project: 'Project',
    columns: 'Columns',
    status: 'Status',
    due: 'Due date',
    priority: 'Priority',
    assignees: 'Assignees',
    tags: 'Tags',
    start: 'Start date',
    time: 'Time spent',
    subtasks: 'Subtasks',
    created: 'Created',
    updated: 'Updated',
    id: 'ID',
    count: '{n} tasks',
    countOne: '1 task',
    addTask: '+ Add task',
    reset: 'Reset',
    done: 'Done',
    empty: '—',
    sortBy: 'Sort by {column}.',
    sortedAsc: 'Sorted ascending.',
    sortedDesc: 'Sorted descending.',
    projectPart: 'Project {value}',
    statusPart: 'Status {value}',
    duePart: 'Due {value}',
    overdue: 'overdue',
    priorityPart: 'Priority {value}',
    assignedPart: 'Assigned to {value}',
    tagsPart: 'Tags {value}',
    startPart: 'Start {value}',
    timePart: 'Time spent {value}',
    subtasksPart: 'Subtasks {value}',
    createdPart: 'Created {value}',
    updatedPart: 'Updated {value}',
    idPart: 'ID {value}',
    noPriority: 'No priority',
    actions: {
      open: 'Open',
      complete: 'Complete',
      reopen: 'Reopen',
      status: 'Change status',
      due: 'Change due date',
      priority: 'Change priority',
      assignees: 'Change assignees',
    },
  },

  // ---------- J15 Calendar (12A.11) ----------
  calendar: {
    today: 'Today',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    nothingDue: 'Nothing due.',
    addTask: '+ Add task',
    noDate: 'No due date · {n}',
    emptyTitle: 'No due dates yet',
    emptyBody: 'Tasks with a due date show up on the calendar.',
    changeDue: 'Change due date',
    dayLabel: '{date}, {count}',
    tasksOne: '1 task',
    tasks: '{n} tasks',
    noTasks: 'no tasks',
    overdueOne: '1 overdue',
    overdue: '{n} overdue',
    selected: 'selected',
    today_: 'today',
    agendaCount: '{n}',
    rescheduled: 'Due {date}',
  },

  // ---------- J16 Swimlanes (12A.12) ----------
  lanes: {
    title: 'Lanes',
    assignee: 'Assignee',
    priority: 'Priority',
    tag: 'Tag',
    unassigned: 'Unassigned',
    noPriority: 'No priority',
    noTag: 'No tag',
    linked: 'Linked tasks',
    collapseAll: 'Collapse all lanes',
    expandAll: 'Expand all lanes',
    headerLabel: '{name}, {count}, {state}.',
    expanded: 'expanded',
    collapsed: 'collapsed',
    hintCollapse: 'Double-tap to collapse.',
    hintExpand: 'Double-tap to expand.',
    cardPrefix: 'Lane {name}. ',
    you: 'You',
  },
} as const;

export type BoardM3Strings = typeof en;
export const LS = defineStrings('board-m3', en, { hi, fr, de });
