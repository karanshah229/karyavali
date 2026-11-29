import * as React from 'react';

import { Fab } from '@/components/ui/fab';
import { TestIds } from '@/constants/test-ids';

import { openQuickAdd, type QuickAddContext } from '../store';
import { QS } from '../strings';

/** Floating "+" that opens quick add ("New task", ux-spec §9.8). Last child of the screen. */
export function QuickAddFab({
  context,
  testID = TestIds.quickAdd.fab,
}: {
  context?: QuickAddContext;
  testID?: string;
}) {
  return (
    <Fab accessibilityLabel={QS.newTask} testID={testID} onPress={() => openQuickAdd(context)} />
  );
}
