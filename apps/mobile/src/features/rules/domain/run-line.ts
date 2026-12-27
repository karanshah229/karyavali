/**
 * J21 "RECENT RUNS" lines (ux-spec 12B.9): what one run did ("Assigned Amit, set due Fri 5 Dec")
 * or why it was skipped ("Skipped: HOME-12 is blocked"). People are named as this phone shows
 * them (L2). Pure, unit-tested.
 */
import {
  RULE_ACTOR,
  RULE_CREATOR,
  type RuleAppliedAction,
  type RuleRunDoc,
  type RuleSkipReason,
} from '@karyavali/shared';

import { formatFieldDate } from '@/features/fields/domain/field-format';
import { fmt } from '@/i18n';

import { RS } from '../strings';

type Names = {
  personName(id: string): string;
  fieldName(id: string): string | null;
};

function appliedText(a: RuleAppliedAction, names: Names): string {
  const label = a.label ?? '';
  switch (a.kind) {
    case 'move':
      return fmt(RS.runs.move, { label });
    case 'priority':
      return a.value ? fmt(RS.runs.priority, { label }) : RS.runs.priorityNone;
    case 'add_tag':
      return fmt(RS.runs.add_tag, { label });
    case 'remove_tag':
      return fmt(RS.runs.remove_tag, { label });
    case 'assign': {
      const id = typeof a.value === 'string' ? a.value : null;
      const name =
        id && id !== RULE_ACTOR && id !== RULE_CREATOR ? names.personName(id) : label || '…';
      return fmt(RS.runs.assign, { label: name });
    }
    case 'due':
      return a.value
        ? fmt(RS.runs.due, {
            label: typeof a.value === 'string' ? formatFieldDate(a.value) : label,
          })
        : RS.runs.dueRemoved;
    case 'field': {
      const field = (a.fieldId && names.fieldName(a.fieldId)) || '…';
      return a.value === null || a.value === undefined
        ? fmt(RS.runs.fieldCleared, { field })
        : fmt(RS.runs.field, { field, label: label || String(a.value) });
    }
    case 'archive':
      return RS.runs.archive;
    default:
      return '';
  }
}

/** "{ID} is blocked" and the other skip reasons. */
export function skipText(reason: RuleSkipReason | null, shortId: string | null): string {
  const ID = shortId ?? RS.runs.aTask;
  switch (reason) {
    case 'blocked':
      return fmt(RS.runs.blocked, { ID });
    case 'needs_approval':
      return fmt(RS.runs.needs_approval, { ID });
    case 'needs_photo':
      return fmt(RS.runs.needs_photo, { ID });
    case 'assignees_full':
      return fmt(RS.runs.assignees_full, { ID });
    case 'task_gone':
      return fmt(RS.runs.task_gone, { ID });
    default:
      return RS.runs.no_change;
  }
}

/** One run's line: applied changes, else "Skipped: {reason}". */
export function runLine(
  run: Pick<RuleRunDoc, 'applied' | 'skipped' | 'skipReason' | 'outcome' | 'shortId'>,
  names: Names,
): string {
  const applied = (run.applied ?? []).map((a) => appliedText(a, names)).filter(Boolean);
  if (applied.length && run.outcome !== 'skipped') {
    const text = applied.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  const reason = run.skipReason ?? run.skipped?.[0]?.reason ?? null;
  return fmt(RS.editor.skipped, { reason: skipText(reason, run.shortId) });
}
