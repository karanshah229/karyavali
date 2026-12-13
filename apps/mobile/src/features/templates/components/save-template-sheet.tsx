import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  liveFieldDefs,
  openTopLevelCount,
  TEMPLATE_LIMITS,
  templateWithName,
} from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useBoardTasks, useProject } from '@/data';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { saveProjectTemplate, useMyTemplates, useTemplateProjectRules } from '../data/templates';
import { includesLines, openTasksDetail } from '../domain/templates';
import { TS } from '../strings';

const HOST = 'save-template-sheet';

export type SaveTemplateSheetProps = { open: boolean; onClose(): void; projectId: string };

/**
 * J24 Save as template (12B.17, Owner): name (prefilled with the project name), what is
 * included, and "Open tasks as starter tasks". Saving is written on the phone (works offline);
 * the same name asks "Replace?"; 20 templates show the limit line.
 */
export function SaveTemplateSheet({ open, onClose, projectId }: SaveTemplateSheetProps) {
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={TS.j24.title}
      testID={TestIds.saveTemplate.sheet}
      portalHost={HOST}
    >
      {open ? <SaveTemplateBody projectId={projectId} onClose={onClose} /> : null}
    </ControlledSheet>
  );
}

function SaveTemplateBody({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const insets = useSafeAreaInsets();
  const { data: project } = useProject(projectId);
  const tasks = useBoardTasks(projectId);
  const rules = useTemplateProjectRules(projectId);
  const mine = useMyTemplates();
  const [name, setName] = React.useState<string | null>(null);
  const [includeTasks, setIncludeTasks] = React.useState(false);
  const [replaceOpen, setReplaceOpen] = React.useState(false);

  const nameValue = name ?? project?.name ?? '';
  const trimmed = nameValue.trim();
  const existing = mine.data.map((t) => ({ id: t.id, name: t.template.name }));
  const sameName = trimmed ? templateWithName(existing, trimmed) : null;
  const atLimit = !sameName && mine.data.length >= TEMPLATE_LIMITS.maxTemplates;
  const canSave = !!project && trimmed.length > 0 && !atLimit;
  const openCount = openTopLevelCount(tasks.data);

  const lines = project
    ? includesLines({
        statusNames: project.columns.map((c) => c.name),
        tags: Object.keys(project.tags).length,
        fields: liveFieldDefs(project.fieldDefs).length,
        rules: rules.data.length,
      })
    : [];

  const doSave = (replaceId: string | null) => {
    if (!project) return;
    saveProjectTemplate({
      name: trimmed,
      project,
      rules: rules.data,
      tasks: tasks.data,
      includeOpenTasks: includeTasks,
      replaceId,
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    AccessibilityInfo.announceForAccessibility(TS.j24.saved);
    onClose();
  };
  const save = () => {
    if (!canSave) return;
    if (sameName) setReplaceOpen(true);
    else doSave(null);
  };

  return (
    <View style={{ paddingBottom: insets.bottom + 12 }} className="gap-4 px-4 pt-1">
      <View className="flex-row items-center justify-between">
        <Pressable
          testID={TestIds.saveTemplate.cancel}
          onPress={onClose}
          role="button"
          accessibilityLabel={TS.j24.cancel}
          className="min-h-12 justify-center pr-2"
        >
          <Text className="text-primary">{TS.j24.cancel}</Text>
        </Pressable>
        <Text variant="headline" role="heading">
          {TS.j24.title}
        </Text>
        <Pressable
          testID={TestIds.saveTemplate.save}
          onPress={save}
          disabled={!canSave}
          role="button"
          accessibilityLabel={TS.j24.save}
          accessibilityState={{ disabled: !canSave }}
          className={cn('min-h-12 justify-center pl-2', !canSave && 'opacity-40')}
        >
          <Text className="font-semibold text-primary">{TS.j24.save}</Text>
        </Pressable>
      </View>

      <View className="gap-1.5">
        <Text variant="subhead" className="px-1 font-semibold">
          {TS.j24.name}
        </Text>
        <Input
          testID={TestIds.saveTemplate.nameInput}
          value={nameValue}
          onChangeText={setName}
          maxLength={TEMPLATE_LIMITS.name}
          accessibilityLabel={TS.j24.name}
          returnKeyType="done"
          onSubmitEditing={save}
        />
        {name !== null && !trimmed ? (
          <Text
            testID={TestIds.saveTemplate.nameError}
            variant="footnote"
            className="px-1 text-destructive"
            accessibilityLiveRegion="polite"
          >
            {TS.j24.nameRequired}
          </Text>
        ) : null}
        {atLimit ? (
          <Text
            testID={TestIds.saveTemplate.limit}
            variant="footnote"
            className="px-1 text-destructive"
            accessibilityLiveRegion="polite"
          >
            {TS.j24.limit}
          </Text>
        ) : null}
      </View>

      {lines.length ? (
        <View className="gap-2">
          <Text variant="section" role="heading" className="px-1">
            {TS.j24.includes}
          </Text>
          <View className="gap-1 rounded-xl bg-card px-4 py-3">
            {lines.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </View>
        </View>
      ) : null}

      <Pressable
        onPress={() => setIncludeTasks((v) => !v)}
        role="switch"
        accessibilityState={{ checked: includeTasks }}
        accessibilityLabel={`${fmt(TS.j24.openTasks, { n: openCount })}, ${openTasksDetail(openCount)}`}
        className="min-h-12 flex-row items-center gap-3 rounded-xl bg-card px-4 py-3"
      >
        <View className="flex-1 gap-0.5">
          <Text>{fmt(TS.j24.openTasks, { n: openCount })}</Text>
          <Text variant="muted">{openTasksDetail(openCount)}</Text>
        </View>
        <Switch
          testID={TestIds.saveTemplate.includeTasks}
          checked={includeTasks}
          onCheckedChange={setIncludeTasks}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Pressable>

      <Text variant="footnote" className="px-1 text-muted-foreground">
        {TS.j24.footnote}
      </Text>

      <ConfirmDialog
        open={replaceOpen}
        onClose={() => setReplaceOpen(false)}
        title={fmt(TS.j24.replaceTitle, { name: sameName?.name ?? trimmed })}
        description={TS.j24.replaceBody}
        confirmLabel={TS.j24.replace}
        destructive
        confirmTestID={TestIds.saveTemplate.replaceConfirm}
        portalHost={HOST}
        onConfirm={() => doSave(sameName?.id ?? null)}
      />
    </View>
  );
}
