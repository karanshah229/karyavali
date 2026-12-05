import { Check, ChevronRight, Pencil, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { validateTemplateName } from '@karyavali/shared';

import { ListSection } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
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
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { fmt } from '@/i18n';

import { deleteTemplate, renameTemplate, type SavedTemplate } from '../data/templates';
import { builtInEntries, type TemplateEntry } from '../domain/templates';
import { TS } from '../strings';

type Props = {
  /** Id of the chosen template, or null for "Blank project". */
  chosenId: string | null;
  saved: readonly SavedTemplate[];
  onBlank(): void;
  onOpen(entry: TemplateEntry): void;
};

/**
 * J22 Templates (12B.16), shown inside J2: "Blank project", the built-in STARTERS and YOUR
 * TEMPLATES (newest first). Rows open J23; mine also have Rename and Delete on long press.
 */
export function TemplatesPage({ chosenId, saved, onBlank, onOpen }: Props) {
  const [menuFor, setMenuFor] = React.useState<SavedTemplate | null>(null);
  const [renaming, setRenaming] = React.useState<SavedTemplate | null>(null);
  const [deleting, setDeleting] = React.useState<SavedTemplate | null>(null);
  const existing = saved.map((s) => ({ id: s.id, name: s.template.name }));

  return (
    <ScrollView
      testID={TestIds.templates.screen}
      contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}
    >
      <View className="overflow-hidden rounded-xl">
        <Pressable
          testID={TestIds.templates.blank}
          onPress={onBlank}
          role="radio"
          accessibilityState={{ checked: chosenId === null, selected: chosenId === null }}
          accessibilityLabel={`${TS.j22.blank}, ${TS.j22.blankSubtitle}`}
          className="min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent"
        >
          <View className="flex-1 gap-0.5">
            <Text>{TS.j22.blank}</Text>
            <Text variant="muted">{TS.j22.blankSubtitle}</Text>
          </View>
          {chosenId === null ? <Icon as={Check} size={20} className="text-primary" /> : null}
        </Pressable>
      </View>

      <ListSection header={TS.j22.starters}>
        {builtInEntries().map((entry, i, all) => (
          <TemplateRow
            key={entry.id}
            entry={entry}
            last={i === all.length - 1}
            onPress={() => onOpen(entry)}
          />
        ))}
      </ListSection>

      {saved.length ? (
        <ListSection header={TS.j22.yours}>
          {saved.map((entry, i) => (
            <TemplateRow
              key={entry.id}
              entry={entry}
              last={i === saved.length - 1}
              onPress={() => onOpen(entry)}
              onLongPress={() => setMenuFor(entry)}
              actions={[
                { name: 'rename', label: TS.j22.renameAction },
                { name: 'delete', label: TS.j22.delete },
              ]}
              onAction={(name) => (name === 'rename' ? setRenaming(entry) : setDeleting(entry))}
            />
          ))}
        </ListSection>
      ) : null}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor?.template.name}
        actions={
          menuFor
            ? [
                {
                  key: 'rename',
                  label: TS.j22.renameAction,
                  icon: Pencil,
                  testID: TestIds.templates.rename,
                  onPress: () => setRenaming(menuFor),
                },
                {
                  key: 'delete',
                  label: TS.j22.delete,
                  icon: Trash2,
                  destructive: true,
                  testID: TestIds.templates.rowDelete(menuFor.id),
                  onPress: () => setDeleting(menuFor),
                },
              ]
            : []
        }
      />
      <RenameDialog
        open={renaming !== null}
        initial={renaming?.template.name ?? ''}
        onCancel={() => setRenaming(null)}
        onSubmit={(name) => {
          if (!renaming) return null;
          const code = validateTemplateName(name, existing, renaming.id);
          if (code === 'taken') return fmt(TS.j22.nameTaken, { name: name.trim() });
          if (code) return null;
          renameTemplate(renaming.id, name);
          setRenaming(null);
          return null;
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={fmt(TS.j22.deleteTitle, { template: deleting?.template.name ?? '' })}
        description={TS.j22.deleteBody}
        confirmLabel={TS.j22.delete}
        destructive
        confirmTestID={TestIds.templates.deleteConfirm}
        onConfirm={() => deleting && deleteTemplate(deleting.id)}
      />
    </ScrollView>
  );
}

function TemplateRow({
  entry,
  last,
  onPress,
  onLongPress,
  actions,
  onAction,
}: {
  entry: TemplateEntry;
  last: boolean;
  onPress(): void;
  onLongPress?: () => void;
  actions?: { name: string; label: string }[];
  onAction?: (name: string) => void;
}) {
  return (
    <Pressable
      testID={TestIds.templates.row(entry.id)}
      onPress={onPress}
      onLongPress={onLongPress}
      role="button"
      accessibilityLabel={`${entry.template.name}, ${entry.subtitle}`}
      accessibilityActions={actions}
      onAccessibilityAction={(e) => onAction?.(e.nativeEvent.actionName)}
      className={`min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent ${
        last ? '' : 'border-b border-border'
      }`}
    >
      <ProjectIcon
        name={entry.template.name}
        color={entry.template.color}
        avatar={entry.template.icon}
      />
      <View className="flex-1 gap-0.5">
        <Text>{entry.template.name}</Text>
        <Text variant="muted">{entry.subtitle}</Text>
      </View>
      {Platform.OS === 'ios' ? (
        <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
      ) : null}
    </Pressable>
  );
}

/** "Rename template" text-input dialog (12.14 dialog pattern). */
function RenameDialog({
  open,
  initial,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  initial: string;
  onCancel(): void;
  onSubmit(name: string): string | null;
}) {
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
        <View className="gap-3">
          <AlertDialogHeader>
            <AlertDialogTitle>{TS.j22.rename}</AlertDialogTitle>
          </AlertDialogHeader>
          <Input
            testID={TestIds.templates.renameInput}
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            placeholder={TS.j22.namePlaceholder}
            accessibilityLabel={TS.j22.namePlaceholder}
            autoFocus
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          {error ? (
            <Text
              testID={TestIds.templates.renameError}
              variant="footnote"
              className="text-destructive"
              accessibilityRole="alert"
            >
              {error}
            </Text>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel onPress={onCancel}>
              <Text>{TS.j22.cancel}</Text>
            </AlertDialogCancel>
            <Button disabled={!name.trim()} onPress={submit}>
              <Text>{TS.j22.save}</Text>
            </Button>
          </AlertDialogFooter>
        </View>
      </AlertDialogContent>
    </AlertDialog>
  );
}
