import * as React from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useProjectRole } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { TableColumnsSheet } from '@/features/board/components/table-columns-sheet';
import {
  FrozenCell,
  RowCells,
  TableFrame,
  useTableLayout,
  type EditKind,
  type TableRowHandlers,
} from '@/features/board/components/table-parts';
import { useTaskPickers } from '@/features/board/components/use-task-pickers';
import { tableRowLabel, type CellContext, type TableColumn } from '@/features/board/domain/table';
import { LS } from '@/features/board/m3-strings';
import { BS } from '@/features/board/strings';
import { selectionKey } from '@/features/bulk/rows';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import {
  blockerResolver,
  type useTaskCompletion,
} from '@/features/tasks/components/completion-gate';
import type { PeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { useStableCallback } from '@/hooks/use-stable-callback';
import { plural } from '@/i18n';

import {
  MY_TABLE_COLUMNS,
  nextTableSort,
  rowsAhead,
  rowWindow,
  topRow,
  type MyTableSort,
} from '../domain/table';
import { myTasksStrings as M } from '../strings';
import { useWorkRights } from './use-work-rights';

type MyTasksTableProps = Omit<TableRowHandlers, 'onEdit'> & {
  /** In the order of the rows. */
  tasks: readonly TaskDoc[];
  /** Every task this phone has of these projects. */
  allTasks: readonly TaskDoc[];
  projectsById: ReadonlyMap<string, ProjectDoc>;
  /** Projects where I only have single tasks: no role there. */
  taskOnly: ReadonlySet<string>;
  directory: PeopleDirectory;
  completion: ReturnType<typeof useTaskCompletion>;
  pid: string | null;
  nowMs: number;
  columns: readonly TableColumn[];
  sort: MyTableSort;
  onSort(sort: MyTableSort): void;
  /** Null: back to the columns at the start. */
  onColumns(columns: TableColumn[] | null): void;
};

/**
 * My Tasks as a Table (KD-68), with the parts of a project's Table. Each row has the Statuses, tags
 * and rights of its own project; a cell I may not edit opens the task. Only the rows near the
 * screen are drawn: every row has the same height, so the space of the others is known. It reads no
 * tasks of its own.
 */
export function MyTasksTable({
  tasks,
  allTasks,
  projectsById,
  taskOnly,
  directory,
  completion,
  pid,
  nowMs,
  columns,
  sort,
  onSort,
  onColumns,
  onOpen,
  onHold,
  onComplete,
}: MyTasksTableProps) {
  const { largeText, rowH } = useTableLayout();
  const windowHeight = useWindowDimensions().height;
  const [viewport, setViewport] = React.useState<number | null>(null);
  const [columnsOpen, setColumnsOpen] = React.useState(false);

  const count = tasks.length;
  const visibleH = viewport ?? windowHeight;
  const { top, ahead, onScrollTo } = useRowsNearScreen(visibleH, rowH);
  const { start, end } = rowWindow({ top, ahead, viewport: visibleH, rowHeight: rowH, count });
  // First only what fills the screen, so the Table opens quickly.
  const last = viewport === null ? Math.min(end, Math.ceil(windowHeight / rowH)) : end;
  const drawn = tasks.slice(start, last);

  // ---------- rights ----------
  // The rows that need my role ask for it while on screen.
  const { canWork, needsRole, roleReaders } = useWorkRights({ projectsById, taskOnly, pid });

  // ---------- cells ----------
  const projectIds = [...new Set(tasks.map((t) => t.projectId))].sort().join('|');
  const contexts = React.useMemo(
    () =>
      new Map(
        projectIds.split('|').map((id): [string, CellContext] => {
          const project = projectsById.get(id);
          return [
            id,
            {
              projectKey: project?.key ?? '',
              projectName: project?.name || M.board.unknownProject,
              statusName: (columnId, category) =>
                project?.columns.find((c) => c.id === columnId)?.name ?? BS.status[category],
              tags: project?.tags ?? {},
              personName: (personId) => directory.person(personId).name,
              nowMs,
            },
          ];
        }),
      ),
    [projectIds, projectsById, directory, nowMs],
  );

  // ---------- editing ----------
  const [edited, setEdited] = React.useState<string | null>(null);
  const project = (edited && projectsById.get(edited)) || null;
  const role = useProjectRole(project && !taskOnly.has(project.id) ? project : null);
  const pickers = useTaskPickers({
    project,
    tasks: React.useMemo(() => allTasks.filter((t) => t.projectId === edited), [allTasks, edited]),
    // Until my role is known: Member, like most. A wrong guess is refused and said so.
    canEdit:
      !!project &&
      !project.archived &&
      !taskOnly.has(project.id) &&
      (role.loading || role.permissions.editTasks),
    isOwner: !!project && project.ownerId === pid,
    completion,
    resolveBlocker: React.useMemo(
      () => blockerResolver(allTasks, (id) => projectsById.get(id)),
      [allTasks, projectsById],
    ),
  });
  const onEdit = useStableCallback((task: TaskDoc, kind: EditKind) => {
    setEdited(task.projectId);
    pickers.open(task, kind);
  });

  const row = (task: TaskDoc) => ({
    task,
    columns,
    ctx: contexts.get(task.projectId) as CellContext,
    height: rowH,
    largeText,
    canChange: canWork(task),
    onOpen,
    onHold,
    onEdit,
  });
  // On a phone a row that leaves the screen is used again for one that comes: much faster than a new
  // one, which left the screen empty after a hard flick. In a browser the keyboard focus would jump
  // to the other task.
  const rowKey = (t: TaskDoc, i: number) =>
    Platform.OS === 'web' ? selectionKey(t) : String((start + i) % (end - start));
  const before = <View style={{ height: start * rowH }} />;
  const after = <View style={{ height: (count - start - drawn.length) * rowH }} />;

  return (
    <View testID={TestIds.myTasksList.table} className="flex-1">
      <TableFrame
        columns={columns}
        sort={sort}
        onHeaderSort={(header) => {
          const next = nextTableSort(sort, header);
          if (next) onSort(next);
        }}
        onColumns={() => setColumnsOpen(true)}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onScroll={(e) => onScrollTo(e.nativeEvent.contentOffset.y)}
        frozen={
          <>
            {before}
            {drawn.map((t, i) => (
              <TaskCell key={rowKey(t, i)} {...row(t)} onComplete={onComplete} />
            ))}
            {after}
          </>
        }
        cells={
          <>
            {before}
            {drawn.map((t, i) => (
              <Cells
                key={rowKey(t, i)}
                {...row(t)}
                project={projectsById.get(t.projectId) ?? null}
              />
            ))}
            {after}
          </>
        }
        footer={
          <Text
            testID={TestIds.table.count}
            variant="footnote"
            className="px-4 py-3 text-muted-foreground"
          >
            {plural(count, { one: LS.table.countOne, other: LS.table.count })}
          </Text>
        }
      />
      {roleReaders(drawn.filter(needsRole).map((t) => t.projectId))}
      {pickers.element}
      <TableColumnsSheet
        open={columnsOpen}
        builtIns={MY_TABLE_COLUMNS}
        columns={columns}
        onChange={onColumns}
        onReset={() => onColumns(null)}
        onClose={() => setColumnsOpen(false)}
      />
    </View>
  );
}

const CALM_MS = 90;

/** Where the list is and how far ahead to draw. Changes only when other rows come near the screen. */
function useRowsNearScreen(viewport: number, rowH: number) {
  const [near, setNear] = React.useState({ top: 0, ahead: 0 });
  const last = React.useRef({ y: 0, at: 0 });
  const calm = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(calm.current), []);

  const put = (top: number, ahead: number) =>
    setNear((n) => (n.top === top && n.ahead === ahead ? n : { top, ahead }));
  const onScrollTo = (y: number) => {
    const at = performance.now();
    const speed = (y - last.current.y) / Math.max(8, at - last.current.at);
    last.current = { y, at };
    clearTimeout(calm.current);
    // Stopped, also when a finger stops it: the rows around the screen again.
    calm.current = setTimeout(() => put(topRow(y, rowH), 0), CALM_MS);
    put(topRow(y, rowH), rowsAhead(speed, viewport, rowH));
  };
  return { ...near, onScrollTo };
}

type RowProps = Omit<TableRowHandlers, 'onComplete'> & {
  task: TaskDoc;
  columns: readonly TableColumn[];
  ctx: CellContext;
  height: number;
  largeText: boolean;
  canChange: boolean;
};

const TaskCell = React.memo(function TaskCell({
  columns,
  ctx,
  ...rest
}: RowProps & Pick<TableRowHandlers, 'onComplete'>) {
  return (
    <FrozenCell
      {...rest}
      label={tableRowLabel(rest.task, columns, ctx)}
      canComplete={rest.canChange && rest.task.kind !== 'mirror'}
    />
  );
});

const Cells = React.memo(function Cells({
  project,
  ...rest
}: RowProps & { project: ProjectDoc | null }) {
  return (
    <RowCells
      {...rest}
      projectIcon={
        <ProjectIcon
          name={rest.ctx.projectName ?? ''}
          color={project?.color}
          avatar={project?.avatar}
          size={16}
        />
      }
    />
  );
});
