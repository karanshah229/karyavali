import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  BellRing,
  Calendar,
  CircleCheck,
  Copy,
  FileUp,
  Flag,
  FolderInput,
  Layers,
  MessageCircle,
  Pin,
  PinOff,
  RotateCcw,
  Tag,
  Trash2,
  UserMinus,
  UserPlus,
  UserX,
} from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { LS } from '@/features/board/m3-strings';
import { IES } from '@/features/import-export/strings';
import { shareStrings } from '@/features/tasks/share-strings';

import { SelectionBar, type BarAction } from './selection-bar';
import { useBulkActions, type SingleTaskActions } from '../hooks/use-bulk-actions';
import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';
import type { Selection } from '../selection';

/** The rest of one ticked task's menu in More, by section (RFC order). */
const MORE_SECTIONS: readonly (readonly string[])[] = [
  ['open', 'original'],
  ['up', 'down'],
];

export type BulkBarProps = {
  selection: Selection;
  /** The task behind a key, with its project and my role there. */
  itemOf(key: string): BulkTask | null;
  /** Every task this phone has of a project (for the place in the new Status, and subtasks). */
  tasksIn(projectId: string): readonly TaskDoc[];
  single: SingleTaskActions;
  /** The task's own menu: while one task is ticked, its other actions come from here. */
  menuFor(task: TaskDoc): SheetAction[];
  /** A filter or search is on: how many tasks it shows, of how many. */
  filter: { shown: number; total: number } | null;
  className?: string;
};

/** The selection bar of the task views (KD-48): see `SelectionBar` for how it looks. */
export function BulkBar({
  selection,
  itemOf,
  tasksIn,
  single,
  menuFor,
  filter,
  className,
}: BulkBarProps) {
  const [statusOpen, setStatusOpen] = React.useState(false);
  const bulk = useBulkActions({ selection, itemOf, tasksIn, single });
  const none = bulk.count === 0;
  const menu = bulk.only ? menuFor(bulk.only.task) : [];

  /** One ticked task: the action of its own menu, with that menu's question. */
  const own = (key: string, testID: string): (BarAction & { shown: boolean })[] => {
    const a = menu.find((m) => m.key === key);
    return a?.icon
      ? [
          {
            ...a,
            icon: a.icon,
            testID,
            menuTestID: a.testID,
            shown: true,
            later: key !== 'archive',
          },
        ]
      : [];
  };
  const { archive, delete: remove, pin } = TestIds.bulk;
  const actions: (BarAction & { shown: boolean })[] = [
    {
      key: 'complete',
      shown: none || bulk.allowed.complete,
      label: BKS[bulk.kind],
      icon: bulk.kind === 'reopen' ? RotateCcw : CircleCheck,
      testID: TestIds.bulk.complete,
      onPress: bulk.complete,
    },
    {
      key: 'status',
      shown: none || bulk.allowed.status,
      label: BKS.changeStatus,
      icon: ArrowRight,
      testID: TestIds.bulk.changeStatus,
      onPress: () => setStatusOpen(true),
    },
    {
      key: 'assign',
      shown: none || bulk.allowed.assign,
      label: BKS.assign,
      icon: UserPlus,
      testID: TestIds.bulk.assign,
      onPress: bulk.assign,
    },
    {
      key: 'nudge',
      shown: none || bulk.allowed.nudge,
      firstInMore: true,
      label: BKS.nudge,
      icon: BellRing,
      testID: TestIds.bulk.nudge,
      onPress: bulk.nudge,
    },
    {
      key: 'share',
      shown: bulk.allowed.share,
      firstInMore: true,
      later: true,
      label: shareStrings.title,
      icon: MessageCircle,
      testID: TestIds.bulk.share,
      onPress: bulk.share,
    },
    {
      key: 'unassign',
      shown: bulk.allowed.unassign,
      later: true,
      label: BKS.unassign,
      icon: UserMinus,
      testID: TestIds.bulk.unassign,
      onPress: bulk.unassign,
    },
    {
      key: 'unassign-me',
      shown: bulk.allowed.unassignMe,
      later: true,
      label: BKS.unassign_me,
      icon: UserX,
      testID: TestIds.bulk.unassignMe,
      onPress: bulk.unassignMe,
    },
    {
      key: 'due',
      shown: bulk.allowed.due,
      later: true,
      label: BKS.due,
      icon: Calendar,
      testID: TestIds.bulk.due,
      onPress: bulk.due,
    },
    {
      key: 'priority',
      shown: bulk.allowed.priority,
      later: true,
      label: BKS.priority,
      icon: Flag,
      testID: TestIds.bulk.priority,
      onPress: bulk.priority,
    },
    {
      key: 'tags',
      shown: bulk.allowed.tags,
      later: true,
      label: BKS.tags,
      icon: Tag,
      testID: TestIds.bulk.tags,
      onPress: bulk.tags,
    },
    {
      key: 'pin',
      shown: bulk.allowed.pin,
      later: true,
      label: BKS[bulk.pinKind],
      icon: bulk.pinKind === 'unpin' ? PinOff : Pin,
      testID: pin,
      onPress: bulk.pin,
    },
    {
      key: 'move',
      shown: bulk.allowed.move,
      later: true,
      label: BKS.move,
      icon: FolderInput,
      testID: TestIds.bulk.move,
      onPress: bulk.move,
    },
    {
      key: 'copy',
      shown: bulk.allowed.copy,
      later: true,
      label: LS.menu.copy,
      icon: Copy,
      testID: TestIds.bulk.copy,
      onPress: bulk.copy,
    },
    {
      key: 'link',
      shown: bulk.allowed.link,
      later: true,
      label: LS.menu.showIn,
      icon: Layers,
      testID: TestIds.bulk.showIn,
      onPress: bulk.link,
    },
    {
      key: 'export',
      shown: bulk.allowed.export,
      later: true,
      label: IES.p12.export,
      icon: FileUp,
      testID: TestIds.bulk.export,
      onPress: bulk.export,
    },
    ...(bulk.only
      ? [
          ...own('pin', pin),
          ...own('archive', archive),
          ...own('remove', remove),
          ...own('delete', remove),
        ]
      : [
          {
            key: 'archive',
            shown: none || bulk.allowed.archive,
            label: BKS[bulk.archiveKind],
            icon: bulk.archiveKind === 'unarchive' ? ArchiveRestore : Archive,
            testID: archive,
            onPress: bulk.archive,
          },
          {
            key: 'delete',
            shown: bulk.allowed.delete,
            label: BKS.delete,
            icon: Trash2,
            destructive: true,
            later: true,
            testID: remove,
            onPress: bulk.remove,
          },
        ]),
  ];

  return (
    // One view: each closed dialog is an empty view, and in a column with a gap each would add one.
    <View>
      <SelectionBar
        selection={selection}
        count={bulk.count}
        actions={actions.filter((a) => a.shown)}
        more={MORE_SECTIONS.map((keys) => ({
          actions: keys
            .map((key) => menu.find((a) => a.key === key))
            .filter((a): a is SheetAction => !!a),
        }))}
        moreTitle={bulk.only?.task.title}
        footnote={bulk.allowed.mixed ? BKS.oneProject : undefined}
        filter={filter}
        className={className}
      />
      <ActionSheet
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title={BKS.changeStatus}
        testID={TestIds.bulk.statusSheet}
        actions={bulk.statuses.map((c) => ({
          key: c.id,
          label: c.name,
          checked: c.id === bulk.current,
          testID: TestIds.taskMenu.status(c.id),
          // It may ask first: the question shows once this sheet is gone.
          onPress: () => runAfterSheetsClose(() => bulk.changeStatus(c.id)),
        }))}
      />
      {bulk.element}
    </View>
  );
}
