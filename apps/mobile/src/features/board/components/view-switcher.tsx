import * as Haptics from 'expo-haptics';
import {
  CalendarDays,
  Columns3,
  LayoutList,
  Rows3,
  Table2,
  type LucideIcon,
} from 'lucide-react-native';

import { type SheetActionSection } from '@/components/ui/action-sheet';
import { TestIds } from '@/constants/test-ids';

import { LS } from '../m3-strings';
import { PROJECT_VIEWS, type ProjectView } from '../stores/board-prefs';

export const VIEW_LABEL: Record<ProjectView, string> = {
  get board() {
    return LS.views.board;
  },
  get list() {
    return LS.views.list;
  },
  get table() {
    return LS.views.table;
  },
  get calendar() {
    return LS.views.calendar;
  },
  get swimlanes() {
    return LS.views.swimlanes;
  },
};

const VIEW_ICON: Record<ProjectView, LucideIcon> = {
  board: Columns3,
  list: LayoutList,
  table: Table2,
  calendar: CalendarDays,
  swimlanes: Rows3,
};

const VIEW_TEST_ID: Record<ProjectView, string> = {
  board: TestIds.project.viewBoard,
  list: TestIds.project.viewList,
  table: TestIds.views.table,
  calendar: TestIds.views.calendar,
  swimlanes: TestIds.views.swimlanes,
};

/**
 * J3 view choice (ux-spec 12A.9, F-5f): a "View" group at the top of the project ⋯ menu listing
 * all five views as radio rows, the current one checked. No row of its own on the screen. My Tasks
 * lists only the `views` it has (KD-68).
 */
export function viewMenuSection<V extends ProjectView = ProjectView>(
  value: V,
  onChange: (view: V) => void,
  views: readonly V[] = PROJECT_VIEWS as readonly V[],
): SheetActionSection {
  return {
    title: LS.views.label,
    actions: views.map((view) => ({
      key: `view-${view}`,
      label: VIEW_LABEL[view],
      icon: VIEW_ICON[view],
      checked: view === value,
      testID: VIEW_TEST_ID[view],
      onPress: () => {
        if (view === value) return;
        void Haptics.selectionAsync?.();
        onChange(view);
      },
    })),
  };
}
