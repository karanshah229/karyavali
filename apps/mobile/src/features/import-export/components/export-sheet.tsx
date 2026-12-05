import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ControlledSheet } from '@/components/ui/action-sheet';

import { ExportContent } from './export-content';
import { IES } from '../strings';

/** P12 Export as a sheet from J5 "Export project…" (project fixed). */
export function ExportSheet({
  open,
  onClose,
  projectId,
}: {
  open: boolean;
  onClose(): void;
  projectId: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ControlledSheet open={open} onClose={onClose} accessibilityLabel={IES.p12.title}>
      {open ? (
        <View style={{ paddingBottom: insets.bottom }}>
          <ExportContent scope="project" projectId={projectId} fixedProject onCancel={onClose} />
        </View>
      ) : null}
    </ControlledSheet>
  );
}
