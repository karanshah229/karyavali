import { searchableFieldText } from '@karyavali/shared';

import { taskDueMs } from '@/data/dates';
import { millis } from '@/data/mappers';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { markdownToPlain } from '@/features/tasks/domain/markdown';
import {
  assignedPeople,
  matchesPicks,
  NO_PICKS,
  type Picks,
} from '@/features/tasks/domain/project-people';
import { taskShortId } from '@/features/tasks/domain/task-view';
import { foldText } from '@/features/tasks/domain/text';

/**
 * On-device search (ux-spec X1, data-model "Search: on-device only"). Matching: title,
 * description, tags, short ID and project name; case- and accent-insensitive; every query word
 * must prefix-match a word of the task. The index is built once per data change (memoised by the
 * caller) and queried on each debounced keystroke.
 */

export type SearchScope = 'all' | 'notDone' | 'done' | 'archived';

type IndexedTask = {
  task: TaskDoc;
  shortId: string | null;
  projectName: string;
  titleWords: string[];
  /** All searchable words (title, notes, tags, ID, project name). */
  words: string[];
  updatedMs: number;
  /** Its project is archived: shown only in the All and Archived scopes. */
  projectArchived: boolean;
};

type IndexedProject = { project: ProjectDoc; words: string[] };

export type SearchIndex = {
  tasks: IndexedTask[];
  projects: IndexedProject[];
  byShortId: Map<string, IndexedTask>;
  /** M3: old IDs of moved tasks (E59). */
  byOldId: Map<string, IndexedTask>;
  /** M4: original IDs of imported tasks ("Imported from ABC-12", 12B.11). */
  byImportRef?: Map<string, IndexedTask>;
};

export type SearchResults = {
  /**
   * Exact short-ID match ("home-12" → Go to HOME-12). M3: an old ID of a moved task matches too
   * (`movedFrom` = the ID typed, `shortId` = the current one: "Go to WORK-4", "Now HOME-13").
   */
  jump: { task: TaskDoc; shortId: string; movedFrom?: string; importedFrom?: string } | null;
  projects: ProjectDoc[];
  tasks: { task: TaskDoc; shortId: string | null; projectName: string }[];
  /** Folded query words, for bolding matches. */
  terms: string[];
};

const EMPTY: SearchResults = { jump: null, projects: [], tasks: [], terms: [] };

/** Splits folded text into words (letters and digits, in any script). */
export function words(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function buildSearchIndex(
  projects: readonly ProjectDoc[],
  tasks: readonly TaskDoc[],
  /** M2: assignee names as the viewer sees them (L2) are searchable too. */
  nameOf?: (personId: string) => string,
  /** M2: projects seen only through assignments never appear in PROJECTS. */
  taskOnlyProjects?: ReadonlySet<string>,
): SearchIndex {
  const projectsById = new Map(projects.map((p) => [p.id, p]));
  const byShortId = new Map<string, IndexedTask>();
  const byOldId = new Map<string, IndexedTask>();
  const byImportRef = new Map<string, IndexedTask>();
  // M3 (12A.2): a Linked task appears only when its original isn't on this phone.
  const keys = new Set(tasks.filter((t) => !t.deletedAt).map((t) => `${t.projectId}/${t.id}`));
  const indexed = tasks
    .filter((t) => !t.deletedAt)
    .filter(
      (t) =>
        t.kind !== 'mirror' || !t.source || !keys.has(`${t.source.projectId}/${t.source.taskId}`),
    )
    .map((task) => {
      const project = projectsById.get(task.projectId) ?? null;
      const shortId = taskShortId(task, project);
      const tagNames = (task.tagIds ?? []).map((id) => project?.tags[id]?.name ?? '');
      const titleWords = words(task.title);
      const entry: IndexedTask = {
        task,
        shortId,
        projectName: project?.name ?? '',
        titleWords,
        words: [
          ...titleWords,
          ...words(markdownToPlain(task.description ?? '')),
          ...tagNames.flatMap(words),
          ...(shortId ? [foldText(shortId), ...words(shortId)] : []),
          ...words(project?.name ?? ''),
          ...(nameOf ? (task.assigneeIds ?? []).flatMap((id) => words(nameOf(id))) : []),
          // M4: Text field values, Select option names and the imported original ID.
          ...(task.kind === 'mirror'
            ? []
            : searchableFieldText(project?.fieldDefs, task.fields).flatMap(words)),
          ...(task.importRef ? [foldText(task.importRef), ...words(task.importRef)] : []),
        ],
        updatedMs: millis(task.updatedAt ?? null) ?? 0,
        projectArchived: project?.archived === true,
      };
      if (shortId) byShortId.set(foldText(shortId), entry);
      for (const old of task.previousShortIds ?? []) byOldId.set(foldText(old), entry);
      if (task.importRef) byImportRef.set(foldText(task.importRef), entry);
      return entry;
    });
  return {
    tasks: indexed,
    projects: projects
      .filter((p) => !taskOnlyProjects?.has(p.id))
      .map((project) => ({ project, words: words(project.name) })),
    byShortId,
    byOldId,
    byImportRef,
  };
}

const matchesAll = (terms: string[], haystack: string[]) =>
  terms.every((term) => haystack.some((w) => w.startsWith(term)));

function inScope(e: IndexedTask, scope: SearchScope): boolean {
  const t = e.task;
  if (scope === 'all') return true;
  const archived = t.archived || e.projectArchived;
  if (scope === 'archived') return archived;
  if (archived) return false;
  return scope === 'done' ? t.statusCategory === 'done' : t.statusCategory !== 'done';
}

/** The tasks Show lets through, whatever is typed: the filter offers their projects and people. */
export function tasksInScope(index: SearchIndex, scope: SearchScope): TaskDoc[] {
  return index.tasks.filter((e) => inScope(e, scope)).map((e) => e.task);
}

const ID_RE = /^[a-z][a-z0-9]{1,4}-\d+$/i;
/** Imported IDs (Jira keys can be longer than Karyavali keys). */
const IMPORT_ID_RE = /^[a-z][a-z0-9_]*-\d+$/i;

export function searchIndex(
  index: SearchIndex,
  query: string,
  scope: SearchScope = 'notDone',
  picks: Picks = NO_PICKS,
): SearchResults {
  const q = query.trim();
  if (!q) return EMPTY;
  const terms = words(q);
  const folded = foldText(q);
  const current = ID_RE.test(q) ? index.byShortId.get(folded) : undefined;
  const moved = !current && ID_RE.test(q) ? index.byOldId?.get(folded) : undefined;
  const imported =
    !current && !moved && IMPORT_ID_RE.test(q) ? index.byImportRef?.get(folded) : undefined;
  const jumpEntry = current ?? moved ?? imported;
  if (terms.length === 0) return EMPTY;

  const tasks = index.tasks
    .filter(
      (e) =>
        inScope(e, scope) &&
        matchesPicks(e.task, picks, assignedPeople) &&
        matchesAll(terms, e.words),
    )
    .sort((a, b) => {
      const aTitle = matchesAll(terms, a.titleWords) ? 0 : 1;
      const bTitle = matchesAll(terms, b.titleWords) ? 0 : 1;
      return aTitle - bTitle || b.updatedMs - a.updatedMs;
    })
    .filter((e) => e !== jumpEntry)
    .map((e) => ({ task: e.task, shortId: e.shortId, projectName: e.projectName }));

  const projects = index.projects
    .filter((p) =>
      scope === 'archived' ? p.project.archived : scope === 'all' || !p.project.archived,
    )
    // KD-90: a project is not assigned to anyone, so picked people leave no projects.
    .filter(
      (p) =>
        picks.personIds.length === 0 &&
        (picks.projectIds.length === 0 || picks.projectIds.includes(p.project.id)),
    )
    .filter((p) => matchesAll(terms, p.words))
    .map((p) => p.project);

  return {
    jump: jumpEntry?.shortId
      ? {
          task: jumpEntry.task,
          shortId: jumpEntry.shortId,
          ...(moved ? { movedFrom: q.toUpperCase() } : {}),
          ...(imported ? { importedFrom: imported.task.importRef ?? q.toUpperCase() } : {}),
        }
      : null,
    projects,
    tasks,
    terms,
  };
}

export type TitlePart = { text: string; match: boolean };

/** Splits a title into parts, marking words that start with a query term (bold in the UI). */
export function highlightParts(title: string, terms: readonly string[]): TitlePart[] {
  if (terms.length === 0) return [{ text: title, match: false }];
  const parts: TitlePart[] = [];
  for (const token of title.split(/(\s+)/)) {
    if (!token) continue;
    const word = foldText(token).replace(/^[^\p{L}\p{N}]+/u, '');
    const term = terms.find((t) => word.startsWith(t));
    if (term && /\S/.test(token)) {
      // Bold only the matching prefix, keep the rest plain.
      const lead = token.length - foldText(token).replace(/^[^\p{L}\p{N}]+/u, '').length;
      const end = lead + term.length;
      if (lead > 0) parts.push({ text: token.slice(0, lead), match: false });
      parts.push({ text: token.slice(lead, end), match: true });
      if (end < token.length) parts.push({ text: token.slice(end), match: false });
    } else {
      parts.push({ text: token, match: false });
    }
  }
  // Merge neighbours of the same kind.
  return parts.reduce<TitlePart[]>((acc, p) => {
    const last = acc[acc.length - 1];
    if (last && last.match === p.match) last.text += p.text;
    else acc.push({ ...p });
    return acc;
  }, []);
}

/** F-6 Sort: "Best match" (title matches first, then recent), "Recently updated", "Due date". */
export const SEARCH_SORTS = ['relevance', 'updated', 'due'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/**
 * Re-sorts task results. `relevance` keeps `searchIndex` order; `updated` is newest first; `due`
 * is soonest first with no date last. Ties keep the relevance order.
 */
export function sortSearchTasks<T extends { task: TaskDoc }>(
  tasks: readonly T[],
  sort: SearchSort,
): T[] {
  if (sort === 'relevance') return [...tasks];
  const key = (t: TaskDoc): number =>
    sort === 'updated'
      ? -(millis(t.updatedAt ?? null) ?? -Infinity)
      : (taskDueMs(t) ?? Number.POSITIVE_INFINITY);
  return tasks
    .map((r, i) => ({ r, i, k: key(r.task) }))
    .sort((a, b) => (a.k === b.k ? a.i - b.i : a.k < b.k ? -1 : 1))
    .map((x) => x.r);
}
