/**
 * Karyavali Cloud Functions (v2, asia-south1).
 *
 * Identity:  beforeUserCreated (claim person, pid claim), onPersonWritten
 *            (peoplePublic projection, Personal project).
 * Callables: matchContacts, ensureDormantPerson, updateProfile, recordShare.
 * Triggers:  onTaskWrite (History, short number, responsibleIds),
 *            onCommentWrite (History, deleted text for the author),
 *            onMemberWrite (memberIds, pending -> active, project History),
 *            onRelationWrite (inverse side, History, blockers),
 *            onProjectWrite (deleted Statuses and tags, retyped Statuses,
 *            project cards).
 * M2 callables: leaveProject, removeMember, transferOwnership.
 * M2b: onInboxWrite (unread counter), sendDueReminders (schedule),
 *      reassignPerson (number change), onAttachmentWrite (History, files,
 *      cover). Inbox and push fan-out runs inside onTaskWrite,
 *      onCommentWrite, onMemberWrite, the member callables and sign-up.
 * M3: moveTask (callable), onTimeLogWrite (History, totals), onPrefsWrite
 *     (digestNextAt), sendDigest (schedule). Linked tasks, repeats, copies
 *     and presence access lists run inside onTaskWrite and onProjectWrite.
 * M4: onRuleWrite (rule count gate, History), onImportJobWrite (resumable
 *     import), exportData, createProjectFromTemplate, saveProjectAsTemplate
 *     (callables). Rule evaluation runs inside onTaskWrite; field clean-up and
 *     rule pausing inside onProjectWrite and onMemberWrite.
 * KD-36: deleteAccount (callable; Settings › Delete account).
 * KD-39: nudgeTask (callable; T3 ⋯ Nudge).
 * KD-49: nudgeProject (callable; J3 ⋯ Nudge everyone).
 * KD-61: nudgeTasks (callable; Nudge the selected tasks).
 * KD-62: startBulkJob (callable; Move the selected tasks), onBulkJobRun (does it).
 */
import './globalOptions';

export { beforeUserCreated, onPersonWritten } from './handlers/identity';
export { matchContacts, ensureDormantPerson, updateProfile } from './handlers/people';
export { onTaskWrite, onCommentWrite, recordShare } from './handlers/tasks';
export { onMemberWrite, leaveProject, removeMember, transferOwnership } from './handlers/members';
export { onRelationWrite } from './handlers/relations';
export { onProjectWrite } from './handlers/projects';
export {
  onInboxWrite,
  sendDueReminders,
  reassignPerson,
  nudgeTask,
  nudgeProject,
  nudgeTasks,
} from './handlers/notify';
export { startBulkJob, onBulkJobRun } from './handlers/jobs';
export { onAttachmentWrite } from './handlers/attachments';
export { moveTask, onTimeLogWrite, onPrefsWrite, sendDigest } from './handlers/m3';
export {
  onRuleWrite,
  onImportJobWrite,
  exportData,
  createProjectFromTemplate,
  saveProjectAsTemplate,
} from './handlers/m4';
export { deleteAccount } from './handlers/account';
