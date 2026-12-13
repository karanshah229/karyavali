import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  CircleCheckBig,
  FileUp,
  FolderX,
  LayoutTemplate,
  ListOrdered,
  LogOut,
  Palette,
  SlidersHorizontal,
  Tag,
  Trash2,
  TriangleAlert,
  UsersRound,
  Zap,
} from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  isRuleActive,
  liveFieldDefs,
  LIMITS,
  validateProjectDescription,
  validateProjectName,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { ActionSheet, ControlledSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  leaveProject,
  millis,
  unarchiveProject,
  updateProject,
  useMembers,
  useProject,
  useProjectRole,
} from '@/data';
import { projectSubHref, PROJECTS_HREF } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import { FS } from '@/features/fields/strings';
import { ExportSheet } from '@/features/import-export/components/export-sheet';
import { leaveOutcome } from '@/features/members/domain/members';
import { membersAddHref, membersHref } from '@/features/members/navigation';
import { MS } from '@/features/members/strings';
import { useRules } from '@/features/rules/data/rules';
import { fieldsHref, rulesHref } from '@/features/rules/navigation';
import { ProjectShareTemplates } from '@/features/share-templates/components/project-share-templates';
import { SaveTemplateSheet } from '@/features/templates';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { ProjectColorPicker } from '../components/project-color-picker';
import {
  ProjectIcon,
  projectColorName,
  projectFill,
  type ProjectColor,
} from '../components/project-icon';
import { PS } from '../strings';

/** Typing pause after which a name or description saves (D14 autosave). */
export const AUTOSAVE_MS = 800;

/**
 * J5 Project settings: details (icon, colour, name, description), Statuses, Tags, Archived and
 * Deleted tasks, Danger (Leave project, Archive project). Only the owner edits; others see it
 * read-only. No Save (D14): the colour and default completion save on change, the name and
 * description after a typing pause or on leaving the field; an emptied name goes back to the
 * saved one. The key is internal (D9) and not shown.
 */
export function ProjectSettingsScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const { data: project, loading } = useProject(projectId);
  const { colorScheme } = useColorScheme();

  const [name, setName] = React.useState<string | null>(null);
  const [description, setDescription] = React.useState<string | null>(null);
  const [nameReverted, setNameReverted] = React.useState<string | null>(null);
  const [colorOpen, setColorOpen] = React.useState(false);
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  // Autosave: one pending write, run after a pause, on blur, or when the screen closes.
  const pending = React.useRef<(() => void) | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const save = pending.current;
    pending.current = null;
    save?.();
  }, []);
  React.useEffect(() => flush, [flush]);
  const [completionOpen, setCompletionOpen] = React.useState(false);
  const shared = !!project && !project.personal;
  const members = useMembers(shared ? projectId : null);
  // M4 (12B.18): Advanced (Fields, Rules) and Data (Export, Save as template).
  const { role } = useProjectRole(project);
  const readsRules = role === 'owner' || role === 'member';
  const rules = useRules(readsRules ? projectId : null).data;
  const [exportOpen, setExportOpen] = React.useState(false);
  const [templateOpen, setTemplateOpen] = React.useState(false);

  if (loading) return <View className="flex-1 bg-background" />;
  if (!project) {
    return (
      <View className="flex-1 bg-background">
        <EmptyState
          icon={FolderX}
          title={BS.unavailable.title}
          body={BS.unavailable.body}
          action={{ label: BS.unavailable.action, onPress: () => router.replace(PROJECTS_HREF) }}
        />
      </View>
    );
  }

  const isOwner = project.ownerId === pid;
  const editable = isOwner;
  const nameValue = name ?? project.name;
  const descValue = description ?? project.description ?? '';

  const schedule = (save: () => void) => {
    pending.current = save;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  };
  const saveName = (value: string) => {
    if (validateProjectName(value) !== null || value.trim() === project.name) return;
    updateProject(project.id, { name: value });
  };
  const saveDescription = (value: string) => {
    if (validateProjectDescription(value) !== null) return;
    if (value.trim() === (project.description ?? '')) return;
    updateProject(project.id, { description: value });
  };
  const changeName = (value: string) => {
    setName(value);
    setNameReverted(null);
    schedule(() => saveName(value));
  };
  const blurName = () => {
    if (name !== null && name.trim() === '') {
      // An empty name never saves: put the saved name back and say so (F-5q).
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
      setName(null);
      setNameReverted(project.name);
      return;
    }
    flush();
  };
  const changeDescription = (value: string) => {
    setDescription(value);
    schedule(() => saveDescription(value));
  };

  // Leave (F-5o, F-7b): shared projects only; which alert depends on role and who else is in it.
  const canLeave = shared && role !== null;
  const outcome = leaveOutcome(role, members.data, pid ?? '');
  const leaveDialog =
    outcome === 'confirm'
      ? {
          title: fmt(MS.leave.title, { project: project.name }),
          description: MS.leave.body,
          confirmLabel: MS.leave.confirm,
          destructive: true,
          onConfirm: () => {
            leaveProject(project.id);
            router.dismissTo(PROJECTS_HREF);
          },
        }
      : outcome === 'transfer-first'
        ? {
            title: MS.leave.ownerTitle,
            description: fmt(MS.leave.ownerBody, { project: project.name }),
            confirmLabel: MS.leave.ownerConfirm,
            destructive: false,
            onConfirm: () => router.push(membersHref(project.id, 'transfer')),
          }
        : {
            title: MS.leave.aloneTitle,
            description: fmt(MS.leave.aloneBody, { project: project.name }),
            confirmLabel: MS.leave.aloneConfirm,
            destructive: false,
            onConfirm: () => router.push(membersAddHref(project.id)),
          };
  const colorValue = (project.color ?? 'brand') as ProjectColor;

  const created = millis(project.createdAt);
  const fieldCount = liveFieldDefs(project.fieldDefs).length;
  const rulesOn = rules.filter((r) => isRuleActive(r)).length;
  const rulesPaused = rules.filter((r) => r.state === 'paused').length;
  const rulesValue =
    rules.length === 0 ? FS.settings.none : fmt(FS.settings.rulesOn, { n: rulesOn });
  const tagCount = Object.keys(project.tags).length;

  return (
    <View testID={TestIds.projectSettings.screen} className="flex-1 bg-background">
      <Stack.Screen options={{ title: PS.settings.title }} />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}
      >
        {!editable ? (
          <Text
            testID={TestIds.memberEntry.settingsOwnerOnly}
            variant="footnote"
            className="text-muted-foreground"
          >
            {PS.settings.ownerOnly}
          </Text>
        ) : null}

        <View className="gap-3">
          <Text variant="section" role="heading" className="px-4">
            {PS.settings.details}
          </Text>
          <View
            testID={TestIds.projectSettings.iconRow}
            className="items-center gap-2 rounded-xl bg-card p-4"
          >
            <ProjectIcon name={nameValue} color={project.color} avatar={project.avatar} size={56} />
          </View>
          {editable ? (
            // F-5l: one compact row; the colours open in a sheet.
            <View className="overflow-hidden rounded-xl">
              <ListRow
                testID={TestIds.projectSettings.colorRow}
                icon={Palette}
                title={PS.settings.colour}
                value={projectColorName(colorValue)}
                trailing={
                  <View
                    style={{ backgroundColor: projectFill(colorValue, colorScheme) }}
                    className="size-6 rounded-full"
                  />
                }
                onPress={() => setColorOpen(true)}
              />
            </View>
          ) : null}
          <Labeled label={PS.settings.name}>
            <Input
              testID={TestIds.projectSettings.nameInput}
              value={nameValue}
              onChangeText={changeName}
              onBlur={blurName}
              editable={editable}
              maxLength={LIMITS.projectName}
              accessibilityLabel={PS.settings.name}
            />
            {nameReverted !== null ? (
              <Text
                testID={TestIds.projectSettings.nameError}
                variant="footnote"
                className="px-1 text-destructive"
                accessibilityLiveRegion="polite"
              >
                {fmt(PS.settings.nameReverted, { name: nameReverted })}
              </Text>
            ) : null}
          </Labeled>
          <Labeled label={PS.settings.description}>
            <Input
              testID={TestIds.projectSettings.descriptionInput}
              value={descValue}
              onChangeText={changeDescription}
              onBlur={flush}
              editable={editable}
              multiline
              maxLength={LIMITS.projectDescription}
              accessibilityLabel={PS.settings.description}
              className="min-h-24 py-3"
              textAlignVertical="top"
            />
          </Labeled>
        </View>

        {shared ? (
          <ListSection header={MS.settings.people}>
            <ListRow
              testID={TestIds.memberEntry.settingsMembersRow}
              icon={UsersRound}
              title={fmt(MS.settings.members, {
                n: members.data.length || project.memberIds.length,
              })}
              navigates
              onPress={() => router.push(membersHref(project.id))}
              className={isOwner ? 'border-b border-border' : undefined}
            />
            {isOwner ? (
              <ListRow
                testID={TestIds.memberEntry.settingsDefaultCompletion}
                icon={CircleCheckBig}
                title={MS.settings.defaultCompletion}
                value={project.defaultCompletionMode === 'all' ? MS.settings.all : MS.settings.any}
                onPress={() => setCompletionOpen(true)}
              />
            ) : null}
          </ListSection>
        ) : null}
        {shared && isOwner ? (
          <View testID={TestIds.projectSettings.completionHelp} className="-mt-4 gap-1 px-4">
            <Text variant="footnote" className="text-muted-foreground">
              {MS.settings.anyHelp}
            </Text>
            <Text variant="footnote" className="text-muted-foreground">
              {MS.settings.allHelp}
            </Text>
            <Text variant="footnote" className="text-muted-foreground">
              {MS.settings.defaultFootnote}
            </Text>
          </View>
        ) : null}

        {editable ? (
          <ListSection header={PS.settings.board}>
            <ListRow
              testID={TestIds.projectSettings.statusesRow}
              icon={ListOrdered}
              title={PS.settings.statuses}
              value={String(project.columns.length)}
              navigates
              onPress={() => router.push(projectSubHref(project.id, 'statuses'))}
              className="border-b border-border"
            />
            <ListRow
              testID={TestIds.projectSettings.tagsRow}
              icon={Tag}
              title={PS.settings.tags}
              value={String(tagCount)}
              navigates
              onPress={() => router.push(projectSubHref(project.id, 'tags'))}
            />
          </ListSection>
        ) : null}

        {isOwner || readsRules ? (
          <ListSection header={FS.settings.advanced}>
            {isOwner ? (
              <ListRow
                testID={TestIds.m4Entry.fieldsRow}
                icon={SlidersHorizontal}
                title={FS.settings.fields}
                value={fieldCount ? String(fieldCount) : FS.settings.none}
                navigates
                onPress={() => router.push(fieldsHref(project.id))}
                className="border-b border-border"
              />
            ) : null}
            <ListRow
              testID={TestIds.m4Entry.rulesRow}
              icon={Zap}
              title={FS.settings.rules}
              value={rulesValue}
              accessibilityLabel={[
                FS.settings.rules,
                rulesValue,
                rulesPaused ? fmt(FS.settings.rulesPaused, { n: rulesPaused }) : null,
              ]
                .filter(Boolean)
                .join(', ')}
              trailing={
                rulesPaused ? (
                  <View className="flex-row items-center gap-1">
                    <Icon as={TriangleAlert} size={14} className="text-destructive" />
                    <Text variant="footnote" className="text-destructive">
                      {fmt(FS.settings.rulesPaused, { n: rulesPaused })}
                    </Text>
                  </View>
                ) : null
              }
              navigates
              onPress={() => router.push(rulesHref(project.id))}
            />
          </ListSection>
        ) : null}

        <ProjectShareTemplates projectId={project.id} statuses={project.columns} />

        <ListSection header={PS.settings.tasks}>
          <ListRow
            testID={TestIds.projectSettings.archivedTasksRow}
            icon={Archive}
            title={PS.settings.archivedTasks}
            navigates
            onPress={() => router.push(projectSubHref(project.id, 'archived'))}
            className="border-b border-border"
          />
          <ListRow
            testID={TestIds.projectSettings.deletedTasksRow}
            icon={Trash2}
            title={PS.settings.deletedTasks}
            navigates
            onPress={() => router.push(projectSubHref(project.id, 'deleted'))}
          />
        </ListSection>

        <ListSection header={FS.settings.data}>
          <ListRow
            testID={TestIds.m4Entry.exportRow}
            icon={FileUp}
            title={FS.settings.exportProject}
            onPress={() => setExportOpen(true)}
            className={isOwner ? 'border-b border-border' : undefined}
          />
          {isOwner ? (
            <ListRow
              testID={TestIds.m4Entry.saveTemplateRow}
              icon={LayoutTemplate}
              title={FS.settings.saveTemplate}
              onPress={() => setTemplateOpen(true)}
            />
          ) : null}
        </ListSection>

        {isOwner || canLeave ? (
          <ListSection header={PS.settings.danger}>
            {canLeave ? (
              <ListRow
                testID={TestIds.projectSettings.leave}
                icon={LogOut}
                title={MS.members.leave}
                destructive
                onPress={() => setLeaveOpen(true)}
                className={isOwner ? 'border-b border-border' : undefined}
              />
            ) : null}
            {!isOwner ? null : project.archived ? (
              <ListRow
                testID={TestIds.projectSettings.archive}
                icon={ArchiveRestore}
                title={PS.settings.unarchive}
                onPress={() => unarchiveProject(project.id)}
              />
            ) : (
              <ListRow
                testID={TestIds.projectSettings.archive}
                icon={Archive}
                title={PS.settings.archive}
                destructive
                onPress={() => setArchiveOpen(true)}
              />
            )}
          </ListSection>
        ) : null}

        {created ? (
          <Text
            testID={TestIds.projectSettings.created}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {fmt(PS.settings.created, {
              name: isOwner ? PS.settings.you : '—',
              date: new Date(created).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
            })}
          </Text>
        ) : null}
      </KeyboardAwareScrollView>

      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        {...leaveDialog}
        confirmTestID={TestIds.projectSettings.leaveConfirm}
        cancelTestID={TestIds.projectSettings.leaveCancel}
      />
      <ControlledSheet
        open={colorOpen}
        onClose={() => setColorOpen(false)}
        accessibilityLabel={PS.settings.colour}
        testID={TestIds.projectSettings.colorSheet}
      >
        <View className="gap-3 px-4 pb-6 pt-2">
          <Text variant="section" role="heading" className="text-center">
            {PS.settings.colour}
          </Text>
          <ProjectColorPicker
            value={colorValue}
            testID={TestIds.projectSettings.color}
            onChange={(color) => {
              if (color !== colorValue) updateProject(project.id, { color });
              setColorOpen(false);
            }}
          />
        </View>
      </ControlledSheet>
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title={fmt(PS.settings.archiveTitle, { project: project.name })}
        description={PS.settings.archiveBody}
        confirmLabel={PS.settings.archiveConfirm}
        destructive
        confirmTestID={TestIds.projectSettings.archiveConfirm}
        onConfirm={() => {
          archiveProject(project.id);
          router.dismissTo(PROJECTS_HREF);
        }}
      />
      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} projectId={project.id} />
      {isOwner ? (
        <SaveTemplateSheet
          open={templateOpen}
          onClose={() => setTemplateOpen(false)}
          projectId={project.id}
        />
      ) : null}
      <ActionSheet
        open={completionOpen}
        onClose={() => setCompletionOpen(false)}
        title={MS.settings.defaultCompletion}
        message={MS.settings.defaultFootnote}
        actions={(['any', 'all'] as const).map((mode) => ({
          key: mode,
          label: mode === 'all' ? MS.settings.all : MS.settings.any,
          detail: mode === 'all' ? MS.settings.allDetail : MS.settings.anyDetail,
          checked: project.defaultCompletionMode === mode,
          testID: TestIds.memberEntry.settingsCompletionOption(mode),
          onPress: () =>
            mode !== project.defaultCompletionMode &&
            updateProject(project.id, { defaultCompletionMode: mode }),
        }))}
      />
    </View>
  );
}

function Labeled({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-1.5">
      <Text variant="subhead" className="px-1 font-semibold">
        {label}
      </Text>
      {children}
      {help ? (
        <Text variant="footnote" className="px-1 text-muted-foreground">
          {help}
        </Text>
      ) : null}
    </View>
  );
}
