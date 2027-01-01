/** Collection names and document paths, shared by app, functions and rules tests. */
export const COL = {
  people: 'people',
  peoplePublic: 'peoplePublic',
  phoneKeys: 'phoneKeys',
  projects: 'projects',
  /** Function-maintained project projections for task-only access (M2). */
  projectCards: 'projectCards',
  members: 'members',
  /** KD-103: people in a project with own tasks only (server only; clients read the project card). */
  taskPeople: 'taskPeople',
  tasks: 'tasks',
  comments: 'comments',
  /** Relations (glossary): blocked by, blocks, relates to, clones, cloned by. */
  links: 'links',
  audit: 'audit',
  pins: 'pins',
  /** M2b user-owned data and task attachments. */
  inbox: 'inbox',
  devices: 'devices',
  prefs: 'prefs',
  savedFilters: 'savedFilters',
  attachments: 'attachments',
  /** M3: time entries on a task, and private groups of people. */
  timeLogs: 'timeLogs',
  groups: 'groups',
  /** M4: automation rules and their recent runs; personal templates; import and export jobs. */
  rules: 'rules',
  runs: 'runs',
  templates: 'templates',
  imports: 'imports',
  exports: 'exports',
  /** F-4d ix: personal WhatsApp message templates and where each is used. */
  shareTemplates: 'shareTemplates',
  shareTemplateUses: 'shareTemplateUses',
  /** Names of contacts on Karyavali, saved by each phone for the web app. */
  phoneContacts: 'phoneContacts',
  /** KD-39: the creator's last nudge per task (server-written). */
  nudges: 'nudges',
  /** KD-49: the person's last "Nudge everyone" per project (server-written). */
  projectNudges: 'projectNudges',
  /** KD-48: a person's bulk changes, and the notifications planned per task (server only). */
  bulkChanges: 'bulkChanges',
  bulkParts: 'parts',
  /** KD-62: a person's server jobs (bulkJobs.ts); `parts` too, for what each task notifies. */
  bulkJobs: 'bulkJobs',
  bulkJobPages: 'pages',
  bulkJobRuns: 'runs',
  bulkJobFailures: 'failures',
  /** KD-48: pages of tasks under an Inbox row about many tasks (not `tasks`: My Tasks queries that group). */
  inboxTaskPages: 'taskPages',
} as const;

export const USER_OWNED_SUBCOLLECTIONS = [
  'devices',
  'inbox',
  'prefs',
  'savedFilters',
  'pins',
  'groups',
  'contacts',
  'deletedComments',
  'templates',
  'imports',
  'exports',
  'shareTemplates',
  'shareTemplateUses',
  'phoneContacts',
  'nudges',
  'projectNudges',
  'bulkChanges',
  'bulkJobs',
] as const;
export type UserOwnedSubcollection = (typeof USER_OWNED_SUBCOLLECTIONS)[number];

export const paths = {
  person: (personId: string) => `${COL.people}/${personId}`,
  personPublic: (personId: string) => `${COL.peoplePublic}/${personId}`,
  phoneKey: (phoneKey: string) => `${COL.phoneKeys}/${phoneKey}`,
  project: (projectId: string) => `${COL.projects}/${projectId}`,
  projectCard: (projectId: string) => `${COL.projectCards}/${projectId}`,
  member: (projectId: string, personId: string) =>
    `${COL.projects}/${projectId}/${COL.members}/${personId}`,
  taskPerson: (projectId: string, personId: string) =>
    `${COL.projects}/${projectId}/${COL.taskPeople}/${personId}`,
  task: (projectId: string, taskId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}`,
  comment: (projectId: string, taskId: string, commentId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}/${COL.comments}/${commentId}`,
  link: (projectId: string, taskId: string, relationId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}/${COL.links}/${relationId}`,
  audit: (projectId: string, taskId: string, eventId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}/${COL.audit}/${eventId}`,
  /** Project History (membership events, M2). */
  projectAudit: (projectId: string, eventId: string) =>
    `${COL.projects}/${projectId}/${COL.audit}/${eventId}`,
  pin: (personId: string, pinId: string) => `${COL.people}/${personId}/${COL.pins}/${pinId}`,
  inboxItem: (personId: string, itemId: string) =>
    `${COL.people}/${personId}/${COL.inbox}/${itemId}`,
  device: (personId: string, deviceId: string) =>
    `${COL.people}/${personId}/${COL.devices}/${deviceId}`,
  phoneContacts: (personId: string, deviceId: string) =>
    `${COL.people}/${personId}/${COL.phoneContacts}/${deviceId}`,
  prefs: (personId: string) => `${COL.people}/${personId}/${COL.prefs}/main`,
  savedFilter: (personId: string, filterId: string) =>
    `${COL.people}/${personId}/${COL.savedFilters}/${filterId}`,
  attachment: (projectId: string, taskId: string, attachmentId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}/${COL.attachments}/${attachmentId}`,
  timeLog: (projectId: string, taskId: string, logId: string) =>
    `${COL.projects}/${projectId}/${COL.tasks}/${taskId}/${COL.timeLogs}/${logId}`,
  group: (personId: string, groupId: string) =>
    `${COL.people}/${personId}/${COL.groups}/${groupId}`,
  rule: (projectId: string, ruleId: string) =>
    `${COL.projects}/${projectId}/${COL.rules}/${ruleId}`,
  ruleRun: (projectId: string, ruleId: string, runId: string) =>
    `${COL.projects}/${projectId}/${COL.rules}/${ruleId}/${COL.runs}/${runId}`,
  template: (personId: string, templateId: string) =>
    `${COL.people}/${personId}/${COL.templates}/${templateId}`,
  importJob: (personId: string, importId: string) =>
    `${COL.people}/${personId}/${COL.imports}/${importId}`,
  exportRecord: (personId: string, exportId: string) =>
    `${COL.people}/${personId}/${COL.exports}/${exportId}`,
  shareTemplate: (personId: string, templateId: string) =>
    `${COL.people}/${personId}/${COL.shareTemplates}/${templateId}`,
  shareTemplateUse: (personId: string, useId: string) =>
    `${COL.people}/${personId}/${COL.shareTemplateUses}/${useId}`,
  nudge: (personId: string, taskId: string) => `${COL.people}/${personId}/${COL.nudges}/${taskId}`,
  projectNudge: (personId: string, projectId: string) =>
    `${COL.people}/${personId}/${COL.projectNudges}/${projectId}`,
  bulkChange: (personId: string, bulkId: string) =>
    `${COL.people}/${personId}/${COL.bulkChanges}/${bulkId}`,
  bulkJob: (personId: string, jobId: string) =>
    `${COL.people}/${personId}/${COL.bulkJobs}/${jobId}`,
  /** The tasks behind an Inbox row about many tasks, in pages (`BulkListPage`). */
  inboxTaskPages: (personId: string, itemId: string) =>
    `${COL.people}/${personId}/${COL.inbox}/${itemId}/${COL.inboxTaskPages}`,
} as const;

/** Deterministic id of a person's Personal project (created once after sign-up). */
export function personalProjectId(personId: string): string {
  return `personal_${personId}`;
}

/** Short key of every Personal project. */
export const PERSONAL_PROJECT_KEY = 'ME';

/** Display id such as "HOME-12", or null while the number is pending. */
export function shortTaskId(projectKey: string, number: number | null | undefined): string | null {
  return typeof number === 'number' && number > 0 ? `${projectKey}-${number}` : null;
}
