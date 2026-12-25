/**
 * M4 functions (ux-spec 12B, E71–E80): rule writes, the import job,
 * export, and templates. Rule evaluation itself runs inside onTaskWrite;
 * field clean-up and rule pausing inside onProjectWrite / onMemberWrite.
 */
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type {
  CreateProjectFromTemplateRequest,
  CreateProjectFromTemplateResult,
  ExportResult,
  SaveAsTemplateRequest,
  SaveAsTemplateResult,
} from '@karyavali/shared';
import { PHONE_HMAC_SECRET, phoneHmacSecret } from '../config';
import { db } from '../lib/admin';
import { handleRuleWrite } from '../automation/service';
import {
  claimImportJob,
  finishImport,
  ImportStop,
  IMPORT_MAX_ATTEMPTS,
  runImport,
  stopImport,
} from '../imports/service';
import { ExportFailure, parseExportRequest, runExport } from '../exports/service';
import {
  createProjectFromTemplate as createFromTemplate,
  saveProjectAsTemplate as saveAsTemplate,
  TemplateFailure,
} from '../templates/service';
import { requirePid } from './people';

/**
 * projects/{p}/rules/{ruleId}: keeps `activeRuleCount` / `rulesVersion` on
 * the project (rule gate and cache key), the 10-rule backstop, and project
 * History for the Owner's rule changes.
 */
export const onRuleWrite = onDocumentWritten(
  'projects/{projectId}/rules/{ruleId}',
  async (event) => {
    await handleRuleWrite(db(), {
      eventId: event.id,
      projectId: event.params.projectId,
      ruleId: event.params.ruleId,
      before: event.data?.before.data() ?? null,
      after: event.data?.after.data() ?? null,
    });
  },
);

/**
 * people/{pid}/imports/{importId}: runs an import when its job becomes
 * `queued` (created, or "Try again" on a stopped one). Resumable: trigger
 * retries continue where it stopped without duplicates; after
 * IMPORT_MAX_ATTEMPTS the job is marked stopped (Inbox "The import stopped").
 */
export const onImportJobWrite = onDocumentWritten(
  {
    document: 'people/{personId}/imports/{importId}',
    retry: true,
    timeoutSeconds: 540,
    memory: '1GiB',
    secrets: [PHONE_HMAC_SECRET],
  },
  async (event) => {
    const { personId, importId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    if (!after || after.state !== 'queued' || before?.state === 'queued') return;
    const firestore = db();
    const claim = await claimImportJob(firestore, personId, importId, event.id);
    if (!claim) return;
    if ('busy' in claim) {
      logger.info('import refused: another import is running', { personId, importId });
      return;
    }
    if (claim.attempt > IMPORT_MAX_ATTEMPTS) {
      await stopImport(firestore, { personId, importId, code: 'failed', attempt: claim.attempt });
      return;
    }
    try {
      const r = await runImport(firestore, {
        personId,
        importId,
        job: claim.job,
        phoneSecret: phoneHmacSecret,
      });
      await finishImport(firestore, { personId, importId, written: r.written });
      logger.info('import finished', {
        personId,
        importId,
        projectId: r.projectId,
        tasks: r.written,
      });
    } catch (err) {
      if (err instanceof ImportStop) {
        logger.warn('import stopped', { personId, importId, code: err.code });
        await stopImport(firestore, { personId, importId, code: err.code, attempt: claim.attempt });
        return;
      }
      logger.error('import attempt failed', {
        personId,
        importId,
        attempt: claim.attempt,
        error: String(err),
      });
      if (claim.attempt >= IMPORT_MAX_ATTEMPTS) {
        await stopImport(firestore, { personId, importId, code: 'failed', attempt: claim.attempt });
        return;
      }
      throw err; // retried with the same event
    }
  },
);

/**
 * Export (12B.13, E79). Request: ExportRequest; result: ExportResult.
 * Errors: `failed-precondition` with `details.code` in EXPORT_ERROR_CODES
 * (`daily_limit`, `not_member`, `expired`, `no_access`), `not-found`, `invalid-argument`.
 */
export const exportData = onCall(
  { timeoutSeconds: 300, memory: '1GiB' },
  async (request): Promise<ExportResult> => {
    const pid = requirePid(request);
    try {
      return await runExport(db(), pid, parseExportRequest(request.data));
    } catch (err) {
      if (err instanceof ExportFailure) {
        if (err.code === 'invalid') throw new HttpsError('invalid-argument', err.message);
        if (err.code === 'not_found')
          throw new HttpsError('not-found', err.message, { code: err.code });
        throw new HttpsError('failed-precondition', err.message, { code: err.code });
      }
      throw err;
    }
  },
);

function str(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

function templateError(err: unknown): never {
  if (err instanceof TemplateFailure) {
    if (err.code === 'not_found')
      throw new HttpsError('not-found', err.message, { code: err.code });
    if (err.code === 'invalid')
      throw new HttpsError('invalid-argument', err.message, { code: err.code });
    throw new HttpsError('failed-precondition', err.message, { code: err.code });
  }
  throw err;
}

/**
 * "Start from a template" online (12B.16): the project, its statuses, tags,
 * fields, rules (person-naming ones paused `needs_person`) and starter tasks.
 * Request: CreateProjectFromTemplateRequest. The app may instead write the
 * same docs offline with `planProjectFromTemplate`.
 */
export const createProjectFromTemplate = onCall(
  async (request): Promise<CreateProjectFromTemplateResult> => {
    const pid = requirePid(request);
    const d = (request.data ?? {}) as Partial<
      Record<keyof CreateProjectFromTemplateRequest, unknown>
    >;
    const projectId = str(d.projectId, 128);
    const name = str(d.name, 40);
    const key = str(d.key, 5);
    if (!projectId || !/^[A-Za-z0-9_-]+$/.test(projectId) || projectId.startsWith('personal_'))
      throw new HttpsError('invalid-argument', 'projectId is required');
    if (!name || !key) throw new HttpsError('invalid-argument', 'name and key are required');
    try {
      return await createFromTemplate(db(), pid, {
        templateKey: str(d.templateKey, 40),
        templateId: str(d.templateId, 128),
        projectId,
        name,
        key,
        description: typeof d.description === 'string' ? d.description.slice(0, 280) : null,
        ...(d.color !== undefined ? { color: typeof d.color === 'string' ? d.color : null } : {}),
        ...(d.icon !== undefined ? { icon: typeof d.icon === 'string' ? d.icon : null } : {}),
        includeStarterTasks: d.includeStarterTasks !== false,
        locale: typeof d.locale === 'string' ? d.locale.slice(0, 10) : null,
      });
    } catch (err) {
      templateError(err);
    }
  },
);

/** J24 "Save as template" (Owner only). Request: SaveAsTemplateRequest. */
export const saveProjectAsTemplate = onCall(async (request): Promise<SaveAsTemplateResult> => {
  const pid = requirePid(request);
  const d = (request.data ?? {}) as Partial<Record<keyof SaveAsTemplateRequest, unknown>>;
  const projectId = str(d.projectId, 128);
  const name = typeof d.name === 'string' ? d.name : '';
  if (!projectId) throw new HttpsError('invalid-argument', 'projectId is required');
  try {
    return await saveAsTemplate(db(), pid, {
      projectId,
      name,
      includeOpenTasks: d.includeOpenTasks === true,
      replace: d.replace === true,
    });
  } catch (err) {
    templateError(err);
  }
});
