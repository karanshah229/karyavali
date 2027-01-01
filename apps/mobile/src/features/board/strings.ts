import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * Board / List view strings (ux-spec §16.2 J3, J4, §9.1, §9.2, §17.2). Feature-local until they
 * are merged into src/i18n/en.ts. Use `fmt()` from '@/i18n' for {placeholders}.
 */
const en = {
  views: { board: 'Board', list: 'List', label: 'View' },
  chips: {
    filter: 'Filter',
    dueSoon: 'Due soon',
    overdue: 'Overdue',
    high: 'High priority',
    /** M2: assigned to me (shown when the project has 2+ people). */
    mine: 'Mine',
  },
  more: 'More',
  searchInProject: 'Search in project',
  searchPlaceholder: 'Search in this project',
  cancel: 'Cancel',
  filtered: 'Filtered',
  emptyProject: { title: 'No tasks yet', body: 'Add a task to get started.', action: 'Add task' },
  // KD-103: a project I am in with own tasks only.
  sharedEmpty: {
    title: 'No tasks for you right now',
    body: 'Tasks assigned to you in this project show up here.',
  },
  addFirstTask: 'Add your first task',
  emptyColumn: 'No tasks',
  addTask: '+ Add task',
  addTaskLabel: 'Add task to {status}',
  noResults: {
    title: 'No matching tasks',
    body: 'Try a different word or clear filters.',
    action: 'Clear filters',
  },
  sortedNote: 'Sorted by {sort}. Drag to reorder is off.',
  archivedNote: 'This project is archived.',
  /** J3 footnote for a Viewer (§11 Viewer row, 12.1). */
  viewerNote: 'You can view this project.',
  /** Card menu for a Viewer (F3 Viewer variant). */
  viewerMenuNote: 'You can view this project but not change it.',
  unarchive: 'Unarchive',
  unavailable: {
    title: "This project isn't available",
    body: 'It was archived or you were removed.',
    action: 'Go to Projects',
  },
  /** J3: no answer for the project yet (offline, or the phone is busy); it opens once it loads. */
  stalled: {
    title: "Can't load this project yet",
    body: 'Check your internet connection. It opens by itself once it loads.',
  },
  newTask: 'New task',
  projectMenu: {
    settings: 'Project settings',
    pin: 'Pin project',
    unpin: 'Unpin project',
  },
  columnMenu: {
    /** D5: one "Edit status" (name, position, Counts as done) replaces Rename / Change type. */
    rename: 'Edit status',
    moveLeft: 'Move left',
    moveRight: 'Move right',
    addAfter: 'Add status after',
    delete: 'Delete status',
    archiveDone: 'Archive all done tasks',
    label: 'Status options for {status}',
  },
  archiveDone: {
    title: 'Archive {n} done tasks?',
    titleOne: 'Archive 1 done task?',
    body: 'They move to Archived tasks. You can restore them anytime.',
    confirm: 'Archive',
  },
  card: {
    open: 'Open',
    moveTo: 'Move to',
    moveToStatus: 'Move to {status}',
    moveUp: 'Move up',
    moveDown: 'Move down',
    complete: 'Complete',
    reopen: 'Reopen',
    pin: 'Pin',
    unpin: 'Unpin',
    archive: 'Archive',
    delete: 'Delete',
    pending: 'Pending',
    pendingLabel: 'Not synced yet',
    notSaved: 'Not saved',
    pinned: 'Pinned',
    overdue: 'overdue',
    due: 'Due {date}',
    priority: '{priority} priority',
    subtasks: '{n} of {m} subtasks done',
    checklist: '{n} of {m} checklist items done',
    tags: 'Tags {list}',
    hint: 'Double-tap to open. Actions available.',
    moved: 'Moved to {status}',
    blocked: 'Blocked',
    assignedTo: 'Assigned to {names}',
    progress: '{n} of {m} done',
  },
  deleteTask: {
    title: 'Delete this task?',
    body: 'It will be removed for everyone. Owners and Members can restore it from Deleted tasks.',
    subtasks: 'Its {n} subtasks will be deleted too.',
    confirm: 'Delete',
  },
  /** D15: archiving a task asks first (card menu and task screen). */
  archiveTask: {
    title: 'Archive this task?',
    body: 'It moves to Archived tasks. You can restore it anytime.',
    confirm: 'Archive',
  },
  completeLabel: 'Complete {title}',
  reopenLabel: 'Reopen {title}',
  status: {
    open: 'Not started',
    in_progress: 'In progress',
    done: 'Done',
    strip: '{status}, {n} tasks',
    stripOne: '{status}, 1 task',
    statusesLabel: 'Statuses',
  },
  priority: { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low', none: 'No priority' },
  filters: {
    title: 'Filter and sort',
    /** F-5h: the bar's two sheets (filter icon, sort icon). */
    filterTitle: 'Filter',
    sortTitle: 'Sort',
    done: 'Done',
    /** F-5h: first Assignee option (the former "Mine" chip). */
    me: 'Me',
    sortBy: 'Sort by',
    sort: {
      manual: 'Manual',
      dueAt: 'Due date',
      priority: 'Priority',
      createdAt: 'Created',
      updatedAt: 'Last updated',
      title: 'Title',
    },
    ascending: 'Ascending',
    descending: 'Descending',
    direction: 'Order',
    groupBy: 'Group by',
    group: { status: 'Status', priority: 'Priority', due: 'Due date', tag: 'Tag', none: 'None' },
    /** Screen-reader labels for the group chips, so they differ from the Sort by rows. */
    groupLabel: {
      status: 'Group by status',
      priority: 'Group by priority',
      due: 'Group by due date',
      tag: 'Group by tag',
      none: 'No grouping',
    },
    /** D5: was "Status type"; Not done = Not started + In progress. */
    completionTitle: 'Completion',
    completion: { all: 'All', not_done: 'Not done', done: 'Done' },
    approvalTitle: 'Approval',
    priority: 'Priority',
    due: 'Due',
    dueOptions: {
      any: 'Any',
      overdue: 'Overdue',
      /** F-5h: the former "Due soon" chip (next 3 days). */
      soon: 'Due soon',
      today: 'Today',
      week: 'This week',
      none: 'No due date',
    },
    tags: 'Tags',
    assignee: 'Assignee',
    reset: 'Reset',
    show: 'Show {n} tasks',
    showOne: 'Show 1 task',
    none: 'No tasks match',
    count: '{n} tasks',
  },
  /** Saved filters (ux-spec 12.14, §16.2 "Save filter (M2)"); also used by My Tasks. */
  savedFilters: {
    saveFilter: 'Save filter',
    saveView: 'Save current view',
    section: 'Saved filters',
    dialogTitle: 'Save filter',
    renameTitle: 'Rename',
    namePlaceholder: 'Name',
    save: 'Save',
    cancel: 'Cancel',
    duplicate: 'You already have a filter called "{name}".',
    /** D14: Rename autosaves; Done closes. */
    done: 'Done',
    rename: 'Rename',
    update: 'Update with current filters',
    delete: 'Delete',
    deleteTitle: 'Delete "{name}"?',
    /** My Tasks menu item that opens Rename / Update / Delete for the active saved filter. */
    editFilter: 'Edit "{name}"',
    chipLabel: 'Saved filter, {name}',
    chipHint: 'Long-press for options',
    priority: 'priority',
    noPriority: 'No priority',
    sortedBy: 'Sorted by',
    defaultName: 'My filter',
  },
  collapse: 'Collapse {section}',
  expand: 'Expand {section}',
  /** List view section when Group by is None. */
  listAll: 'Tasks',
} as const;

export type BoardStrings = typeof en;
export const BS = defineStrings('board', en, { hi, fr, de });
