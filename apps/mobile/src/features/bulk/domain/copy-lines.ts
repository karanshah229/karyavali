import { droppedFieldNames, mapTagsByName } from '@karyavali/shared';

import type { ProjectDoc } from '@/data/types';
import { LS } from '@/features/board/m3-strings';
import { fmt } from '@/i18n';

import type { BulkTask } from '../data/bulk-write';

/** What the copies lose because the target doesn't have it: tags, fields (as T16 for one task). */
export function copyDropLines(items: readonly BulkTask[], target: ProjectDoc): string[] {
  const project = target.name;
  const unique = (names: string[]) => [...new Set(names)].join(', ');
  const tags = unique(
    items.flatMap(
      ({ task, project: from }) =>
        mapTagsByName(task.tagIds ?? [], from?.tags ?? {}, target.tags).droppedTagNames,
    ),
  );
  const fields = unique(
    items.flatMap(({ task, project: from }) =>
      droppedFieldNames(task.fields, from?.fieldDefs, target.fieldDefs),
    ),
  );
  return [
    ...(tags ? [fmt(LS.copy.tagsNote, { project, tags })] : []),
    ...(fields ? [fmt(LS.copy.fieldsNote, { project, fields })] : []),
  ];
}
