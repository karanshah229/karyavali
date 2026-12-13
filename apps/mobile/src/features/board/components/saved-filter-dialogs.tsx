import { Pencil, RefreshCw, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { savedFilterNameTaken, type SavedFilterScope } from '@karyavali/shared';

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
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { fmt } from '@/i18n';

import { nameError, type StoredQuery } from '../domain/saved-filter-query';
import { BS } from '../strings';

type NameDialogProps = {
  open: boolean;
  title: string;
  initial: string;
  onCancel(): void;
  /** Returns an error line to show, or null when saved (the dialog then closes). */
  onSubmit(name: string): string | null;
};

/** "Save filter" text-input dialog (ux-spec 12.14): creates a saved filter (one Save, D14). */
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
            placeholder={BS.savedFilters.namePlaceholder}
            accessibilityLabel={BS.savedFilters.namePlaceholder}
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
              <Text>{BS.savedFilters.cancel}</Text>
            </AlertDialogCancel>
            <Button
              testID={TestIds.savedFilters.dialogSave}
              disabled={!name.trim()}
              onPress={submit}
            >
              <Text>{BS.savedFilters.save}</Text>
            </Button>
          </AlertDialogFooter>
        </View>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * "Rename" of a saved filter (ux-spec 12.14). No Save (D14): the name saves after a pause, on Done
 * or when the dialog closes; a taken or empty name never saves.
 */
function RenameFilterDialog({
  target,
  all,
  onClose,
}: {
  target: SavedFilterDoc | null;
  all: readonly SavedFilterDoc[];
  onClose(): void;
}) {
  return (
    <AlertDialog open={target !== null} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent>
        {target ? (
          <RenameFilterForm key={target.id} target={target} all={all} onDone={onClose} />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RenameFilterForm({
  target,
  all,
  onDone,
}: {
  target: SavedFilterDoc;
  all: readonly SavedFilterDoc[];
  onDone(): void;
}) {
  const taken = (value: string) =>
    savedFilterNameTaken(all, target.scope, target.projectId, value, target.id);
  const name = useAutosaveText({
    saved: target.name,
    valid: (value) => !taken(value),
    save: (value) => renameSavedFilterDoc(target, value, all),
  });
  const error = taken(name.value)
    ? fmt(BS.savedFilters.duplicate, { name: name.value.replace(/\s+/g, ' ').trim() })
    : null;
  const done = () => {
    name.flush();
    onDone();
  };
  return (
    <View testID={TestIds.savedFilters.dialog} className="gap-3">
      <AlertDialogHeader>
        <AlertDialogTitle>{BS.savedFilters.renameTitle}</AlertDialogTitle>
      </AlertDialogHeader>
      <Input
        testID={TestIds.savedFilters.nameInput}
        value={name.value}
        onChangeText={name.onChangeText}
        onBlur={name.onBlur}
        placeholder={BS.savedFilters.namePlaceholder}
        accessibilityLabel={BS.savedFilters.namePlaceholder}
        autoFocus
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={done}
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
        <Button testID={TestIds.savedFilters.renameDone} onPress={done}>
          <Text>{BS.savedFilters.done}</Text>
        </Button>
      </AlertDialogFooter>
    </View>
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
  const [dialog, setDialog] = React.useState<{ kind: 'save'; initial: string } | null>(null);
  const [renaming, setRenaming] = React.useState<SavedFilterDoc | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const submit = (name: string): string | null => {
    try {
      createSavedFilter({ name, scope, projectId, query: currentQuery, existing: all });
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
        title={target?.name ?? BS.savedFilters.section}
        testID={TestIds.savedFilters.menu}
        sections={[
          {
            options: [
              {
                key: 'rename',
                label: BS.savedFilters.rename,
                icon: Pencil,
                testID: TestIds.savedFilters.rename,
              },
              {
                key: 'update',
                label: BS.savedFilters.update,
                icon: RefreshCw,
                testID: TestIds.savedFilters.update,
              },
              {
                key: 'delete',
                label: BS.savedFilters.delete,
                icon: Trash2,
                destructive: true,
                testID: TestIds.savedFilters.delete,
              },
            ],
          },
        ]}
        onSelect={(key) => {
          if (!target) return;
          if (key === 'rename') setRenaming(target);
          else if (key === 'update') updateSavedFilterDoc(target, currentQuery);
          else if (key === 'delete') setConfirmDelete(true);
        }}
      />
      <NameDialog
        open={dialog !== null}
        title={BS.savedFilters.dialogTitle}
        initial={dialog?.initial ?? ''}
        onCancel={() => setDialog(null)}
        onSubmit={submit}
      />
      <RenameFilterDialog target={renaming} all={all} onClose={() => setRenaming(null)} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={fmt(BS.savedFilters.deleteTitle, { name: target?.name ?? '' })}
        confirmLabel={BS.savedFilters.delete}
        cancelLabel={BS.savedFilters.cancel}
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
