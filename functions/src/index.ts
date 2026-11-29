/**
 * Karyavali Cloud Functions (v2, asia-south1).
 *
 * Identity:  beforeUserCreated (claim person, pid claim), onPersonWritten
 *            (peoplePublic projection, Personal project).
 * Callables: matchContacts, ensureDormantPerson, updateProfile, recordShare.
 * Triggers:  onTaskWrite (History, short number, responsibleIds),
 *            onCommentWrite (History), onMemberWrite (memberIds sync),
 *            onProjectWrite (deleted Statuses and tags, retyped Statuses).
 */
import './globalOptions';

export { beforeUserCreated, onPersonWritten } from './handlers/identity';
export { matchContacts, ensureDormantPerson, updateProfile } from './handlers/people';
export { onTaskWrite, onCommentWrite, recordShare } from './handlers/tasks';
export { onMemberWrite } from './handlers/members';
export { onProjectWrite } from './handlers/projects';
