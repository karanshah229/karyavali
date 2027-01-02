/**
 * Stable testIDs for E2E (Maestro) and component tests. Convention: `<screen>.<element>`, kebab-case.
 * The e2e agent writes flows against these names: rename only with a matching flow change.
 *
 * Dynamic ids (rows) are functions; the argument is sanitised to kebab-case.
 *
 * Tabs are native (expo-router NativeTabs) and take no testID: tap them by label
 * ("My Tasks", "Projects", "Search").
 */

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const TestIds = {
  /** O1 Welcome */
  welcome: {
    screen: 'onboarding-welcome.screen',
    title: 'onboarding-welcome.title',
    termsLink: 'onboarding-welcome.terms-link',
    privacyLink: 'onboarding-welcome.privacy-link',
    continue: 'onboarding-welcome.continue',
  },
  /** O2 Phone number */
  phone: {
    screen: 'onboarding-phone.screen',
    title: 'onboarding-phone.title',
    countryButton: 'onboarding-phone.country-button',
    numberInput: 'onboarding-phone.number-input',
    error: 'onboarding-phone.error',
    /** "Send code" */
    continue: 'onboarding-phone.continue',
  },
  /** O3 Country picker (used by O2 and P4) */
  country: {
    screen: 'onboarding-country.screen',
    searchInput: 'onboarding-country.search-input',
    cancel: 'onboarding-country.cancel',
    empty: 'onboarding-country.empty',
    /** Row by ISO region code, e.g. countryRow('IN') -> onboarding-country.row-in */
    row: (region: string) => `onboarding-country.row-${slug(region)}`,
  },
  /** O4 Enter code */
  code: {
    screen: 'onboarding-code.screen',
    title: 'onboarding-code.title',
    sentTo: 'onboarding-code.sent-to',
    change: 'onboarding-code.change',
    /** The single hidden TextInput behind the 6 boxes: type the code here. */
    codeInput: 'onboarding-code.code-input',
    /** Status line: "Checking…" or an error message. */
    status: 'onboarding-code.status',
    resend: 'onboarding-code.resend',
    sendNewCode: 'onboarding-code.send-new-code',
  },
  /** O5 Your profile */
  profileSetup: {
    screen: 'onboarding-profile.screen',
    title: 'onboarding-profile.title',
    avatar: 'onboarding-profile.avatar',
    photoButton: 'onboarding-profile.photo-button',
    nameInput: 'onboarding-profile.name-input',
    nameError: 'onboarding-profile.name-error',
    done: 'onboarding-profile.done',
  },
  /** Photo menu (O5 and P2) */
  photoMenu: {
    sheet: 'photo-menu.sheet',
    takePhoto: 'photo-menu.take-photo',
    choosePhoto: 'photo-menu.choose-photo',
    removePhoto: 'photo-menu.remove-photo',
  },
  /** Session bootstrap (after sign-in, before the shell) */
  session: {
    settingUp: 'session.setting-up',
    error: 'session.error',
    retry: 'session.retry',
    signOut: 'session.sign-out',
  },
  /**
   * Bottom tabs (D3). On Android the tab testID is a view tag Maestro cannot read: Maestro taps a
   * tab by its label ("Settings"); iOS matches this id.
   */
  tabs: {
    settings: 'tab.settings',
    search: 'tab.search',
  },
  /** T1 My Tasks (M0 empty) */
  myTasks: {
    screen: 'my-tasks.screen',
    emptyTitle: 'my-tasks.empty-title',
  },
  /** J1 Projects */
  projects: {
    screen: 'projects.screen',
    list: 'projects.list',
    skeleton: 'projects.skeleton',
    stillLoading: 'projects.still-loading',
    emptyTitle: 'projects.empty-title',
    /** Row by project id, e.g. projectRow('personal_abc') -> projects.row-personal-abc */
    row: (projectId: string) => `projects.row-${slug(projectId)}`,
    /** The Personal project row, whatever the pid. */
    personalRow: 'projects.row-personal',
  },
  /** X1 Search (M0 placeholder) */
  search: {
    screen: 'search.screen',
    emptyTitle: 'search.empty-title',
  },
  /** P1 Settings (Settings tab root) */
  profile: {
    screen: 'profile.screen',
    headerCard: 'profile.header-card',
    name: 'profile.name',
    phone: 'profile.phone',
    peopleRow: 'profile.people-row',
    appearanceRow: 'profile.appearance-row',
    aboutRow: 'profile.about-row',
    /** KD-94: who approves in everything you own. */
    approverRow: 'profile.approver-row',
    approverSheet: 'profile.approver-sheet',
    approverNote: 'profile.approver-note',
    approverCallout: 'profile.approver-callout',
    /** 'none' or a personId. */
    approverOption: (key: string) => `profile.approver-${slug(key)}`,
    /** KD-101: where a new task outside a project starts. */
    defaultProjectRow: 'profile.default-project-row',
    defaultProjectSheet: 'profile.default-project-sheet',
    defaultProjectOption: (projectId: string) => `profile.default-project-${slug(projectId)}`,
    /** KD-98: "9 h ago" or "31 Dec 08:20". */
    timeStyleRow: 'profile.time-style-row',
    timeStyleSheet: 'profile.time-style-sheet',
    timeStyleOption: (style: string) => `profile.time-style-${slug(style)}`,
    signOut: 'profile.sign-out',
    signOutConfirm: 'profile.sign-out-confirm',
    signOutCancel: 'profile.sign-out-cancel',
    signOutBlocked: 'profile.sign-out-blocked',
  },
  /** P17 Delete account (KD-36) */
  deleteAccount: {
    row: 'profile.delete-account-row',
    screen: 'delete-account.screen',
    checking: 'delete-account.checking',
    checkFailed: 'delete-account.check-failed',
    retry: 'delete-account.retry',
    deleted: 'delete-account.deleted',
    handOver: 'delete-account.hand-over',
    leave: 'delete-account.leave',
    stays: 'delete-account.stays',
    export: 'delete-account.export',
    continue: 'delete-account.continue',
    offline: 'delete-account.offline',
    dialog: 'delete-account.dialog',
    input: 'delete-account.input',
    error: 'delete-account.error',
    cancel: 'delete-account.cancel',
    confirm: 'delete-account.confirm',
  },
  /** P2 Edit profile */
  editProfile: {
    screen: 'edit-profile.screen',
    avatar: 'edit-profile.avatar',
    photoButton: 'edit-profile.photo-button',
    nameInput: 'edit-profile.name-input',
    nameError: 'edit-profile.name-error',
    phoneRow: 'edit-profile.phone-row',
    photoError: 'edit-profile.photo-error',
    cancel: 'edit-profile.cancel',
    save: 'edit-profile.save',
    removePhotoConfirm: 'edit-profile.remove-photo-confirm',
  },
  /** P3 People */
  people: {
    screen: 'people.screen',
    addButton: 'people.add-button',
    searchInput: 'people.search-input',
    list: 'people.list',
    permissionCard: 'people.permission-card',
    allowContacts: 'people.allow-contacts',
    addByPhone: 'people.add-by-phone',
    /** The empty state's "Add by phone number". */
    emptyAdd: 'people.empty-add',
    openSettings: 'people.open-settings',
    webNames: 'people.web-names',
    pickContacts: 'people.pick-contacts',
    limitedRow: 'people.limited-row',
    chooseMore: 'people.choose-more',
    sectionOn: 'people.section-on',
    sectionNotOn: 'people.section-not-on',
    checking: 'people.checking',
    skeleton: 'people.skeleton',
    matchError: 'people.match-error',
    retry: 'people.retry',
    noneOnApp: 'people.none-on-app',
    offline: 'people.offline',
    emptyTitle: 'people.empty-title',
    refresh: 'people.refresh',
    /** Row by E.164 number, e.g. peopleRow('+919000000001') -> people.row-919000000001 */
    row: (phoneE164: string) => `people.row-${slug(phoneE164)}`,
  },
  /** P4 Add by phone number */
  addPerson: {
    screen: 'add-person.screen',
    countryButton: 'add-person.country-button',
    numberInput: 'add-person.number-input',
    nameInput: 'add-person.name-input',
    error: 'add-person.error',
    duplicate: 'add-person.duplicate',
    duplicateShow: 'add-person.duplicate-show',
    cancel: 'add-person.cancel',
    add: 'add-person.add',
  },
  /** P5 Appearance */
  appearance: {
    screen: 'appearance.screen',
    system: 'appearance.option-system',
    light: 'appearance.option-light',
    dark: 'appearance.option-dark',
  },
  /** P6 About */
  about: {
    screen: 'about.screen',
    version: 'about.version',
    update: 'about.update',
    sourceCode: 'about.source-code',
    privacy: 'about.privacy',
    terms: 'about.terms',
  },

  // ---------------------------------------------------------------------------------------------
  // M1 · mobile-task section (T1 My Tasks, T3–T9 task detail and pickers, X1 Search, History).
  // Owned by mobile-task; other agents add their ids in their own section.
  // ---------------------------------------------------------------------------------------------

  /** T1 My Tasks (M1): sectioned list. M0 ids above (`myTasks.screen`, `.emptyTitle`) stay. */
  myTasksList: {
    list: 'my-tasks.list',
    skeleton: 'my-tasks.skeleton',
    emptyAllDone: 'my-tasks.empty-all-done',
    addFirstTask: 'my-tasks.add-first-task',
    fab: 'my-tasks.fab',
    /** Completion (KD-10.7): "All" keeps the former switch's id; "Not done" is `completed-off`. */
    completedToggle: 'my-tasks.completed-toggle',
    completedOff: 'my-tasks.completed-off',
    /** F-4b/F-4c: date in the header, Filter sheet (Show) and Sort sheet (Sort by, Group by). */
    date: 'my-tasks.date',
    filterSheet: 'my-tasks.filter-sheet',
    show: (key: string) => `my-tasks.show-${slug(key)}`,
    sortBy: (key: string) => `my-tasks.sort-${slug(key)}`,
    groupBy: (key: string) => `my-tasks.group-${slug(key)}`,
    noMatch: 'my-tasks.no-match',
    /** KD-90: nothing in the picked projects or people. */
    noneFiltered: 'my-tasks.none-filtered',
    clearFilters: 'my-tasks.clear-filters',
    /** Section header by key: overdue, today, upcoming, no-date, pinned, completed, project-<id>. */
    section: (key: string) => `my-tasks.section-${slug(key)}`,
    /** Row by task id. */
    row: (taskId: string) => `my-tasks.row-${slug(taskId)}`,
    /** KD-68: ⋯ in the header, its menu, and the Board with one column per project. */
    moreButton: 'my-tasks.more',
    menu: 'my-tasks.menu',
    board: 'my-tasks.board',
    /** What scrolls sideways. */
    boardColumns: 'my-tasks.board-columns',
    column: (projectId: string) => `my-tasks.column-${slug(projectId)}`,
    /** The person icon of a project where I only have single tasks. */
    columnShared: (projectId: string) => `my-tasks.column-shared-${slug(projectId)}`,
    stripItem: (projectId: string) => `my-tasks.strip-${slug(projectId)}`,
    addTask: (projectId: string) => `my-tasks.add-task-${slug(projectId)}`,
    card: (taskId: string) => `my-tasks.card-${slug(taskId)}`,
    /** KD-68: the Table; its parts have the `table.*` ids of a project's Table. */
    table: 'my-tasks.table',
    calendar: 'my-tasks.calendar',
  },
  /** Task row (9.2) used by My Tasks and Search. */
  taskRow: {
    circle: (taskId: string) => `task-row.circle-${slug(taskId)}`,
    projectChip: (taskId: string) => `task-row.project-${slug(taskId)}`,
  },
  /** T3 Task detail */
  task: {
    screen: 'task.screen',
    skeleton: 'task.skeleton',
    more: 'task.more',
    menu: 'task.menu',
    menuPin: 'task.menu-pin',
    menuCopyId: 'task.menu-copy-id',
    menuArchive: 'task.menu-archive',
    menuDelete: 'task.menu-delete',
    /** KD-39: ⋯ "Nudge" and the "Send on WhatsApp" offer after it. */
    menuNudge: 'task.menu-nudge',
    nudgeWhatsApp: 'task.nudge-whatsapp',
    deleteConfirm: 'task.delete-confirm',
    deleteCancel: 'task.delete-cancel',
    breadcrumbProject: 'task.breadcrumb-project',
    shortId: 'task.short-id',
    pendingChip: 'task.pending-chip',
    parentLink: 'task.parent-link',
    circle: 'task.circle',
    title: 'task.title',
    titleInput: 'task.title-input',
    titleError: 'task.title-error',
    statusPill: 'task.status-pill',
    statusMenu: 'task.status-menu',
    statusOption: (columnId: string) => `task.status-option-${slug(columnId)}`,
    dueRow: 'task.due-row',
    startRow: 'task.start-row',
    priorityRow: 'task.priority-row',
    priorityMenu: 'task.priority-menu',
    priorityOption: (level: string) => `task.priority-option-${slug(level)}`,
    tagsRow: 'task.tags-row',
    description: 'task.description',
    descriptionInput: 'task.description-input',
    descriptionCounter: 'task.description-counter',
    subtasksHeader: 'task.subtasks-header',
    subtaskRow: (taskId: string) => `task.subtask-${slug(taskId)}`,
    subtaskCircle: (taskId: string) => `task.subtask-circle-${slug(taskId)}`,
    addSubtask: 'task.add-subtask',
    addSubtaskInput: 'task.add-subtask-input',
    depthNote: 'task.depth-note',
    checklistHeader: 'task.checklist-header',
    checklistItem: (itemId: string) => `task.checklist-${slug(itemId)}`,
    checklistCheckbox: (itemId: string) => `task.checklist-checkbox-${slug(itemId)}`,
    checklistDelete: (itemId: string) => `task.checklist-delete-${slug(itemId)}`,
    addItem: 'task.add-item',
    addItemInput: 'task.add-item-input',
    addDetails: 'task.add-details',
    addDetailsMenu: 'task.add-details-menu',
    addDetailsTags: 'task.add-details-tags',
    archivedBanner: 'task.archived-banner',
    unarchive: 'task.unarchive',
    syncError: 'task.sync-error',
    syncErrorCopy: 'task.sync-error-copy',
    syncErrorDismiss: 'task.sync-error-dismiss',
    deletedState: 'task.deleted-state',
    restore: 'task.restore',
    unavailable: 'task.unavailable',
    footer: 'task.footer',
    // F-4d (owner feedback 2026-12-12): Project row, checklist ⋯ → Delete checklist.
    projectRow: 'task.project-row',
    checklistOptions: 'task.checklist-options',
    checklistMenu: 'task.checklist-menu',
    checklistDeleteAll: 'task.checklist-menu-delete',
    checklistDeleteConfirm: 'task.checklist-menu-delete-confirm',
    checklistDeleteCancel: 'task.checklist-menu-delete-cancel',
    /** D15: deleting one checklist item asks first. */
    checklistItemDeleteConfirm: 'task.checklist-item-delete-confirm',
  },
  /** T5 Date picker sheet */
  datePicker: {
    sheet: 'date-picker.sheet',
    done: 'date-picker.done',
    today: 'date-picker.today',
    tomorrow: 'date-picker.tomorrow',
    nextWeek: 'date-picker.next-week',
    noDate: 'date-picker.no-date',
    calendar: 'date-picker.calendar',
    timeToggle: 'date-picker.time-toggle',
    time: 'date-picker.time',
    startAfterDue: 'date-picker.start-after-due',
    moveByDays: 'date-picker.move-by-days',
  },
  /** T7 Tag picker sheet */
  tagPicker: {
    sheet: 'tag-picker.sheet',
    search: 'tag-picker.search',
    create: 'tag-picker.create',
    done: 'tag-picker.done',
    row: (tagId: string) => `tag-picker.row-${slug(tagId)}`,
  },
  /** T9 Description editor toolbar */
  editor: {
    toolbar: 'editor.toolbar',
    bold: 'editor.bold',
    italic: 'editor.italic',
    bulleted: 'editor.bulleted',
    numbered: 'editor.numbered',
    heading: 'editor.heading',
    /** KD-11: the H1–H4 row the Heading button opens; levels are `editor.heading-level-{n}`. */
    headingLevels: 'editor.heading-levels',
    headingLevel: 'editor.heading-level',
    /** KD-8: phones, while the clipboard holds an image. */
    pasteImage: 'editor.paste-image',
    /** KD-8: "Added to Attachments" and error lines under the notes box after a paste. */
    pasteNote: 'editor.paste-note',
    done: 'editor.done',
  },
  /** History (T3 section and T8 full screen) */
  history: {
    section: 'history.section',
    skeleton: 'history.skeleton',
    showAll: 'history.show-all',
    screen: 'history.screen',
    filter: 'history.filter',
    filterOption: (key: string) => `history.filter-${slug(key)}`,
    waitingGroup: 'history.waiting-group',
    empty: 'history.empty',
    entry: (key: string) => `history.entry-${slug(key)}`,
    detail: 'history.detail',
  },
  /** X1 Search (M1). M0 ids above (`search.screen`, `.emptyTitle`) stay. */
  searchTab: {
    input: 'search.input',
    clear: 'search.clear',
    recentHeader: 'search.recent-header',
    recentClear: 'search.recent-clear',
    recentRow: (index: number) => `search.recent-${index}`,
    scope: (key: string) => `search.scope-${slug(key)}`,
    projectsSection: 'search.projects-section',
    projectsShowAll: 'search.projects-show-all',
    tasksSection: 'search.tasks-section',
    projectRow: (projectId: string) => `search.project-${slug(projectId)}`,
    taskRow: (taskId: string) => `search.task-${slug(taskId)}`,
    goToId: 'search.go-to-id',
    noResults: 'search.no-results',
    clearFilters: 'search.clear-filters',
  },

  // ---------------------------------------------------------------------------------------------
  // M2a · mobile-task section (T3 shared work, comments, relations, T12, T13). ux-spec 12.4–12.8.
  // ---------------------------------------------------------------------------------------------

  /** T3 additions in M2a (12.4.11). Existing `task.circle` is both the circle and the ring. */
  taskCollab: {
    assigneesRow: 'task.assignees-row',
    assignee: (personId: string) => `task.assignee-${slug(personId)}`,
    /** Queued dormant assignee (offline, F2); `personKey` is the E.164 number. */
    pendingAssignee: (personKey: string) => `task.pending-assignee-${slug(personKey)}`,
    pendingAssigneeRetry: (personKey: string) => `task.pending-assignee-retry-${slug(personKey)}`,
    completionMode: 'task.completion-mode',
    completionModeAny: 'task.completion-mode-any',
    completionModeAll: 'task.completion-mode-all',
    partRow: (personId: string) => `task.part-row-${slug(personId)}`,
    partMarkDone: 'task.part-mark-done',
    partMarkNotDone: 'task.part-mark-not-done',
    partsShowAll: 'task.parts-show-all',
    completeEveryoneConfirm: 'task.complete-everyone-confirm',
    completeEveryoneCancel: 'task.complete-everyone-cancel',
    progressRing: 'task.progress-ring',
    blockedBadge: 'task.blocked-badge',
    relationsHeader: 'task.relations-header',
    relation: (relationId: string) => `task.relation-${slug(relationId)}`,
    relationRemove: (relationId: string) => `task.relation-remove-${slug(relationId)}`,
    /** D15: Remove relation asks first. */
    relationRemoveConfirm: 'task.relation-remove-confirm',
    relationHidden: (relationId: string) => `task.relation-hidden-${slug(relationId)}`,
    addRelation: 'task.add-relation',
    relationMenu: 'task.relation-menu',
    menuUnassignMe: 'task.menu-unassign-me',
    unassignConfirm: 'task.unassign-confirm',
    unassignCancel: 'task.unassign-cancel',
    activityComments: 'task.activity-comments',
    activityHistory: 'task.activity-history',
    copyComment: 'task.copy-comment',
    assigneePicker: 'task.assignee-picker',
  },
  /** T3 comment composer (12.4.7). Attachments arrive in M2b. */
  composer: {
    field: 'composer.field',
    send: 'composer.send',
    contextBar: 'composer.context-bar',
    contextCancel: 'composer.context-cancel',
    counter: 'composer.counter',
    error: 'composer.error',
    mentionList: 'composer.mention-list',
    mention: (personId: string) => `composer.mention-${slug(personId)}`,
    mentionWarning: 'composer.mention-warning',
    mentionAddSend: 'composer.mention-add-send',
    mentionSendAnyway: 'composer.mention-send-anyway',
    mentionEdit: 'composer.mention-edit',
    viewerNote: 'composer.viewer-note',
    /** KD-38: the bar that pins the composer under the task while Comments is selected. */
    dock: 'composer.dock',
  },
  /** T3 Comments (12.4.8). Emoji keys: thumbs-up, heart, laugh, party, surprised, thanks. */
  comments: {
    list: 'comments.list',
    empty: 'comments.empty',
    skeleton: 'comments.skeleton',
    showEarlier: 'comments.show-earlier',
    row: (commentId: string) => `comments.row-${slug(commentId)}`,
    reply: (commentId: string) => `comments.reply-${slug(commentId)}`,
    showReplies: (commentId: string) => `comments.show-replies-${slug(commentId)}`,
    reaction: (commentId: string, key: string) =>
      `comments.reaction-${slug(commentId)}-${slug(key)}`,
    menu: 'comments.menu',
    menuReply: 'comments.menu-reply',
    menuCopy: 'comments.menu-copy',
    menuEdit: 'comments.menu-edit',
    menuDelete: 'comments.menu-delete',
    react: (key: string) => `comments.react-${slug(key)}`,
    deleteConfirm: 'comments.delete-confirm',
    deleteCancel: 'comments.delete-cancel',
    deletedPlaceholder: (commentId: string) => `comments.deleted-placeholder-${slug(commentId)}`,
    reactionsSheet: 'comments.reactions-sheet',
    sending: (commentId: string) => `comments.sending-${slug(commentId)}`,
  },
  /** T12 Add relation (12.7) */
  addRelation: {
    sheet: 'add-relation.sheet',
    cancel: 'add-relation.cancel',
    type: (key: string) => `add-relation.type-${slug(key)}`,
    search: 'add-relation.search',
    section: (key: string) => `add-relation.section-${slug(key)}`,
    row: (taskId: string) => `add-relation.row-${slug(taskId)}`,
    empty: 'add-relation.empty',
  },
  /** T13 Complete while blocked (12.8) */
  completeBlocked: {
    dialog: 'complete-blocked.dialog',
    confirm: 'complete-blocked.confirm',
    cancel: 'complete-blocked.cancel',
  },
  /** Cards, rows, My Tasks and Search in M2a (12.15). */
  collabMeta: {
    blockedBadge: (taskId: string) => `task-meta.blocked-${slug(taskId)}`,
    facepile: (taskId: string) => `task-meta.facepile-${slug(taskId)}`,
    searchTaskOnlyChip: (taskId: string) => `search.task-only-chip-${slug(taskId)}`,
  },

  // ---------------------------------------------------------------------------------------------
  // M1 board (mobile-board): projects, project screen, Board/List views, settings, quick add.
  // ---------------------------------------------------------------------------------------------

  /** J1 Projects, M1 additions (rows keep `projects.row-*`). */
  projectsList: {
    pinnedSection: 'projects.pinned-section',
    projectsSection: 'projects.projects-section',
    hint: 'projects.hint',
    archivedRow: 'projects.archived-row',
    newProject: 'projects.new-project',
    emptyNewProject: 'projects.empty-new-project',
    menuPin: 'projects.menu-pin',
    menuSettings: 'projects.menu-settings',
    menuArchive: 'projects.menu-archive',
    /** KD-79: the "Shared tasks" line of a project I only have tasks in. */
    sharedRow: (projectId: string) => `projects.shared-${slug(projectId)}`,
    /** Letters or emoji inside every project icon (a11y allowlist: fixed-size badge). */
    iconLetters: 'projects.icon-letters',
  },
  /** J2 New project */
  newProject: {
    screen: 'new-project.screen',
    cancel: 'new-project.cancel',
    create: 'new-project.create',
    iconPreview: 'new-project.icon-preview',
    color: (name: string) => `new-project.color-${slug(name)}`,
    lettersMode: 'new-project.letters-mode',
    emojiMode: 'new-project.emoji-mode',
    emojiInput: 'new-project.emoji-input',
    nameInput: 'new-project.name-input',
    descriptionInput: 'new-project.description-input',
    discardConfirm: 'new-project.discard-confirm',
    discardCancel: 'new-project.discard-cancel',
  },
  /** J3 Project screen */
  project: {
    screen: 'project.screen',
    title: 'project.title',
    searchInput: 'project.search-input',
    moreButton: 'project.more-button',
    /** The ⋯ menu sheet; `project.menu-divider-1` is its project-actions group (KD-5). */
    menu: 'project.menu',
    viewBoard: 'project.view-board',
    viewList: 'project.view-list',
    /** The search row, or the selection bar, and the notes under it. */
    subHeader: 'project.sub-header',
    sortedNote: 'project.sorted-note',
    archivedNote: 'project.archived-note',
    viewerNote: 'project.viewer-note',
    unarchive: 'project.unarchive',
    noResults: 'project.no-results',
    clearFilters: 'project.clear-filters',
    emptyTitle: 'project.empty-title',
    emptyAddTask: 'project.empty-add-task',
    unavailable: 'project.unavailable',
    /** KD-79: the list of a project I only have tasks in. */
    sharedList: 'project.shared-list',
    /** KD-103: such a project without a task of mine. */
    sharedEmpty: 'project.shared-empty',
    goToProjects: 'project.go-to-projects',
    stalled: 'project.stalled',
    fab: 'project.fab',
    menuSettings: 'project.menu-settings',
    menuPin: 'project.menu-pin',
    /** KD-49 "Nudge everyone", its confirm, the WhatsApp offer and list. */
    menuNudgeEveryone: 'project.menu-nudge-everyone',
    nudgeEveryoneConfirm: 'project.nudge-everyone-confirm',
    nudgeEveryoneCancel: 'project.nudge-everyone-cancel',
    nudgeEveryoneWhatsApp: 'project.nudge-everyone-whatsapp',
    nudgeWhatsAppSheet: 'project.nudge-whatsapp-sheet',
    nudgeWhatsAppRow: (personId: string) => `project.nudge-whatsapp-${slug(personId)}`,
    skeleton: 'project.skeleton',
    tasksSkeleton: 'project.tasks-skeleton',
  },
  /** Board view */
  board: {
    view: 'board.view',
    stripItem: (columnId: string) => `board.strip-${slug(columnId)}`,
    column: (columnId: string) => `board.column-${slug(columnId)}`,
    columnMenu: (columnId: string) => `board.column-menu-${slug(columnId)}`,
    columnEmpty: (columnId: string) => `board.column-empty-${slug(columnId)}`,
    addTask: (columnId: string) => `board.add-task-${slug(columnId)}`,
    addFirstTask: 'board.add-first-task',
    card: (taskId: string) => `board.card-${slug(taskId)}`,
    dragGhost: 'board.drag-ghost',
    archiveDoneConfirm: 'board.archive-done-confirm',
    columnMenuItem: (key: string) => `board.column-menu-item-${slug(key)}`,
  },
  /** List view */
  listView: {
    view: 'list-view.view',
    section: (key: string) => `list-view.section-${slug(key)}`,
    row: (taskId: string) => `list-view.row-${slug(taskId)}`,
    circle: (taskId: string) => `list-view.circle-${slug(taskId)}`,
    addTask: (key: string) => `list-view.add-task-${slug(key)}`,
  },
  /** Card / row context menu and Move to */
  taskMenu: {
    open: 'task-menu.open',
    select: 'task-menu.select',
    moveTo: 'task-menu.move-to',
    complete: 'task-menu.complete',
    pin: 'task-menu.pin',
    archive: 'task-menu.archive',
    delete: 'task-menu.delete',
    moveUp: 'task-menu.move-up',
    moveDown: 'task-menu.move-down',
    status: (columnId: string) => `task-menu.status-${slug(columnId)}`,
    deleteConfirm: 'task-menu.delete-confirm',
    deleteCancel: 'task-menu.delete-cancel',
    /** D15: Archive asks first (card menu and task screen). */
    archiveConfirm: 'task-menu.archive-confirm',
  },
  /** KD-48 selecting tasks: the bar in place of search, filter and sort, More, and the ticks. */
  bulk: {
    selectButton: (place: string) => `${place}.select-button`,
    bar: 'bulk.bar',
    stop: 'bulk.stop',
    count: 'bulk.count',
    filtered: 'bulk.filtered',
    selectAll: 'bulk.select-all',
    selectAllIn: (key: string) => `bulk.select-all-${slug(key)}`,
    complete: 'bulk.complete',
    changeStatus: 'bulk.change-status',
    archive: 'bulk.archive',
    delete: 'bulk.delete',
    restore: 'bulk.restore',
    assign: 'bulk.assign',
    nudge: 'bulk.nudge',
    nudgeWhatsApp: 'bulk.nudge-whatsapp',
    share: 'bulk.share',
    move: 'bulk.move',
    copy: 'bulk.copy',
    showIn: 'bulk.show-in',
    export: 'bulk.export',
    copySheet: 'bulk.copy-sheet',
    copyNote: 'bulk.copy-note',
    copyOffline: 'bulk.copy-offline',
    unassign: 'bulk.unassign',
    unassignMe: 'bulk.unassign-me',
    unassignSheet: 'bulk.unassign-sheet',
    unassignRow: (personId: string) => `bulk.unassign-row-${slug(personId)}`,
    unassignDone: 'bulk.unassign-done',
    due: 'bulk.due',
    priority: 'bulk.priority',
    tags: 'bulk.tags',
    pin: 'bulk.pin',
    moveDaysSheet: 'bulk.move-days-sheet',
    moveDaysTo: (key: 'later' | 'earlier') => `bulk.move-days-${key}`,
    moveDaysCount: 'bulk.move-days-count',
    moveDaysQuick: (n: number) => `bulk.move-days-${n}`,
    moveDaysDone: 'bulk.move-days-done',
    more: 'bulk.more',
    moreSheet: 'bulk.more-sheet',
    statusSheet: 'bulk.status-sheet',
    tick: (taskId: string) => `bulk.tick-${slug(taskId)}`,
    confirm: 'bulk.confirm',
    confirmCancel: 'bulk.confirm-cancel',
    /** The tasks behind a "many tasks" Inbox row. */
    listScreen: 'bulk-list.screen',
    listRow: (taskId: string) => `bulk-list.row-${slug(taskId)}`,
  },
  /** J4 Filter and sort */
  filters: {
    sheet: 'filters.sheet',
    sort: (key: string) => `filters.sort-${slug(key)}`,
    /** The Order group (KD-10.7); its rows are `directionTo('asc' | 'desc')`. */
    direction: 'filters.direction',
    directionTo: (dir: 'asc' | 'desc') => `filters.direction-${dir}`,
    group: (key: string) => `filters.group-${slug(key)}`,
    category: (key: string) => `filters.category-${slug(key)}`,
    approval: (key: 'all' | 'waiting') => `filters.approval-${key}`,
    priority: (key: string) => `filters.priority-${slug(key)}`,
    due: (key: string) => `filters.due-${slug(key)}`,
    tag: (tagId: string) => `filters.tag-${slug(tagId)}`,
    /** M2 People filter chip by personId. */
    assignee: (personId: string) => `filters.assignee-${slug(personId)}`,
    /** KD-90: Project and People in the My Tasks and Search filters (a row that opens its choices). */
    projects: {
      row: 'filters.projects',
      search: 'filters.projects-search',
      option: (projectId: string) => `filters.project-${slug(projectId)}`,
    },
    people: {
      row: 'filters.people',
      search: 'filters.people-search',
      option: (personId: string) => `filters.person-${slug(personId)}`,
    },
    reset: 'filters.reset',
    show: 'filters.show',
  },
  /** J5 Project settings */
  projectSettings: {
    screen: 'project-settings.screen',
    iconRow: 'project-settings.icon-row',
    nameInput: 'project-settings.name-input',
    nameError: 'project-settings.name-error',
    descriptionInput: 'project-settings.description-input',
    colorRow: 'project-settings.color-row',
    colorSheet: 'project-settings.color-sheet',
    color: (name: string) => `project-settings.color-${slug(name)}`,
    completionHelp: 'project-settings.completion-help',
    leave: 'project-settings.leave',
    leaveConfirm: 'project-settings.leave-confirm',
    leaveCancel: 'project-settings.leave-cancel',
    statusesRow: 'project-settings.statuses-row',
    tagsRow: 'project-settings.tags-row',
    archivedTasksRow: 'project-settings.archived-tasks-row',
    deletedTasksRow: 'project-settings.deleted-tasks-row',
    archive: 'project-settings.archive',
    archiveConfirm: 'project-settings.archive-confirm',
    created: 'project-settings.created',
  },
  /** J6 Statuses */
  statuses: {
    screen: 'statuses.screen',
    row: (columnId: string) => `statuses.row-${slug(columnId)}`,
    moveUp: (columnId: string) => `statuses.move-up-${slug(columnId)}`,
    moveDown: (columnId: string) => `statuses.move-down-${slug(columnId)}`,
    add: 'statuses.add',
    rule: 'statuses.rule',
    deleteTarget: (columnId: string) => `statuses.delete-target-${slug(columnId)}`,
    deleteConfirm: 'statuses.delete-confirm',
  },
  /** J7 Edit status */
  editStatus: {
    sheet: 'edit-status.sheet',
    nameInput: 'edit-status.name-input',
    /** D5: Position chips (`first` or a status id) and the "Counts as done" switch. */
    position: (key: string) => `edit-status.position-${slug(key)}`,
    countsAsDone: 'edit-status.counts-as-done',
    countsAsDoneHelp: 'edit-status.counts-as-done-help',
    /** The × in the sheet header (KD-10.6). */
    cancel: 'edit-status.cancel',
    /** "Done" in the header of Edit status (it saves as you go). */
    done: 'edit-status.done',
    save: 'edit-status.save',
    delete: 'edit-status.delete',
    /** D14: Add status keeps one Add; Edit status autosaves. */
    add: 'edit-status.add',
    nameReverted: 'edit-status.name-reverted',
  },
  /** J8 Tags */
  tags: {
    screen: 'tags.screen',
    row: (tagId: string) => `tags.row-${slug(tagId)}`,
    newTag: 'tags.new-tag',
    nameInput: 'tags.name-input',
    color: (name: string) => `tags.color-${slug(name)}`,
    save: 'tags.save',
    /** The × in the New tag sheet header (KD-10.6). */
    cancel: 'tags.cancel',
    /** "Done" in the Edit tag sheet header (it saves as you go). */
    done: 'tags.done',
    delete: 'tags.delete',
    deleteConfirm: 'tags.delete-confirm',
    emptyTitle: 'tags.empty-title',
    /** F-5s: the floating "+" and the empty-state button, as J18 Fields. */
    add: 'tags.add',
    emptyAdd: 'tags.empty-add',
    /** D14: an emptied tag name goes back with this message. */
    nameReverted: 'tags.name-reverted',
  },
  /** J9 Archived tasks */
  archivedTasks: {
    screen: 'archived-tasks.screen',
    row: (taskId: string) => `archived-tasks.row-${slug(taskId)}`,
    restore: (taskId: string) => `archived-tasks.restore-${slug(taskId)}`,
    /** Right-click menu of a row (KD-58). */
    menuItem: (key: string) => `archived-tasks.menu-${slug(key)}`,
    emptyTitle: 'archived-tasks.empty-title',
  },
  /** J10 Deleted tasks */
  deletedTasks: {
    screen: 'deleted-tasks.screen',
    row: (taskId: string) => `deleted-tasks.row-${slug(taskId)}`,
    restore: (taskId: string) => `deleted-tasks.restore-${slug(taskId)}`,
    menuItem: (key: string) => `deleted-tasks.menu-${slug(key)}`,
    nonOwner: 'deleted-tasks.non-owner',
    emptyTitle: 'deleted-tasks.empty-title',
  },
  /** J11 Archived projects */
  archivedProjects: {
    screen: 'archived-projects.screen',
    row: (projectId: string) => `archived-projects.row-${slug(projectId)}`,
    unarchive: (projectId: string) => `archived-projects.unarchive-${slug(projectId)}`,
    emptyTitle: 'archived-projects.empty-title',
  },
  /** New task: T3 as a draft (D7/D8, F-4d i; replaces T2 Quick add) */
  newTask: {
    screen: 'new-task.screen',
    fab: 'new-task.fab',
    addAnother: 'new-task.add-another',
    projectMenu: 'new-task.project-menu',
    projectOption: (projectId: string) => `new-task.project-option-${slug(projectId)}`,
    notReady: 'new-task.not-ready',
    archivedNotice: 'new-task.archived-notice',
    unarchive: 'new-task.unarchive',
  },

  // ---------------------------------------------------------------------------------------------
  // M2a · mobile-people section (J12 Members, J13 Member history, T10 People picker, invites,
  // facepiles, J5 People). Owned by mobile-people.
  // ---------------------------------------------------------------------------------------------

  /** J12 Members */
  members: {
    screen: 'members.screen',
    add: 'members.add',
    section: (key: 'members' | 'task-only' | 'history') => `members.section-${key}`,
    row: (personId: string) => `members.row-${slug(personId)}`,
    pending: (personId: string) => `members.pending-${slug(personId)}`,
    error: (personId: string) => `members.error-${slug(personId)}`,
    retry: (personId: string) => `members.retry-${slug(personId)}`,
    menu: 'members.menu',
    menuRole: (role: 'member' | 'viewer') => `members.menu-role-${role}`,
    menuRemove: 'members.menu-remove',
    menuSendInvite: 'members.menu-send-invite',
    menuAddMember: 'members.menu-add-member',
    menuAddViewer: 'members.menu-add-viewer',
    menuShowTasks: 'members.menu-show-tasks',
    menuLeave: 'members.menu-leave',
    removeConfirm: 'members.remove-confirm',
    removeUnassign: 'members.remove-unassign',
    removeCancel: 'members.remove-cancel',
    leave: 'members.leave',
    leaveConfirm: 'members.leave-confirm',
    transfer: 'members.transfer',
    transferRow: (personId: string) => `members.transfer-row-${slug(personId)}`,
    transferConfirm: 'members.transfer-confirm',
    transferOffline: 'members.transfer-offline',
    historyShowAll: 'members.history-show-all',
    onlyYouHint: 'members.only-you-hint',
    skeleton: 'members.skeleton',
    unavailable: 'members.unavailable',
  },
  /** J13 Member history */
  memberHistory: {
    screen: 'member-history.screen',
    entry: (key: string) => `member-history.entry-${slug(key)}`,
    empty: 'member-history.empty',
    filter: 'member-history.filter',
    filterOption: (key: 'all' | 'people' | 'fields') => `member-history.filter-${key}`,
  },
  /** T10 People picker. `personKey` = personId when known, else the E.164 number. */
  peoplePicker: {
    sheet: 'people-picker.sheet',
    list: 'people-picker.list',
    cancel: 'people-picker.cancel',
    done: 'people-picker.done',
    search: 'people-picker.search',
    selected: (personKey: string) => `people-picker.selected-${slug(personKey)}`,
    section: (key: 'you' | 'project' | 'on-app' | 'not-on-app') => `people-picker.section-${key}`,
    row: (personKey: string) => `people-picker.row-${slug(personKey)}`,
    addByNumber: 'people-picker.add-by-number',
    addNumberRow: 'people-picker.add-number-row',
    alsoAddToggle: 'people-picker.also-add-toggle',
    role: (role: 'member' | 'viewer') => `people-picker.role-${role}`,
    limit: 'people-picker.limit',
    discardConfirm: 'people-picker.discard-confirm',
    priming: 'people-picker.priming-card',
    allowContacts: 'people-picker.allow-contacts',
    noResults: 'people-picker.no-results',
    offline: 'people-picker.offline',
    matchError: 'people-picker.match-error',
    numberInput: 'people-picker.number-input',
    nameInput: 'people-picker.name-input',
    numberAdd: 'people-picker.number-add',
    numberBack: 'people-picker.number-back',
  },
  /** T3 not-on-Karyavali invite banner (placed by mobile-task). */
  inviteBanner: {
    banner: 'task.invite-banner',
    send: 'task.invite-send',
    notNow: 'task.invite-not-now',
  },
  /** P3 "Invite" on Not-on-Karyavali rows. */
  peopleInvite: (personKey: string) => `people.invite-${slug(personKey)}`,
  /** Facepiles and Members entry points. */
  memberEntry: {
    projectFacepile: 'project.facepile',
    projectsFacepile: (projectId: string) => `projects.facepile-${slug(projectId)}`,
    projectsMenuMembers: 'projects.menu-members',
    projectsMenuLeave: 'projects.menu-leave',
    settingsMembersRow: 'project-settings.members-row',
    settingsDefaultCompletion: 'project-settings.default-completion',
    settingsCompletionOption: (mode: 'any' | 'all') =>
      `project-settings.default-completion-${mode}`,
    settingsOwnerOnly: 'project-settings.owner-only',
    // KD-41
    settingsDefaultAssignee: 'project-settings.default-assignee',
    settingsAssigneeSheet: 'project-settings.default-assignee-sheet',
    /** 'none', 'creator' or a personId. */
    settingsAssigneeOption: (key: string) => `project-settings.default-assignee-${slug(key)}`,
    // KD-94
    settingsApprover: 'project-settings.approver',
    settingsApproverSheet: 'project-settings.approver-sheet',
    /** 'inherit', 'none' or a personId. */
    settingsApproverOption: (key: string) => `project-settings.approver-${slug(key)}`,
  },

  /** KD-94: an approver, waiting for approval, approve and send back. */
  approval: {
    /** The clock and words on a card. */
    card: (taskId: string) => `approval.waiting-${slug(taskId)}`,
    callout: 'approval.callout',
    approve: 'approval.approve',
    sendBack: 'approval.send-back',
    sentBack: 'approval.sent-back',
    row: 'approval.row',
    addDetails: 'task.add-details-approver',
    sheet: 'approval.sheet',
    /** 'inherit', 'none' or a personId. */
    option: (key: string) => `approval.option-${slug(key)}`,
    reasonSheet: 'approval.reason-sheet',
    reason: 'approval.reason',
    reasonConfirm: 'approval.reason-confirm',
    removeConfirm: 'approval.remove-confirm',
    removeCancel: 'approval.remove-cancel',
  },

  // KD-91 Needs a photo.
  photo: {
    row: 'photo.row',
    switch: 'photo.switch',
    addDetails: 'task.add-details-photo',
    sheet: 'photo.sheet',
    take: 'photo.take',
    choose: 'photo.choose',
    without: 'photo.without',
    callout: 'photo.callout',
    tryAgain: 'photo.try-again',
    newPhoto: 'photo.new-photo',
    thumb: (attachmentId: string) => `photo.thumb-${slug(attachmentId)}`,
  },

  // ---------------------------------------------------------------------------------------------
  // M2b · share and saved filters (T11 Share on WhatsApp 12.6; saved filters 12.14).
  // ---------------------------------------------------------------------------------------------

  /** T3 nav bar "Share" (→ T11). */
  taskShare: 'task.share',
  /** T11 Share on WhatsApp */
  share: {
    sheet: 'share.sheet',
    cancel: 'share.cancel',
    preview: 'share.preview',
    previewExpand: 'share.preview-expand',
    row: (personId: string) => `share.row-${slug(personId)}`,
    withoutPerson: 'share.without-person',
    /** Several tasks (KD-89): split lists, tasks without another assignee, Linked tasks. */
    note: 'share.note',
    copy: 'share.copy',
    copied: 'share.copied',
    send: 'share.send',
    next: 'share.next',
    nextOpen: 'share.next-open',
    nextSkip: 'share.next-skip',
    progress: 'share.progress',
    done: 'share.done',
  },
  /** Saved filters (J3 chips, J4 footer, My Tasks view options) and the save dialog. */
  savedFilters: {
    save: 'filters.save',
    dialog: 'save-filter.dialog',
    nameInput: 'save-filter.name-input',
    dialogSave: 'save-filter.save',
    dialogCancel: 'save-filter.cancel',
    error: 'save-filter.error',
    menu: 'saved-filter.menu',
    rename: 'saved-filter.rename',
    update: 'saved-filter.update',
    delete: 'saved-filter.delete',
    deleteConfirm: 'saved-filter.delete-confirm',
    /** D14: Rename autosaves; Done closes. */
    renameDone: 'saved-filter.rename-done',
  },
  /**
   * F-5h / D12-D13 search · filter · sort bar (components/search-filter-bar) and the saved filter
   * list at the top of a filter sheet. `place` is the screen ("project", "my-tasks", "projects").
   */
  searchFilterBar: {
    input: (place: string) => `${place}.search-input`,
    clear: (place: string) => `${place}.search-clear`,
    filter: (place: string) => `${place}.filter-button`,
    sort: (place: string) => `${place}.sort-button`,
    sortSheet: 'sort.sheet',
    sortDone: 'sort.done',
    savedItem: (filterId: string) => `saved-filter.item-${slug(filterId)}`,
    savedUp: (filterId: string) => `saved-filter.up-${slug(filterId)}`,
    savedDown: (filterId: string) => `saved-filter.down-${slug(filterId)}`,
    savedMore: (filterId: string) => `saved-filter.more-${slug(filterId)}`,
  },
  /**
   * F-5k Projects list bar (place `projects`) and F-6 Search tab bar (place `search`; its box
   * and × keep `search.input` / `search.clear`, its Show choices keep `search.scope-*`). Both
   * sheets reuse `filters.sheet`, `filters.reset`, `filters.show`, `saved-filters.save`,
   * `sort.sheet`, `sort.done`.
   */
  projectsListBar: {
    kind: (kind: string) => `projects-filter.kind-${slug(kind)}`,
    due: (due: string) => `projects-filter.due-${slug(due)}`,
    mine: 'projects-filter.mine',
    sort: (key: string) => `projects-sort.${slug(key)}`,
    noMatch: 'projects.no-match',
    clearFilters: 'projects.clear-filters',
  },
  searchTabBar: {
    sort: (key: string) => `search-sort.${slug(key)}`,
  },

  // ---------------------------------------------------------------------------------------------
  // M2b · attachments (T3 grid and cover 12.4.5, composer paperclip 12.4.7, T14 viewer 12.9).
  // ---------------------------------------------------------------------------------------------

  /** T3 Attachments section, tiles and cover. */
  attachments: {
    header: 'task.attachments-header',
    tile: (attachmentId: string) => `task.attachment-${slug(attachmentId)}`,
    showAll: 'task.attachments-show-all',
    add: 'task.attachment-add',
    addCamera: 'task.attachment-add-camera',
    addPhotos: 'task.attachment-add-photos',
    addFile: 'task.attachment-add-file',
    addVoice: 'task.attachment-add-voice',
    menu: 'task.attachment-menu',
    setCover: 'task.attachment-set-cover',
    delete: 'task.attachment-delete',
    deleteConfirm: 'task.attachment-delete-confirm',
    error: 'task.attachment-error',
    /** KD-87: chosen files are being made ready. */
    preparing: 'task.attachments-preparing',
    /** KD-87: where dragged files are dropped (browsers). */
    drop: 'task.attachments-drop',
    cover: 'task.cover',
    /** D15: removing a failed upload asks first. */
    removeConfirm: 'task.attachment-remove-confirm',
  },
  /** Composer paperclip and attachment strip (M2b part of 12.4.7). */
  composerAttach: {
    attach: 'composer.attach',
    camera: 'composer.attach-camera',
    photos: 'composer.attach-photos',
    file: 'composer.attach-file',
    voice: 'composer.attach-voice',
    /** The microphone button next to the paperclip (KD-87). */
    record: 'composer.record',
    preparing: 'composer.attach-preparing',
    drop: 'composer.attach-drop',
    item: (index: number) => `composer.attachment-${index}`,
    remove: (index: number) => `composer.attachment-remove-${index}`,
  },
  /** T25 Voice recorder, and playing a voice note (KD-87 slice 4). */
  voice: {
    sheet: 'voice.sheet',
    title: 'voice.title',
    close: 'voice.close',
    allow: 'voice.allow',
    settings: 'voice.settings',
    clock: 'voice.clock',
    pause: 'voice.pause',
    resume: 'voice.resume',
    stop: 'voice.stop',
    delete: 'voice.delete',
    discard: 'voice.discard',
    again: 'voice.again',
    add: 'voice.add',
    failed: 'voice.failed',
    /** On a task and in its comment the same voice note shows twice. */
    row: (id: string) => `voice.row-${slug(id)}`,
    inComment: (id: string) => `voice.comment-${slug(id)}`,
    more: (id: string) => `voice.more-${slug(id)}`,
    play: (id: string) => `voice.play-${slug(id)}`,
    position: (id: string) => `voice.position-${slug(id)}`,
    time: (id: string) => `voice.time-${slug(id)}`,
    problem: (id: string) => `voice.problem-${slug(id)}`,
  },
  /** T24 Photo preview before adding, and its crop editor (KD-87) */
  mediaPreview: {
    screen: 'media-preview.screen',
    close: 'media-preview.close',
    counter: 'media-preview.counter',
    undo: 'media-preview.undo',
    redo: 'media-preview.redo',
    remove: 'media-preview.remove',
    crop: 'media-preview.crop',
    photo: 'media-preview.photo',
    item: (index: number) => `media-preview.item-${index}`,
    more: 'media-preview.more',
    add: 'media-preview.add',
    discard: 'media-preview.discard',
    removeConfirm: 'media-preview.remove-confirm',
    /** Draw, Arrow, Box, Text and Hide (KD-87 slice 3). */
    tool: (tool: string) => `media-preview.tool-${tool}`,
    stage: 'media-preview.stage',
  },
  markBar: {
    ink: (ink: string) => `mark-bar.ink-${ink}`,
    width: (width: string) => `mark-bar.width-${width}`,
    add: 'mark-bar.add',
    delete: 'mark-bar.delete',
    move: (way: string) => `mark-bar.move-${way}`,
    size: (change: string) => `mark-bar.size-${change}`,
    turn: 'mark-bar.turn',
    editText: 'mark-bar.edit-text',
    /** On the photo: a mark, by its place in the list. */
    mark: (index: number) => `mark-bar.mark-${index}`,
  },
  markText: {
    screen: 'mark-text.screen',
    close: 'mark-text.close',
    done: 'mark-text.done',
    input: 'mark-text.input',
  },
  cropEditor: {
    screen: 'crop-editor.screen',
    close: 'crop-editor.close',
    undo: 'crop-editor.undo',
    done: 'crop-editor.done',
    frame: 'crop-editor.frame',
    rotate: 'crop-editor.rotate',
    shape: (shape: string) => `crop-editor.${shape}`,
    more: (side: string) => `crop-editor.more-${side}`,
    less: (side: string) => `crop-editor.less-${side}`,
    side: (side: string) => `crop-editor.side-${side}`,
  },
  /** T14 Attachment viewer */
  viewer: {
    screen: 'viewer.screen',
    close: 'viewer.close',
    counter: 'viewer.counter',
    more: 'viewer.more',
    share: 'viewer.share',
    save: 'viewer.save',
    setCover: 'viewer.set-cover',
    delete: 'viewer.delete',
    caption: 'viewer.caption',
    /** KD-33: slideshow arrows and the file card. */
    previous: 'viewer.previous',
    next: 'viewer.next',
    file: 'viewer.file',
    open: 'viewer.open',
    /** KD-55: the photo itself, at its final size from the first frame. */
    photo: 'viewer.photo',
    /** KD-33, web: the frame with the browser's PDF view, and "Open" in its ⋯. */
    pdf: 'viewer.pdf',
    menuOpen: 'viewer.menu-open',
  },
  // ---------------------------------------------------------------------------------------------
  // M2b · mobile-m2b reach section: Inbox (I1), welcome card, push priming, P7, P8. ux-spec
  // 12.2, 12.3, 12.11, 12.12, 12.13. The Inbox tab is native: tap it by its label "Inbox".
  // ---------------------------------------------------------------------------------------------

  /** I1 Inbox. `groupKey` is the row's server groupKey; `dayKey` is YYYY-MM-DD (local). */
  inbox: {
    screen: 'inbox.screen',
    more: 'inbox.more',
    markAllRead: 'inbox.mark-all-read',
    markAllReadButton: 'inbox.mark-all-read-button',
    settings: 'inbox.settings',
    filter: (key: 'all' | 'unread' | 'mentions') => `inbox.filter-${key}`,
    notificationsOff: 'inbox.notifications-off',
    notificationsTurnOn: 'inbox.notifications-turn-on',
    notificationsDismiss: 'inbox.notifications-dismiss',
    /** A day, or `for-you`. */
    section: (key: string) => `inbox.section-${slug(key)}`,
    showMore: 'inbox.show-more',
    moreApprovals: 'inbox.more-approvals',
    showAll: 'inbox.show-all',
    row: (groupKey: string) => `inbox.row-${slug(groupKey)}`,
    rowUnread: (groupKey: string) => `inbox.row-unread-${slug(groupKey)}`,
    /** "Approve" and "Send back" of a row (KD-104). */
    approve: (groupKey: string) => `inbox.approve-${slug(groupKey)}`,
    sendBack: (groupKey: string) => `inbox.send-back-${slug(groupKey)}`,
    newUpdates: 'inbox.new-updates',
    skeleton: 'inbox.skeleton',
    cantLoad: 'inbox.cant-load',
    retry: 'inbox.retry',
    emptyTitle: 'inbox.empty-title',
    end: 'inbox.end',
    rowMenu: 'inbox.row-menu',
    menuRead: 'inbox.menu-read',
    menuOpenProject: 'inbox.menu-open-project',
  },
  /** Dormant first sign-in welcome card on My Tasks (12.13). */
  welcomeCard: {
    card: 'welcome-card.card',
    title: 'welcome-card.title',
    line: (index: number) => `welcome-card.line-${index}`,
    openInbox: 'welcome-card.open-inbox',
    dismiss: 'welcome-card.dismiss',
  },
  /** Notification priming card (F6). */
  notify: {
    primingCard: 'notify.priming-card',
    primingTurnOn: 'notify.priming-turn-on',
    primingNotNow: 'notify.priming-not-now',
  },
  /** P7 Notifications. P1 row: `profile.notifications-row`. */
  notifications: {
    screen: 'notifications.screen',
    profileRow: 'profile.notifications-row',
    permissionCard: 'notifications.permission-card',
    turnOn: 'notifications.turn-on',
    openSettings: 'notifications.open-settings',
    toggle: (key: 'assignments' | 'mentions' | 'comments' | 'status' | 'reminders') =>
      `notifications.toggle-${key}`,
    remindMe: 'notifications.remind-me',
    remind: (key: 'at-time' | '1h' | '1d') => `notifications.remind-${key}`,
    moreSettings: 'notifications.more-settings',
  },
  /** P8 Number changed */
  numberChanged: {
    sheet: 'number-changed.sheet',
    optionKeep: 'number-changed.option-keep',
    optionMove: 'number-changed.option-move',
    confirm: 'number-changed.confirm',
    later: 'number-changed.later',
    progress: 'number-changed.progress',
    result: 'number-changed.result',
    step: 'number-changed.step',
    done: 'number-changed.done',
  },
  /** KD-67 Update ready */
  updateReady: {
    sheet: 'update-ready.sheet',
    restart: 'update-ready.restart',
    later: 'update-ready.later',
  },
  /** M3 (mobile-m3-task): T20 Time spent (12A.13). Keys on T3 keep the `task.` prefix. */
  timeSpent: {
    row: 'task.time-row',
    addDetails: 'task.add-details-time',
    sheet: 'time.sheet',
    done: 'time.done',
    daysInput: 'time.days-input',
    hoursInput: 'time.hours-input',
    minutesInput: 'time.minutes-input',
    noteInput: 'time.note-input',
    log: 'time.log',
    limitError: 'time.limit-error',
    total: 'time.total',
    person: (personId: string) => `time.person-${slug(personId)}`,
    entry: (logId: string) => `time.entry-${slug(logId)}`,
    entryEdit: 'time.entry-edit',
    entryDelete: 'time.entry-delete',
    deleteConfirm: 'time.delete-confirm',
    editingBar: 'time.editing-bar',
    editingCancel: 'time.editing-cancel',
    error: (logId: string) => `time.error-${slug(logId)}`,
    skeleton: 'time.skeleton',
  },
  /** M3: T21 Repeat and T22 Custom repeat (12A.14), the T3 Repeat row (KD-86) and "Next one" line. */
  repeat: {
    keepDateNote: 'date-picker.keep-date-note',
    screen: 'repeat.screen',
    option: (key: 'never' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly' | 'custom') =>
      `repeat.option-${key}`,
    basis: (key: 'due' | 'completion') => `repeat.basis-${key}`,
    removesDueNote: 'repeat.removes-due-note',
    done: 'repeat.done',
    customScreen: 'repeat-custom.screen',
    customSummary: 'repeat-custom.summary',
    customInterval: 'repeat-custom.interval',
    customUnit: 'repeat-custom.unit',
    customUnitOption: (unit: 'day' | 'week' | 'month' | 'year') => `repeat-custom.unit-${unit}`,
    customWeekday: (day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun') =>
      `repeat-custom.weekday-${day}`,
    customMonth: (mode: 'day' | 'weekday') => `repeat-custom.month-${mode}`,
    customEnd: (key: 'never' | 'date' | 'count') => `repeat-custom.end-${key}`,
    customEndDate: 'repeat-custom.end-date',
    customEndCount: 'repeat-custom.end-count',
    customDone: 'repeat-custom.done',
    customBack: 'repeat-custom.back',
    taskRow: 'task.repeat-row',
    nextOccurrence: 'task.next-occurrence',
    nextWaiting: 'task.next-repeat',
    cardIcon: 'card.repeat-icon',
  },
  /** M3: presence pill in the T3 nav bar (12A.16). */
  presence: {
    pill: 'task.presence',
    menu: 'task.presence-menu',
    person: (personId: string) => `task.presence-person-${slug(personId)}`,
  },
  /** M3: P7 Daily summary (12A.15). */
  digest: {
    toggle: 'notifications.toggle-digest',
    time: 'notifications.digest-time',
    footnote: 'notifications.digest-footnote',
    inboxMenuSettings: 'inbox.menu-settings',
  },
  /** M3: P3 "Groups" row, P9 Groups, P10 Group and the T10 group parts (12A.17). */
  groups: {
    peopleRow: 'people.groups-row',
    screen: 'groups.screen',
    new: 'groups.new',
    row: (groupId: string) => `groups.row-${slug(groupId)}`,
    rowDelete: (groupId: string) => `groups.row-delete-${slug(groupId)}`,
    rename: 'groups.rename',
    renameInput: 'groups.rename-input',
    renameSave: 'groups.rename-save',
    emptyTitle: 'groups.empty-title',
    emptyNew: 'groups.empty-new',
    deleteConfirm: 'groups.delete-confirm',
    groupScreen: 'group.screen',
    nameInput: 'group.name-input',
    nameError: 'group.name-error',
    addPeople: 'group.add-people',
    member: (personId: string) => `group.member-${slug(personId)}`,
    memberRemove: (personId: string) => `group.member-remove-${slug(personId)}`,
    emptyPeople: 'group.empty-people',
    delete: 'group.delete',
    groupDeleteConfirm: 'group.delete-confirm',
    pickerSection: 'people-picker.section-groups',
    pickerGroup: (groupId: string) => `people-picker.group-${slug(groupId)}`,
    pickerShowAll: 'people-picker.groups-show-all',
    pickerNameInput: 'people-picker.group-name-input',
    pickerCreate: 'people-picker.create',
    pickerLimit: 'people-picker.group-limit',
    /** D15: Remove from group asks first. */
    memberRemoveConfirm: 'group.member-remove-confirm',
  },
  /** M3 Linked tasks (12A.6): card, row, T3 Linked-task mode, original's footer. */
  linked: {
    cardMeta: (taskId: string) => `board.card-linked-${slug(taskId)}`,
    rowTile: (taskId: string) => `list-view.linked-tile-${slug(taskId)}`,
    followsOriginal: (columnId: string) => `board.follows-original-${slug(columnId)}`,
    note: 'task.linked-note',
    openOriginal: 'task.open-original',
    originalStatus: 'task.original-status',
    frozen: 'task.linked-frozen',
    refused: 'task.linked-refused',
    refusedDismiss: 'task.linked-refused-dismiss',
    removeFromNote: 'task.linked-remove',
    menuOpenOriginal: 'task.menu-open-original',
    menuRemove: 'task.menu-remove-linked',
    removeConfirm: 'task.remove-linked-confirm',
    removeCancel: 'task.remove-linked-cancel',
    mirrorCount: 'task.mirror-count',
    dueRow: 'task.linked-due-row',
    removedState: 'task.linked-removed',
    cardMenuOpenOriginal: 'task-menu.open-original',
    cardMenuRemove: 'task-menu.remove-linked',
    cardMenuRestore: 'task-menu.restore-linked',
  },
  /** M3 T3 ⋯ section (12A.3, 12A.7, 12A.8) and the move states. */
  taskM3: {
    menuAddToProject: 'task.menu-add-to-project',
    menuMove: 'task.menu-move',
    menuCopy: 'task.menu-copy',
    moving: 'task.moving',
    moveError: 'task.move-error',
    moveRetry: 'task.move-retry',
    movedState: 'task.moved-state',
    movedSubtitle: (taskId: string) => `search.moved-subtitle-${slug(taskId)}`,
  },
  /** M3 T15 project picker (12A.3) */
  projectPicker: {
    sheet: 'project-picker.sheet',
    cancel: 'project-picker.cancel',
    done: 'project-picker.done',
    search: 'project-picker.search',
    row: (projectId: string) => `project-picker.row-${slug(projectId)}`,
    added: (projectId: string) => `project-picker.added-${slug(projectId)}`,
    offline: 'project-picker.offline',
    empty: 'project-picker.empty',
    current: 'project-picker.current',
    loading: 'project-picker.loading',
  },
  /** M3 T18 Linked task warning (12A.4) */
  linkedWarning: {
    dialog: 'linked-warning.dialog',
    add: 'linked-warning.add',
    cancel: 'linked-warning.cancel',
  },
  /** M3 T17 task picker (12A.5) */
  taskPicker: {
    sheet: 'task-picker.sheet',
    cancel: 'task-picker.cancel',
    done: 'task-picker.done',
    search: 'task-picker.search',
    section: (key: 'assigned' | 'recent' | 'results') => `task-picker.section-${key}`,
    row: (taskId: string) => `task-picker.row-${slug(taskId)}`,
    added: (taskId: string) => `task-picker.added-${slug(taskId)}`,
    empty: 'task-picker.empty',
    menuItem: 'project.menu-add-linked',
  },
  /** M3 T19 move confirmation (12A.7) */
  moveConfirm: {
    dialog: 'move-confirm.dialog',
    move: 'move-confirm.move',
    cancel: 'move-confirm.cancel',
  },
  /** M3 T16 Make a copy (12A.8) */
  copy: {
    sheet: 'copy.sheet',
    cancel: 'copy.cancel',
    create: 'copy.create',
    titleInput: 'copy.title-input',
    project: 'copy.project',
    projectOption: (projectId: string) => `copy.project-option-${slug(projectId)}`,
    includeSubtasks: 'copy.include-subtasks',
    loadingSubtasks: 'copy.loading-subtasks',
    subtasksNote: 'copy.subtasks-note',
    includeChecklist: 'copy.include-checklist',
    includeAssignees: 'copy.include-assignees',
    tagsNote: 'copy.tags-note',
    fieldsNote: 'copy.fields-note',
    relationsGroup: (key: 'clones' | 'cloned-by') => `task.relations-group-${key}`,
  },
  /** M3 J3 views in the project ⋯ menu "View" group (12A.9, F-5f) */
  views: {
    table: 'project.view-table',
    calendar: 'project.view-calendar',
    swimlanes: 'project.view-swimlanes',
  },
  /** M3 J14 Table and J17 Columns (12A.10) */
  table: {
    view: 'table.view',
    /** What scrolls up and down. */
    scroll: 'table.scroll',
    columnsButton: 'table.columns-button',
    header: (key: string) => `table.header-${slug(key)}`,
    row: (taskId: string) => `table.row-${slug(taskId)}`,
    circle: (taskId: string) => `table.circle-${slug(taskId)}`,
    cell: (taskId: string, key: string) => `table.cell-${slug(taskId)}-${slug(key)}`,
    addTask: 'table.add-task',
    count: 'table.count',
    skeleton: 'table.skeleton',
    columnsSheet: 'table-columns.sheet',
    columnsToggle: (key: string) => `table-columns.toggle-${slug(key)}`,
    columnsReset: 'table-columns.reset',
    columnsDone: 'table-columns.done',
  },
  /** M3 J15 Calendar (12A.11) */
  calendar: {
    view: 'calendar.view',
    monthTitle: 'calendar.month-title',
    prev: 'calendar.prev',
    next: 'calendar.next',
    today: 'calendar.today',
    day: (ymd: string) => `calendar.day-${ymd}`,
    agenda: 'calendar.agenda',
    agendaTitle: 'calendar.agenda-title',
    row: (taskId: string) => `calendar.row-${slug(taskId)}`,
    addTask: 'calendar.add-task',
    nothingDue: 'calendar.nothing-due',
    noDate: 'calendar.no-date',
    noDateRow: (taskId: string) => `calendar.no-date-row-${slug(taskId)}`,
    empty: 'calendar.empty',
    weekPrev: 'calendar.week-prev',
    weekNext: 'calendar.week-next',
    changeDue: 'task-menu.change-due',
  },
  /** M3 J16 Swimlanes (12A.12) */
  swimlanes: {
    view: 'swimlanes.view',
    lane: (columnId: string, laneKey: string) =>
      `swimlanes.lane-${slug(columnId)}-${slug(laneKey)}`,
    laneToggle: (laneKey: string) => `swimlanes.lane-toggle-${slug(laneKey)}`,
    laneMenu: 'swimlanes.lane-menu',
    collapseAll: 'swimlanes.collapse-all',
    expandAll: 'swimlanes.expand-all',
    lanesBy: (key: 'assignee' | 'priority' | 'tag') => `filters.lanes-${key}`,
  },
  /** M4 entry rows in existing screens (12B.12, 12B.16–12B.18) */
  m4Entry: {
    fieldsRow: 'project-settings.fields-row',
    rulesRow: 'project-settings.rules-row',
    exportRow: 'project-settings.export-row',
    saveTemplateRow: 'project-settings.save-template-row',
    importExportRow: 'profile.import-export-row',
    templateRow: 'new-project.template-row',
    templateClear: 'new-project.template-clear',
    templateFootnote: 'new-project.template-footnote',
  },
  /** M4 J18 Fields (12B.3) */
  fields: {
    screen: 'fields.screen',
    add: 'fields.add',
    addRow: 'fields.add-row',
    row: (fieldId: string) => `fields.row-${slug(fieldId)}`,
    rowDelete: (fieldId: string) => `fields.row-delete-${slug(fieldId)}`,
    moveUp: 'fields.move-up',
    moveDown: 'fields.move-down',
    edit: 'fields.edit',
    delete: 'fields.delete',
    deleteConfirm: 'fields.delete-confirm',
    emptyTitle: 'fields.empty-title',
    emptyAdd: 'fields.empty-add',
    limitNote: 'fields.limit-note',
  },
  /** M4 J19 Edit field (12B.4) */
  editField: {
    sheet: 'edit-field.sheet',
    cancel: 'edit-field.cancel',
    save: 'edit-field.save',
    nameInput: 'edit-field.name-input',
    nameError: 'edit-field.name-error',
    type: (type: 'text' | 'number' | 'date' | 'select' | 'yesno') => `edit-field.type-${type}`,
    typeLocked: 'edit-field.type-locked',
    option: (optionId: string) => `edit-field.option-${slug(optionId)}`,
    optionInput: (optionId: string) => `edit-field.option-input-${slug(optionId)}`,
    optionDelete: (optionId: string) => `edit-field.option-delete-${slug(optionId)}`,
    addOption: 'edit-field.add-option',
    optionsError: 'edit-field.options-error',
    optionDeleteConfirm: 'edit-field.option-delete-confirm',
    delete: 'edit-field.delete',
    discardConfirm: 'edit-field.discard-confirm',
    /** D14: Edit field autosaves; Done closes. */
    done: 'edit-field.done',
  },
  /** M4 fields in T3 and T23 Field options (12B.5) */
  taskFields: {
    row: (fieldId: string) => `task.field-row-${slug(fieldId)}`,
    input: (fieldId: string) => `task.field-input-${slug(fieldId)}`,
    error: (fieldId: string) => `task.field-error-${slug(fieldId)}`,
    switch: (fieldId: string) => `task.field-switch-${slug(fieldId)}`,
    menu: (fieldId: string) => `task.field-menu-${slug(fieldId)}`,
    option: (fieldId: string, optionId: string) =>
      `task.field-option-${slug(fieldId)}-${slug(optionId)}`,
    more: (fieldId: string) => `task.field-more-${slug(fieldId)}`,
    pickerSheet: 'field-picker.sheet',
    pickerSearch: 'field-picker.search',
    pickerDone: 'field-picker.done',
    pickerOption: (optionId: string) => `field-picker.option-${slug(optionId)}`,
    pickerNone: 'field-picker.none',
  },
  /** M4 fields in J4, J14, J16 (12B.6) */
  fieldFilters: {
    section: 'filters.section-fields',
    value: (fieldId: string, value: string) => `filters.field-${slug(fieldId)}-${slug(value)}`,
    sort: (fieldId: string) => `filters.sort-field-${slug(fieldId)}`,
    group: (fieldId: string) => `filters.group-field-${slug(fieldId)}`,
    lanes: (fieldId: string) => `filters.lanes-field-${slug(fieldId)}`,
    column: (fieldId: string) => `table-columns.toggle-field-${slug(fieldId)}`,
  },
  /** M4 J20 Rules (12B.8) */
  rules: {
    screen: 'rules.screen',
    add: 'rules.add',
    addRow: 'rules.add-row',
    row: (ruleId: string) => `rules.row-${slug(ruleId)}`,
    toggle: (ruleId: string) => `rules.toggle-${slug(ruleId)}`,
    paused: (ruleId: string) => `rules.paused-${slug(ruleId)}`,
    waiting: (ruleId: string) => `rules.waiting-${slug(ruleId)}`,
    moveUp: 'rules.move-up',
    moveDown: 'rules.move-down',
    edit: 'rules.edit',
    turn: 'rules.turn',
    delete: 'rules.delete',
    deleteConfirm: 'rules.delete-confirm',
    emptyTitle: 'rules.empty-title',
    emptyAdd: 'rules.empty-add',
    example: (key: string) => `rules.example-${slug(key)}`,
    skeleton: 'rules.skeleton',
    archivedNote: 'rules.archived-note',
    readOnlyNote: 'rules.read-only-note',
  },
  /** M4 J21 Edit rule (12B.9) */
  editRule: {
    screen: 'edit-rule.screen',
    cancel: 'edit-rule.cancel',
    save: 'edit-rule.save',
    discardConfirm: 'edit-rule.discard-confirm',
    pausedBanner: 'edit-rule.paused-banner',
    summary: 'edit-rule.summary',
    nameInput: 'edit-rule.name-input',
    whenRow: 'edit-rule.when-row',
    when: (key: string) => `edit-rule.when-${slug(key)}`,
    condition: (index: number) => `edit-rule.condition-${index}`,
    conditionRemove: (index: number) => `edit-rule.condition-remove-${index}`,
    addCondition: 'edit-rule.add-condition',
    conditionType: (key: string) => `edit-rule.condition-type-${slug(key)}`,
    action: (index: number) => `edit-rule.action-${index}`,
    actionRemove: (index: number) => `edit-rule.action-remove-${index}`,
    addAction: 'edit-rule.add-action',
    actionType: (key: string) => `edit-rule.action-type-${slug(key)}`,
    value: (valueId: string) => `edit-rule.value-${slug(valueId)}`,
    valueDone: 'edit-rule.value-done',
    valueInput: 'edit-rule.value-input',
    dueDays: 'edit-rule.due-days',
    error: (index: number | string) => `edit-rule.error-${index}`,
    enabled: 'edit-rule.enabled',
    run: (runId: string) => `edit-rule.run-${slug(runId)}`,
    runsEmpty: 'edit-rule.runs-empty',
    delete: 'edit-rule.delete',
    deleteConfirm: 'edit-rule.delete-confirm',
    deletedState: 'edit-rule.deleted-state',
  },
  /** M4 automation in History (12B.10) */
  automation: {
    tile: (eventId: string) => `history.automation-${slug(eventId)}`,
    cause: (eventId: string) => `history.automation-cause-${slug(eventId)}`,
  },
  /** M4 P11 Import and export (12B.12) */
  importExport: {
    screen: 'import-export.screen',
    import: 'import-export.import',
    importStatus: 'import-export.import-status',
    exportProject: 'import-export.export-project',
    exportAll: 'import-export.export-all',
  },
  /** M4 P12 Export (12B.13) */
  export: {
    sheet: 'export.sheet',
    cancel: 'export.cancel',
    project: 'export.project',
    projectOption: (projectId: string) => `export.project-option-${slug(projectId)}`,
    format: (format: 'csv' | 'json') => `export.format-${format}`,
    includeArchived: 'export.include-archived',
    note: 'export.note',
    includeActivity: 'export.include-activity',
    start: 'export.start',
    preparing: 'export.preparing',
    file: 'export.file',
    share: 'export.share',
    saveToDevice: 'export.save-to-device',
    offline: 'export.offline',
    error: 'export.error',
    retry: 'export.retry',
    limit: 'export.limit',
  },
  /** M4 P13 Import wizard (12B.14) */
  import: {
    sheet: 'import.sheet',
    cancel: 'import.cancel',
    close: 'import.close',
    back: 'import.back',
    step: 'import.step',
    chooseFile: 'import.choose-file',
    jiraHelp: 'import.jira-help',
    reading: 'import.reading',
    fileError: 'import.file-error',
    detected: 'import.detected',
    targetNew: 'import.target-new',
    targetExisting: 'import.target-existing',
    newNameInput: 'import.new-name-input',
    existingProject: 'import.existing-project',
    existingOption: (projectId: string) => `import.existing-option-${slug(projectId)}`,
    jsonProject: (index: number) => `import.json-project-${index}`,
    next: 'import.next',
    column: (index: number) => `import.column-${index}`,
    columnTarget: (index: number) => `import.column-target-${index}`,
    targetOption: (key: string) => `import.target-option-${slug(key)}`,
    newFieldType: (type: string) => `import.new-field-type-${slug(type)}`,
    titleRequired: 'import.title-required',
    dateOrder: (order: 'day-first' | 'month-first') => `import.date-order-${order}`,
    status: (index: number) => `import.status-${index}`,
    statusTarget: (index: number) => `import.status-target-${index}`,
    /** D5: "Counts as done" under a value mapped to a new status, and the menu's "New status". */
    statusDone: (index: number) => `import.status-done-${index}`,
    statusNew: 'import.status-new',
    priority: (index: number) => `import.priority-${index}`,
    person: (index: number) => `import.person-${index}`,
    addPeople: 'import.add-people',
    phoneOffline: 'import.phone-offline',
    summary: 'import.summary',
    previewRow: (index: number) => `import.preview-row-${index}`,
    problems: 'import.problems',
    problem: (index: number) => `import.problem-${index}`,
    start: 'import.start',
    offline: 'import.offline',
    progress: 'import.progress',
    done: 'import.done',
    openProject: 'import.open-project',
    stopped: 'import.stopped',
    retry: 'import.retry',
    discardConfirm: 'import.discard-confirm',
  },
  /** M4 J22 Templates and J23 Template preview (12B.16) */
  templates: {
    screen: 'templates.screen',
    blank: 'templates.blank',
    row: (templateKey: string) => `templates.row-${slug(templateKey)}`,
    rowDelete: (templateId: string) => `templates.row-delete-${slug(templateId)}`,
    rename: 'templates.rename',
    renameInput: 'templates.rename-input',
    renameError: 'templates.rename-error',
    /** D14: Rename autosaves; Done closes. */
    renameDone: 'templates.rename-done',
    deleteConfirm: 'templates.delete-confirm',
    previewScreen: 'template-preview.screen',
    previewStarterSwitch: 'template-preview.starter-switch',
    previewUse: 'template-preview.use',
  },
  /** M4 J24 Save as template (12B.17) */
  saveTemplate: {
    sheet: 'save-template.sheet',
    cancel: 'save-template.cancel',
    save: 'save-template.save',
    nameInput: 'save-template.name-input',
    nameError: 'save-template.name-error',
    includeTasks: 'save-template.include-tasks',
    replaceConfirm: 'save-template.replace-confirm',
    limit: 'save-template.limit',
  },
  /** O6 First-time setup (KD-1) */
  setup: {
    screen: 'setup.screen',
    slide: (step: 'language' | 'contacts' | 'notifications') => `setup.${step}`,
    title: 'setup.title',
    next: 'setup.next',
    /** The button that opens the system prompt. */
    allow: 'setup.allow',
    notNow: 'setup.not-now',
  },
  /** P14 Language (D16), also on the first O6 slide */
  language: {
    screen: 'language.screen',
    option: (locale: string) => `language.option-${slug(locale)}`,
    profileRow: 'profile.language-row',
  },
  /** F-4d ix (D11) WhatsApp templates: P15 list, P16 editor, pickers, T11 template choice. */
  shareTemplates: {
    profileRow: 'profile.share-templates-row',
    screen: 'share-templates.screen',
    new: 'share-templates.new',
    defaultRow: 'share-templates.default-row',
    row: (templateId: string) => `share-templates.row-${slug(templateId)}`,
    rowDelete: (templateId: string) => `share-templates.row-delete-${slug(templateId)}`,
    limit: 'share-templates.limit',
    deleteConfirm: 'share-templates.delete-confirm',
    editor: 'share-template.screen',
    nameInput: 'share-template.name-input',
    bodyInput: 'share-template.body-input',
    error: 'share-template.error',
    unknown: 'share-template.unknown',
    variable: (name: string) => `share-template.variable-${slug(name)}`,
    preview: 'share-template.preview',
    builtinNote: 'share-template.builtin-note',
    create: 'share-template.create',
    cancel: 'share-template.cancel',
    copy: 'share-template.copy',
    delete: 'share-template.delete',
    pickerDefault: 'share-template-picker.default',
    pickerOption: (templateId: string) => `share-template-picker.option-${slug(templateId)}`,
    projectRow: 'project-settings.share-template-row',
    statusRow: (statusId: string) => `project-settings.share-template-status-${slug(statusId)}`,
    shareRow: 'share.template-row',
    shareOption: (templateId: string) => `share.template-${slug(templateId)}`,
    shareUseForTask: 'share.template-use-for-task',
    shareManage: 'share.template-manage',
    /** Several tasks (KD-98): the name comes with every task. */
    shareNote: 'share.template-note',
  },
} as const;
