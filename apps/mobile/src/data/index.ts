// Data layer shared by every feature: `import { useTask, updateTask } from '@/data'`. See README.md.
export * from './board';
export * from './dates';
export * from './mappers';
export * from './mutations';
export * from './queries';
export { useOpenTasksKnown } from './corpus';
export * from './types';
export * from './write';
export * from './members';
export * from './people';
// M2 shared work (mobile-task): comments, relations, assignees, project cards, public profiles.
export * from './collab';
export * from './shared-projects';
export * from './collab-mappers';
export * from './collab-mutations';
// M2b saved filters (people/{pid}/savedFilters, ux-spec 12.14).
export * from './saved-filters';
// M2b attachments and cover (12.4.5): Storage uploads through a persisted outbox.
export {
  addAttachment,
  deleteAttachment,
  resetAttachmentOutbox,
  setTaskCover,
  startAttachmentOutbox,
  useAttachments,
  type AttachmentDoc,
  type PreparedFile,
} from './attachments';
// M3 board (mobile-m3-board): Linked tasks, Move to project, Make a copy.
export * from './m3-board';
// M3 repeat writes (mobile-m3-task, ux-spec 12A.14).
export { setTaskRepeat } from './repeat';
