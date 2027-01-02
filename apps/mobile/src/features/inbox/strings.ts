import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * Inbox strings (ux-spec 12.3, 12.13 welcome card, 16.2, 16.3 Inbox sentences). Feature-local.
 * Sentence templates: `{actor}`, `{name}`, `{task}`, `{project}`, `{status}`, `{updates}` are
 * shown bold; `{role}`, `{n}`, `{time}` are plain.
 */
const en = {
  title: 'Inbox',
  more: 'More',
  markAllRead: 'Mark all as read',
  filter: { all: 'All', unread: 'Unread', mentions: 'Mentions', label: 'Show' },
  notificationsOff: 'Notifications are off',
  turnOn: 'Turn on',
  dismissLabel: 'Hide for 30 days',
  newUpdates: 'New updates',
  end: "That's everything.",
  loading: 'Loading Inbox',
  stillLoading: 'Still loading…',
  emptyAll: {
    title: 'Nothing here yet',
    body: 'Assignments, mentions and comments on your tasks show up here.',
  },
  cantLoad: {
    title: "Can't load your Inbox yet",
    body: 'Check your internet connection. It opens by itself once it loads.',
  },
  emptyMentions: {
    title: 'No mentions yet',
    body: 'When someone @mentions you or replies to you, it shows up here.',
  },
  /** KD-104: what waits for me. `approvals…`: tasks without a row of their own in the section. */
  forYou: {
    title: 'For you',
    showMore: 'Show {n} more',
    moreApprovalsOne: '1 more waits for your approval',
    moreApprovals: '{n} more wait for your approval',
    approvalsOne: '1 task waits for your approval',
    approvals: '{n} tasks wait for your approval',
  },
  /** KD-104: Approve or Send back, when somebody else was faster. */
  notWaiting: 'This is no longer waiting for your approval.',
  caughtUp: {
    title: "You're all caught up",
    body: 'Updates you have read are under All.',
    action: 'Show all',
  },
  menu: {
    title: 'Update',
    markRead: 'Mark as read',
    markUnread: 'Mark as unread',
    openProject: 'Open project',
    notificationSettings: 'Notification settings',
  },
  /** M3 daily summary row meta line (12A.15). */
  digestMeta: 'Daily summary · {time}',
  digestMetaNoTime: 'Daily summary',
  swipe: { read: 'Read', unread: 'Unread' },
  unread: 'Unread',
  day: { today: 'Today', yesterday: 'Yesterday' },
  time: {
    now: 'Now',
    minutes: '{n}m',
    hours: '{n}h',
    yesterday: 'Yesterday',
    spokenNow: 'just now',
    spokenMinute: '1 minute ago',
    spokenMinutes: '{n} minutes ago',
    spokenHour: '1 hour ago',
    spokenHours: '{n} hours ago',
  },
  roles: { owner: 'Owner', member: 'Member', viewer: 'Viewer' },
  someone: 'Someone',
  aTask: 'a task',
  aProject: 'a project',
  /** KD-104: a row with several things about its task: "Asha nudged you · 3 times", "and 2 more". */
  row: { times: '{n} times', more: 'and {n} more' },
  /** What happened. Kinds about one task do not name it: it is the title of the row (KD-104). */
  sentences: {
    assigned: '{actor} assigned you',
    unassigned: '{actor} unassigned you',
    unassigned_self: '{actor} unassigned themselves',
    mentioned: '{actor} mentioned you',
    replied: '{actor} replied to you',
    commented: '{actor} commented',
    commented_two: '{actor} and {name} commented',
    commented_many: '{actor} and {n} others commented',
    status_moved: '{actor} moved this to {status}',
    completed: '{actor} completed this',
    added_to_project: '{actor} added you to {project}',
    role_changed: '{actor} made you a {role} in {project}',
    removed_from_project: '{actor} removed you from {project}',
    member_left: '{actor} left {project}',
    owner_transferred: '{actor} made you the owner of {project}',
    person_joined_task: '{name} joined Karyavali and can now see this',
    person_joined_project: '{name} joined Karyavali and joined {project}',
    due_today: 'Due today',
    due_at_time: 'Due at {time}',
    due_tomorrow: 'Due tomorrow',
    number_changed: "{name}'s number changed. Review",
    // M3 (16.3)
    mirror_frozen_deleted: 'This stopped updating: the original was deleted',
    mirror_frozen_no_access: 'This stopped updating: you can no longer see the original',
    moved_project: '{actor} moved this to {project}',
    // KD-62: a job that moved several tasks (n is 2 or more for moved_tasks)
    moved_tasks: '{actor} moved {n} tasks to {project}',
    bulk_moved: 'Moved {n} tasks to {project}',
    bulk_moved_one: 'Moved 1 task to {project}',
    bulk_moved_some: 'Moved {n} of {m} tasks to {project}',
    bulk_copied: 'Copied {n} tasks to {project}',
    bulk_copied_one: 'Copied 1 task to {project}',
    bulk_copied_some: 'Copied {n} of {m} tasks to {project}',
    bulk_linked: 'Added {n} tasks to {project}',
    bulk_linked_one: 'Added 1 task to {project}',
    bulk_linked_some: 'Added {n} of {m} tasks to {project}',
    daily_summary: '{name}: {counts}',
    yourDay: 'Your day',
    dueToday: '{n} due today',
    overdue: '{n} overdue',
    toApprove: '{n} to approve',
    updatesYesterday: '{n} updates yesterday',
    // M4 (16.3 "M4 Inbox and push sentences"; shared INBOX_SENTENCES)
    assigned_by_rule: 'Automation "{rule}" assigned you',
    status_moved_by_rule: 'Automation "{rule}" moved this to {status}',
    completed_by_rule: 'Automation "{rule}" completed this',
    rule_paused: 'The rule "{rule}" in {project} paused: {reason}',
    import_assigned: '{actor} imported {n} tasks assigned to you into {project}',
    import_done: 'Import finished: {n} tasks in {project}',
    import_done_skipped: 'Import finished: {n} tasks in {project}, {skipped} rows skipped',
    import_stopped: 'The import into {project} stopped. {n} of {m} tasks were added.',
    // KD-39
    nudged: '{actor} nudged you',
    // KD-49: one row per person (n is 2 or more; one task reads as nudged)
    nudged_tasks: '{actor} nudged you about {n} tasks in {project}',
    nudged_tasks_mixed: '{actor} nudged you about {n} tasks',
    // KD-91
    nudged_approve: '{actor} nudged you to approve this',
    nudged_approve_tasks: '{actor} nudged you to approve {n} tasks',
    // KD-48: a bulk change, one row per person (n is 2 or more)
    status_moved_tasks: '{actor} moved {n} tasks to {status}',
    status_moved_tasks_mixed: '{actor} changed the Status of {n} tasks',
    completed_tasks: '{actor} completed {n} tasks',
    assigned_tasks: '{actor} assigned you {n} tasks',
    unassigned_tasks: '{actor} unassigned you from {n} tasks',
    unassigned_tasks_mixed: '{actor} changed the assignees of {n} tasks',
    unassigned_self_tasks: '{actor} unassigned themselves from {n} tasks',
    // KD-94
    approval_asked: '{actor} finished this. Approve?',
    approval_asked_over: '{actor} finished this',
    approval_asked_tasks: '{actor} finished {n} tasks. They wait for your approval',
    approved: '{actor} approved this',
    approved_tasks: '{actor} approved {n} tasks',
    sent_back: '{actor} sent this back',
    approver_changed: 'You now approve tasks in {project}',
    approver_changed_projects: 'You now approve tasks in {project} and {n} more',
    approver_changed_tasks: 'You now approve tasks in {project}. Waiting for you: {n}',
    approver_changed_task: 'Waiting for your approval',
    approver_changed_owner: "{name} can't approve in {project}. You do",
    approver_changed_owner_tasks: "{name} can't approve in {project}. You do. Waiting for you: {n}",
    aRule: 'a rule',
    pausedFallback: 'something it uses changed',
  },
  welcome: {
    assigned: '{actor} assigned you {task}',
    assigned_by_rule: 'Automation "{rule}" assigned you {task}',
    mentioned: '{actor} mentioned you on {task}',
    one: '{name} shared work with you',
    many: '{n} people shared work with you',
    more: 'and {n} more in your Inbox',
    openInbox: 'Open Inbox',
    gotIt: 'Got it',
  },
  unavailable: {
    title: "This task isn't available",
    body: 'It was removed or you no longer have access.',
    goToInbox: 'Go to Inbox',
  },
} as const;

export type InboxStrings = typeof en;
export const IS = defineStrings('inbox', en, { hi, fr, de });
