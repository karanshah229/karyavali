import * as React from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Text } from '@/components/ui/text';

type ConfirmDialogProps = {
  open: boolean;
  onClose(): void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm(): void;
  confirmTestID?: string;
  cancelTestID?: string;
  /** testID of the dialog itself (M3 T18 / T19). */
  testID?: string;
  /** Portal host to render in (a dialog opened from inside a sheet: see Sheet `portalHost`). */
  portalHost?: string;
  /** Extra content between the description and the buttons (e.g. a target status picker). */
  children?: React.ReactNode;
};

/**
 * Alert for decisions with consequences (ux-spec §7, §14.5): delete, archive project, delete
 * status/tag, change key. Buttons say what happens; destructive in red.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  onConfirm,
  confirmTestID,
  cancelTestID,
  testID,
  portalHost,
  children,
}: ConfirmDialogProps) {
  // The action closes the dialog itself: skip the "closed" report that follows its press, so
  // onClose runs once and never after onConfirm (which may open the next dialog).
  const settled = React.useRef(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (settled.current) {
          settled.current = false;
          return;
        }
        onClose();
      }}
    >
      <AlertDialogContent testID={testID} portalHost={portalHost}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel testID={cancelTestID} onPress={onClose}>
            <Text>{cancelLabel}</Text>
          </AlertDialogCancel>
          <AlertDialogAction
            testID={confirmTestID}
            className={destructive ? 'bg-destructive' : undefined}
            onPress={() => {
              settled.current = true;
              onClose();
              onConfirm();
            }}
          >
            <Text className={destructive ? 'text-destructive-foreground' : undefined}>
              {confirmLabel}
            </Text>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
