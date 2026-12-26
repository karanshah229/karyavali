import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ControlledSheet } from '@/components/ui/action-sheet';

import { ExportContent, type ExportTasks } from './export-content';
import { IES } from '../strings';

type Props = { open: boolean; onClose(): void } & (
  { projectId: string } | { selected: ExportTasks; onReady(): void }
);

/** P12 Export as a sheet: J5 "Export project" (project fixed), or the ticked tasks (KD-64). */
export function ExportSheet({ open, onClose, ...what }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <ControlledSheet open={open} onClose={onClose} accessibilityLabel={IES.p12.title}>
      {open ? (
        <View style={{ paddingBottom: insets.bottom }}>
          {'selected' in what ? (
            <ExportContent scope="tasks" {...what} onCancel={onClose} />
          ) : (
            <ExportContent scope="project" {...what} fixedProject onCancel={onClose} />
          )}
        </View>
      ) : null}
    </ControlledSheet>
  );
}
