import { Pencil, RefreshCw, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import type { SavedFilterScope } from '@karyavali/shared';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  createSavedFilter,
  deleteSavedFilter,
  renameSavedFilterDoc,
  updateSavedFilterDoc,
  type SavedFilterDoc,
} from '@/data/saved-filters';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { fmt } from '@/i18n';

import { nameError, type StoredQuery } from '../domain/saved-filter-query';
import { BS } from '../strings';

const S = BS.savedFilters;

type NameDialogProps = {
  open: boolean;
  title: string;
  initial: string;
  onCancel(): void;
  /** Returns an error line to show, or null when saved (the dialog then closes). */
  onSubmit(name: string): string | null;
};

/** "Save filter" / "Rename" text-input dialog (ux-spec 12.14). */
export function NameDialog({ open, title, initial, onCancel, onSubmit }: NameDialogProps) {
  const [name, setName] = React.useState(initial);
  const [error, setError] = React.useState<string | null>(null);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(initial);
      setError(null);
    }
  }
  const submit = () => {
    if (!name.trim()) return;
    setError(onSubmit(name));
  };
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <View testID={TestIds.savedFilters.dialog} className="gap-3">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
          </AlertDialogHeader>
          <Input
            testID={TestIds.savedFilters.nameInput}
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            placeholder={S.namePlaceholder}
            accessibilityLabel={S.namePlaceholder}
            autoFocus
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          {error ? (
            <Text
              testID={TestIds.savedFilters.error}
              variant="footnote"
              className="text-destructive"
              accessibilityRole="alert"
            >
              {error}
            </Text>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel testID={TestIds.savedFilters.dialogCancel} onPress={onCancel}>
              <Text>{S.cancel}</Text>
            </AlertDialogCancel>
            <Button
              testID={TestIds.savedFilters.dialogSave}
              disabled={!name.trim()}
              onPress={submit}
            >
              <Text>{S.save}</Text>
            </Button>
          </AlertDialogFooter>
        </View>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type ManagerArgs = {
  scope: SavedFilterScope;
  projectId: string | null;
  /** Every saved filter of mine (for unique names and the limit). */
  all: readonly SavedFilterDoc[];
  /** What is on screen now, as a stored query. */
  currentQuery: StoredQuery;
};

/**
 * Save, rename, update and delete for saved filters (J3 chips, J4 footer, My Tasks menu). Render
 * `element` once; call `openSave(defaultName)` or `openManage(filter)`.
 */
export function useSavedFilterManager({ scope, projectId, all, currentQuery }: ManagerArgs) {
  const menu = React.useRef<MenuHandle>(null);
  const [target, setTarget] = React.useState<SavedFilterDoc | null>(null);
  const [dialog, setDialog] = React.useState<
    { kind: 'save'; initial: string } | { kind: 'rename'; initial: string } | null
  >(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const submit = (name: string): string | null => {
    try {
      if (dialog?.kind === 'rename' && target) renameSavedFilterDoc(target, name, all);
      else createSavedFilter({ name, scope, projectId, query: currentQuery, existing: all });
      setDialog(null);
      return null;
    } catch (error) {
      return nameError(error, name);
    }
  };

  const element = (
    <>
      <OptionMenu
        ref={menu}
        title={target?.name ?? S.section}
        testID={TestIds.savedFilters.menu}
        sections={[
          {
            options: [
              { key: 'rename', label: S.rename, icon: Pencil, testID: TestIds.savedFilters.rename },
              {
                key: 'update',
                label: S.update,
                icon: RefreshCw,
                testID: TestIds.savedFilters.update,
              },
              {
                key: 'delete',
                label: S.delete,
                icon: Trash2,
                destructive: true,
                testID: TestIds.savedFilters.delete,
              },
            ],
          },
        ]}
        onSelect={(key) => {
          if (!target) return;
          if (key === 'rename') setDialog({ kind: 'rename', initial: target.name });
          else if (key === 'update') updateSavedFilterDoc(target, currentQuery);
          else if (key === 'delete') setConfirmDelete(true);
        }}
      />
      <NameDialog
        open={dialog !== null}
        title={dialog?.kind === 'rename' ? S.renameTitle : S.dialogTitle}
        initial={dialog?.initial ?? ''}
        onCancel={() => setDialog(null)}
        onSubmit={submit}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={fmt(S.deleteTitle, { name: target?.name ?? '' })}
        confirmLabel={S.delete}
        cancelLabel={S.cancel}
        destructive
        confirmTestID={TestIds.savedFilters.deleteConfirm}
        onConfirm={() => {
          if (target) deleteSavedFilter(target);
        }}
      />
    </>
  );

  return {
    element,
    openSave: (defaultName: string) => setDialog({ kind: 'save', initial: defaultName }),
    openManage: (filter: SavedFilterDoc) => {
      setTarget(filter);
      menu.current?.present();
    },
  };
}
