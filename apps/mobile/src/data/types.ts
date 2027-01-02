import type {
  AuditEvent,
  Column,
  Project,
  StatusCategory,
  Tag,
  Task,
  TimestampLike,
} from '@karyavali/shared';

/** Sync state of a document as seen from this phone (ux-spec F8). */
export type SyncMeta = {
  /** Local changes the server has not acknowledged yet ("Pending" chip). */
  pending: boolean;
  /** Served from the on-device cache (offline or before the first server answer). */
  fromCache: boolean;
};

/** A project as the UI uses it: shared `Project` + id + sync meta. Columns are sorted. */
export type ProjectDoc = Project<TimestampLike> &
  SyncMeta & {
    id: string;
    /** `columns` sorted by `order` (board order). */
    columns: Column[];
    tags: Record<string, Tag>;
    personal: boolean;
  };

/** A task as the UI uses it: shared `Task` + ids + sync meta. */
export type TaskDoc = Task<TimestampLike> &
  SyncMeta & {
    id: string;
    projectId: string;
  };

/** History entry (audit/{eventId}). `at` is null while the server time is not set. */
export type HistoryEvent = AuditEvent<TimestampLike> & { id: string };

/** Pin of a project or a task (people/{pid}/pins/{pinId}). */
export type Pin = {
  id: string;
  kind: 'project' | 'task';
  projectId: string;
  taskId: string | null;
  /** Fractional order key (user's drag order of pinned projects, J1). */
  order: string;
};

/** Result shape of every list hook. */
export type ListState<T> = {
  data: T[];
  /** No answer yet from the cache or the server. */
  loading: boolean;
  error: string | null;
  /**
   * Nothing is stored here and the server has not answered yet, so this may not be empty at all
   * (KD-66). Goes away when the server answers, when offline, and after FIRST_ANSWER_MS.
   */
  unconfirmed?: boolean;
  /**
   * The server has answered, so nothing is missing from `data` (KD-65). Until then it is what is
   * stored on this device, which can be a part of the list.
   */
  answered?: boolean;
  /**
   * This answer comes from what is stored on this device only. A task can be missing from it for a
   * moment: right after a page load a browser can show its stored version from before the last
   * change, until the server answers (KD-58).
   */
  fromCache?: boolean;
};

/** Result shape of every single-document hook. */
export type DocState<T> = {
  data: T | null;
  loading: boolean;
  /** The document does not exist (or is not readable). */
  missing: boolean;
  error: string | null;
};

export type { Column, StatusCategory, Tag };
