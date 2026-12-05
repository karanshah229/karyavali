/**
 * J16 Swimlanes (ux-spec 12A.12, A61): lanes by Assignee, Priority or Tag inside each status
 * column. Same lane order in every column; a lane empty in every column is hidden; a task with
 * several assignees or tags sits in each of their lanes. Pure, unit-tested (swimlanes.test.ts).
 */
import { liveFieldDef, type FieldDef, type Priority, type Tag } from '@karyavali/shared';

import type { BoardColumn } from '@/data/board';
import type { TaskDoc } from '@/data/types';

import { LS } from '../m3-strings';
import { BS } from '../strings';

import type { LanesBy } from '../stores/board-prefs';

export type Lane = {
  key: string;
  title: string;
  kind: 'person' | 'priority' | 'tag' | 'none' | 'linked' | 'option';
  personId?: string;
  priority?: Priority;
  tagColor?: string;
};

export const PRIORITY_LANES: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];

export function defaultLanesBy(peopleCount: number): LanesBy {
  return peopleCount >= 2 ? 'assignee' : 'priority';
}

const fieldOfLanes = (by: LanesBy): string | null => (by.startsWith('field:') ? by.slice(6) : null);

/** Lane keys a task belongs to. */
export function laneKeysOf(task: TaskDoc, by: LanesBy): string[] {
  const linked = task.kind === 'mirror';
  const fieldId = fieldOfLanes(by);
  if (fieldId) {
    // M4: one lane per option (`field-{optionId}`), then "No {field}" (Linked tasks have no fields).
    const v = linked ? undefined : task.fields?.[fieldId];
    return [typeof v === 'string' ? `field-${v}` : 'field-none'];
  }
  if (by === 'priority') return [linked || !task.priority ? 'no-priority' : task.priority];
  if (linked) return ['linked'];
  if (by === 'assignee') {
    const ids = [...new Set(task.assigneeIds)];
    return ids.length ? ids : ['unassigned'];
  }
  const tags = [...new Set(task.tagIds)];
  return tags.length ? tags : ['no-tag'];
}

export type LaneContext = {
  me: string | null;
  personName(id: string): string;
  /** The project's tags, in the project's order. */
  tags: Record<string, Tag>;
  /** M4: field definitions (lanes by a Select field). */
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
};

/** Every possible lane in display order (before hiding empty ones). */
function orderedLanes(by: LanesBy, keys: ReadonlySet<string>, ctx: LaneContext): Lane[] {
  const fieldId = fieldOfLanes(by);
  if (fieldId) {
    const def = liveFieldDef(ctx.fieldDefs, fieldId);
    return [
      ...(def?.options ?? []).map<Lane>((o) => ({
        key: `field-${o.id}`,
        title: o.name,
        kind: 'option',
      })),
      { key: 'field-none', title: `No ${def?.name ?? ''}`.trim(), kind: 'none' },
    ];
  }
  if (by === 'priority') {
    return [
      ...PRIORITY_LANES.map<Lane>((p) => ({
        key: p,
        title: BS.priority[p],
        kind: 'priority',
        priority: p,
      })),
      { key: 'no-priority', title: LS.lanes.noPriority, kind: 'none' },
    ];
  }
  if (by === 'tag') {
    return [
      ...Object.entries(ctx.tags).map<Lane>(([id, t]) => ({
        key: id,
        title: t.name,
        kind: 'tag',
        tagColor: t.color,
      })),
      { key: 'no-tag', title: LS.lanes.noTag, kind: 'none' },
      { key: 'linked', title: LS.lanes.linked, kind: 'linked' },
    ];
  }
  const people = [...keys].filter((k) => k !== 'unassigned' && k !== 'linked');
  const others = people
    .filter((id) => id !== ctx.me)
    .map((id) => ({ id, name: ctx.personName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [
    ...(ctx.me && people.includes(ctx.me)
      ? [{ key: ctx.me, title: LS.lanes.you, kind: 'person' as const, personId: ctx.me }]
      : []),
    ...others.map<Lane>((p) => ({ key: p.id, title: p.name, kind: 'person', personId: p.id })),
    { key: 'unassigned', title: LS.lanes.unassigned, kind: 'none' },
    { key: 'linked', title: LS.lanes.linked, kind: 'linked' },
  ];
}

export type SwimlaneModel = {
  lanes: Lane[];
  /** columnId → laneKey → tasks (in the column's order). */
  cells: Map<string, Map<string, TaskDoc[]>>;
};

/** Lanes for the visible board groups. Lanes with no card in any column are left out. */
export function buildSwimlanes(
  groups: readonly BoardColumn[],
  by: LanesBy,
  ctx: LaneContext,
): SwimlaneModel {
  const cells = new Map<string, Map<string, TaskDoc[]>>();
  const used = new Set<string>();
  for (const g of groups) {
    const lanes = new Map<string, TaskDoc[]>();
    for (const t of g.tasks) {
      for (const key of laneKeysOf(t, by)) {
        used.add(key);
        const list = lanes.get(key) ?? [];
        list.push(t);
        lanes.set(key, list);
      }
    }
    cells.set(g.column.id, lanes);
  }
  const lanes = orderedLanes(by, used, ctx).filter((l) => used.has(l.key));
  // Tags deleted from the project but still on a task: keep them visible, last before "No tag".
  if (by === 'tag') {
    const known = new Set(lanes.map((l) => l.key));
    for (const key of used) {
      if (known.has(key)) continue;
      const at = lanes.findIndex((l) => l.kind === 'none' || l.kind === 'linked');
      lanes.splice(at < 0 ? lanes.length : at, 0, { key, title: LS.lanes.tag, kind: 'tag' });
    }
  }
  return { lanes, cells };
}
