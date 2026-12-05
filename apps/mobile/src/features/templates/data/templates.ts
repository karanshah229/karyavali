import {
  collection,
  deleteDoc,
  doc,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  buildTemplateFromProject,
  COL,
  paths,
  planProjectFromTemplate,
  type ProjectTaskForTemplate,
  type RuleDoc,
  type TemplateDoc,
  type TimestampLike,
} from '@karyavali/shared';

import { commit, millis, newId, type ListState, type ProjectDoc } from '@/data';
import { useLiveQuery } from '@/data/subscribe';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import {
  savedTemplateSubtitle,
  type TemplateContent,
  type TemplateEntry,
} from '../domain/templates';

/**
 * Templates data (12B.15–12B.17, E80). Saved templates are private docs at
 * people/{pid}/templates/{id}; the rules let their owner read, write and delete them, so saving,
 * renaming, deleting and using a template all work offline through `commit()` (the
 * `saveProjectAsTemplate` / `createProjectFromTemplate` callables are the online equivalents and
 * are not needed here).
 */

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const ref = (path: string) => doc(db(), path);

export type SavedTemplate = Extract<TemplateEntry, { kind: 'saved' }> & { pending: boolean };

function toSavedTemplate(
  id: string,
  d: Partial<TemplateDoc<TimestampLike>>,
  pending: boolean,
): SavedTemplate | null {
  if (typeof d.name !== 'string' || !Array.isArray(d.columns)) return null;
  const template: TemplateContent = {
    name: d.name,
    icon: d.icon ?? null,
    color: d.color ?? null,
    columns: d.columns,
    tags: d.tags ?? [],
    fieldDefs: d.fieldDefs ?? [],
    rules: d.rules ?? [],
    defaultCompletionMode: d.defaultCompletionMode === 'all' ? 'all' : 'any',
    starterTasks: d.starterTasks ?? [],
  };
  return {
    kind: 'saved',
    id,
    subtitle: savedTemplateSubtitle(template),
    template,
    createdAtMs: millis(d.createdAt ?? null),
    pending,
  };
}

/** My saved templates, newest first (TEMPLATE_QUERIES.mine; a pending one sorts first). */
export function useMyTemplates(): ListState<SavedTemplate> {
  const pid = useAuthStore((s) => s.pid);
  const state = useLiveQuery(
    pid ? `templates:${pid}` : null,
    () =>
      query(
        collection(db(), `${COL.people}/${pid as string}/${COL.templates}`),
        orderBy('createdAt', 'desc'),
      ),
    (d, meta) =>
      toSavedTemplate(d.id, d.data() as Partial<TemplateDoc<TimestampLike>>, meta.pending),
  );
  const data = [...state.data].sort(
    (a, b) =>
      (b.createdAtMs ?? Number.MAX_SAFE_INTEGER) - (a.createdAtMs ?? Number.MAX_SAFE_INTEGER),
  );
  return { ...state, data };
}

export type ProjectRuleDoc = Pick<
  RuleDoc,
  'name' | 'enabled' | 'order' | 'trigger' | 'conditions' | 'actions' | 'state'
> & { id: string };

/** The project's rules in run order (J24 "{n} rules" and the saved template). Owner reads. */
export function useTemplateProjectRules(projectId: string | null): ListState<ProjectRuleDoc> {
  return useLiveQuery(
    projectId ? `template-rules:${projectId}` : null,
    () =>
      query(
        collection(db(), `${paths.project(projectId as string)}/${COL.rules}`),
        orderBy('order'),
      ),
    (d) => {
      const r = d.data() as Partial<RuleDoc>;
      if (typeof r.name !== 'string' || !r.trigger) return null;
      return {
        id: d.id,
        name: r.name,
        enabled: r.enabled === true,
        order: r.order ?? '',
        trigger: r.trigger,
        conditions: r.conditions ?? [],
        actions: r.actions ?? [],
        state: r.state === 'paused' ? 'paused' : 'active',
      };
    },
  );
}

/**
 * J24 "Save" (Owner): builds the template on the phone and writes it. `replaceId` = the id of my
 * template with the same name (after "Replace?"), which is overwritten in place.
 */
export function saveProjectTemplate(input: {
  name: string;
  project: ProjectDoc;
  rules: readonly ProjectRuleDoc[];
  tasks: readonly ProjectTaskForTemplate[];
  includeOpenTasks: boolean;
  replaceId?: string | null;
}): string {
  const pid = requirePid();
  const id = input.replaceId ?? newId(`${COL.people}/${pid}/${COL.templates}`);
  const docData = buildTemplateFromProject(
    {
      name: input.name,
      project: input.project,
      rules: input.rules,
      tasks: input.tasks,
      includeOpenTasks: input.includeOpenTasks,
    },
    serverTimestamp(),
  );
  commit(setDoc(ref(paths.template(pid, id)), docData as DocumentData), {
    label: 'Save as template',
    projectId: input.project.id,
  });
  return id;
}

export function renameTemplate(templateId: string, name: string) {
  const pid = requirePid();
  commit(
    updateDoc(ref(paths.template(pid, templateId)), {
      name: name.trim(),
      updatedAt: serverTimestamp(),
    }),
    { label: 'Rename template' },
  );
}

export function deleteTemplate(templateId: string) {
  const pid = requirePid();
  commit(deleteDoc(ref(paths.template(pid, templateId))), { label: 'Delete template' });
}

/**
 * J2 "Create" with a template (works offline): batch 1 = the project and my member doc, batch 2 =
 * its rules and starter tasks (the rules need the project to exist first). Returns the project id.
 */
export function createProjectFromTemplate(input: {
  template: TemplateContent;
  name: string;
  key: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  includeStarterTasks: boolean;
  keysInUse: readonly string[];
}): string {
  const pid = requirePid();
  const projectId = newId(COL.projects);
  const docs = planProjectFromTemplate(
    {
      template: input.template,
      projectId,
      name: input.name,
      key: input.key,
      ownerId: pid,
      description: input.description,
      color: input.color,
      icon: input.icon,
      includeStarterTasks: input.includeStarterTasks,
      keysInUse: input.keysInUse,
      newId: () => newId(COL.projects),
    },
    serverTimestamp(),
  );
  const first = writeBatch(db());
  first.set(ref(paths.project(projectId)), docs.project as DocumentData);
  first.set(ref(paths.member(projectId, pid)), docs.ownerMember as DocumentData);
  commit(first.commit(), { label: 'Create project', projectId });
  if (docs.rules.length || docs.tasks.length) {
    const second = writeBatch(db());
    for (const r of docs.rules) second.set(ref(paths.rule(projectId, r.id)), r.doc as DocumentData);
    for (const t of docs.tasks) second.set(ref(paths.task(projectId, t.id)), t.doc as DocumentData);
    commit(second.commit(), { label: 'Create project', projectId });
  }
  return projectId;
}
