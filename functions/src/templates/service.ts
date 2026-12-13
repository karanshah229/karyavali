/**
 * M4 templates on the server (ux-spec 12B.15–12B.17, E80, A86, A87, A95):
 * the online path of "Start from a template" and J24 "Save as template".
 * Both use the shared planners (packages/shared templates.ts), the same
 * ones the app uses offline.
 */
import {
  FieldValue,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  buildTemplateFromProject,
  builtInTemplate,
  COL,
  isLocale,
  planProjectFromTemplate,
  resolveLocale,
  replaceServerTime,
  TEMPLATE_LIMITS,
  templateWithName,
  validateProjectKey,
  validateTemplateName,
  type Column,
  type CreateProjectFromTemplateRequest,
  type CreateProjectFromTemplateResult,
  type FieldDef,
  type ProjectTaskForTemplate,
  type RuleDoc,
  type SaveAsTemplateRequest,
  type SaveAsTemplateResult,
  type Tag,
  type TemplateDoc,
  type TemplateErrorCode,
} from '@karyavali/shared';
import { writeProjectAuditEvents } from '../audit/service';

export class TemplateFailure extends Error {
  constructor(
    readonly code: TemplateErrorCode | 'key_taken',
    message: string,
  ) {
    super(message);
  }
}

/** Create a project from a built-in or saved template (caller = Owner). */
export async function createProjectFromTemplate(
  db: Firestore,
  pid: string,
  req: CreateProjectFromTemplateRequest,
): Promise<CreateProjectFromTemplateResult> {
  let template: Pick<
    TemplateDoc,
    | 'name'
    | 'icon'
    | 'color'
    | 'columns'
    | 'tags'
    | 'fieldDefs'
    | 'rules'
    | 'defaultCompletionMode'
    | 'starterTasks'
  > | null = null;
  if (req.templateKey) {
    // D16: a built-in is app text; the project gets it in the creator's language.
    let locale = isLocale(req.locale) ? req.locale : null;
    if (!locale) {
      const me = await db.collection(COL.people).doc(pid).get();
      locale = resolveLocale(me.get('locale'));
    }
    template = builtInTemplate(req.templateKey, locale);
  } else if (req.templateId) {
    const snap = await db
      .collection(COL.people)
      .doc(pid)
      .collection(COL.templates)
      .doc(req.templateId)
      .get();
    template = (snap.data() as TemplateDoc | undefined) ?? null;
  }
  if (!template) throw new TemplateFailure('not_found', 'Template not found');
  const mine = await db.collection(COL.projects).where('memberIds', 'array-contains', pid).get();
  const keysInUse = mine.docs
    .map((d) => d.get('key') as unknown)
    .filter((k): k is string => typeof k === 'string');
  if (validateProjectKey(req.key, keysInUse) === 'key_taken')
    throw new TemplateFailure('key_taken', 'Key in use');
  const projectRef = db.collection(COL.projects).doc(req.projectId);
  let docs;
  try {
    docs = planProjectFromTemplate(
      {
        template,
        projectId: req.projectId,
        name: req.name,
        key: req.key,
        ownerId: pid,
        description: req.description ?? null,
        ...(req.color !== undefined ? { color: req.color } : {}),
        ...(req.icon !== undefined ? { icon: req.icon } : {}),
        includeStarterTasks: req.includeStarterTasks,
        keysInUse,
        newId: () => projectRef.collection(COL.tasks).doc().id,
      },
      FieldValue.serverTimestamp(),
    );
  } catch {
    throw new TemplateFailure('invalid', 'Invalid project');
  }
  const project = replaceServerTime(
    docs.project,
    FieldValue.serverTimestamp(),
  ) as unknown as DocumentData;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(projectRef);
    if (snap.exists) throw new TemplateFailure('invalid', 'Project id in use');
    tx.create(projectRef, project);
    tx.create(projectRef.collection(COL.members).doc(pid), docs.ownerMember);
  });
  // Rules and starter tasks after the project exists.
  const writes: { ref: DocumentReference; data: DocumentData }[] = [
    ...docs.rules.map((r) => ({
      ref: projectRef.collection(COL.rules).doc(r.id),
      data: r.doc,
    })),
    ...docs.tasks.map((t) => ({
      ref: projectRef.collection(COL.tasks).doc(t.id),
      data: t.doc,
    })),
  ];
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const w of writes.slice(i, i + 400)) batch.create(w.ref, w.data);
    await batch.commit();
  }
  await writeProjectAuditEvents(
    db,
    req.projectId,
    `template_${req.projectId}`,
    { actorId: pid, actorKind: 'user' },
    [
      {
        type: 'project_from_template',
        field: null,
        old: null,
        new: template.name,
        meta: { templateName: template.name },
      },
    ],
  );
  return {
    projectId: req.projectId,
    rules: docs.rules.length,
    tasks: docs.tasks.length,
    pausedRules: docs.rules.filter((r) => r.doc.state === 'paused').length,
  };
}

/** J24: save the project's structure (and optionally open tasks) as the caller's template. Owner only. */
export async function saveProjectAsTemplate(
  db: Firestore,
  pid: string,
  req: SaveAsTemplateRequest,
): Promise<SaveAsTemplateResult> {
  const projectRef = db.collection(COL.projects).doc(req.projectId);
  const project = (await projectRef.get()).data();
  if (!project) throw new TemplateFailure('not_found', 'Project not found');
  if (project.ownerId !== pid)
    throw new TemplateFailure('not_owner', 'Only the Owner saves templates');
  const col = db.collection(COL.people).doc(pid).collection(COL.templates);
  const existing = (await col.get()).docs.map((d) => ({
    id: d.id,
    name: String(d.get('name') ?? ''),
  }));
  const code = validateTemplateName(req.name, existing);
  if (code === 'required' || code === 'too_long')
    throw new TemplateFailure('invalid', 'Name 1–40 characters');
  const same = templateWithName(existing, req.name);
  if (same && !req.replace) throw new TemplateFailure('name_taken', 'A template has this name');
  if (!same && existing.length >= TEMPLATE_LIMITS.maxTemplates)
    throw new TemplateFailure('limit', 'Up to 20 templates');
  const rules = (await projectRef.collection(COL.rules).orderBy('order').get()).docs.map(
    (d) => d.data() as RuleDoc,
  );
  let tasks: ProjectTaskForTemplate[] = [];
  if (req.includeOpenTasks) {
    const snap = await projectRef
      .collection(COL.tasks)
      .where('deletedAt', '==', null)
      .where('archived', '==', false)
      .get();
    tasks = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ProjectTaskForTemplate, 'id'>),
    }));
  }
  const doc = buildTemplateFromProject(
    {
      name: req.name,
      project: {
        columns: Array.isArray(project.columns) ? (project.columns as Column[]) : [],
        tags: (project.tags ?? {}) as Record<string, Tag>,
        defaultCompletionMode: project.defaultCompletionMode === 'all' ? 'all' : 'any',
        color: typeof project.color === 'string' ? project.color : null,
        avatar: typeof project.avatar === 'string' ? project.avatar : null,
        fieldDefs: (project.fieldDefs ?? {}) as Record<string, FieldDef<unknown>>,
      },
      rules,
      tasks,
      includeOpenTasks: req.includeOpenTasks,
    },
    FieldValue.serverTimestamp(),
  );
  const ref = same ? col.doc(same.id) : col.doc();
  await ref.set(doc as unknown as DocumentData);
  return {
    templateId: ref.id,
    replaced: !!same,
    starterTasks: doc.starterTasks.length,
    rules: doc.rules.length,
  };
}
