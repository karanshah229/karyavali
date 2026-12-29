import { Stack, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  BadgeCheck,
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
  UserRoundCheck,
  UsersRound,
  Zap,
} from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  approverOf,
  canApproveIn,
  isRuleActive,
  liveDefaultAssignee,
  liveFieldDefs,
  LIMITS,
  validateProjectDescription,
  validateProjectName,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { FormField } from '@/components/form-field';
import { ListRow, ListSection } from '@/components/list-row';
import { ActionSheet, ControlledSheet, type SheetAction } from '@/components/ui/action-sheet';
import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { SheetHeader } from '@/components/ui/sheet-header';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  leaveProject,
  millis,
  unarchiveProject,
  updateProject,
  useBoardTasks,
  useMembers,
  useProject,
  useProjectRole,
} from '@/data';
import { projectSubHref, PROJECTS_HREF } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import { FS } from '@/features/fields/strings';
import { ExportSheet } from '@/features/import-export/components/export-sheet';
import { buildMemberRows, leaveOutcome } from '@/features/members/domain/members';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { membersAddHref, membersHref } from '@/features/members/navigation';
import { MS } from '@/features/members/strings';
import { useRules } from '@/features/rules/data/rules';
import { fieldsHref, rulesHref } from '@/features/rules/navigation';
import { ProjectShareTemplates } from '@/features/share-templates/components/project-share-templates';
import { APS } from '@/features/tasks/approval-strings';
import {
  approverPeople,
  finishedBy,
  projectApproverChoices,
  type ApproverChoice,
} from '@/features/tasks/domain/approver';
import { SaveTemplateSheet } from '@/features/templates';
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useRouter } from '@/hooks/use-router';
import { fmt, formatDayMonth, plural } from '@/i18n';
import { useSubmitKeys } from '@/lib/submit-keys';
import { useAuthStore } from '@/stores/auth';

import { ProjectColorPicker } from '../components/project-color-picker';
import {
  ProjectIcon,
  projectColorName,
  projectFill,
  type ProjectColor,
} from '../components/project-icon';
import {
  defaultAssigneeChoices,
  defaultAssigneeValue,
  type DefaultAssigneeChoice,
} from '../domain/default-assignee';
import { PS } from '../strings';

/** Typing pause after which a name or description saves (D14 autosave). */
export { AUTOSAVE_MS } from '@/hooks/use-autosave-text';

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
  const { data: project, loading, error: projectError } = useProject(projectId);
  const { colorScheme } = useColorScheme();

  const [colorOpen, setColorOpen] = React.useState(false);
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  // D14 autosave (shared hook): after a pause, on blur, or when the screen closes.
  const nameField = useAutosaveText({
    saved: project?.name ?? '',
    valid: (value) => validateProjectName(value) === null,
    save: (value) => project && updateProject(project.id, { name: value }),
  });
  const descField = useAutosaveText({
    saved: project?.description ?? '',
    required: false,
    valid: (value) => validateProjectDescription(value) === null,
    save: (value) => project && updateProject(project.id, { description: value }),
  });
  // Desktop web (KD-3): Enter (name) or Ctrl/Cmd+Enter ends editing, which saves.
  const nameKeys = useSubmitKeys();
  const descriptionKeys = useSubmitKeys({ enter: 'newline' });
  const [completionOpen, setCompletionOpen] = React.useState(false);
  const [assigneeOpen, setAssigneeOpen] = React.useState(false);
  // KD-94: the tasks that wait now are counted while the menu is open.
  const [approverOpen, setApproverOpen] = React.useState(false);
  const approverTasks = useBoardTasks(approverOpen ? projectId : null);
  const { confirm, element: confirmElement } = useConfirm();
  const shared = !!project && !project.personal;
  const members = useMembers(shared ? projectId : null);
  // KD-41: names for the Default assignee row and its menu. KD-94: the account's approver may be
  // someone who isn't in this project.
  const accountApprover = project?.ownerApprover;
  const directory = usePersonDirectory(
    shared ? [...(project?.memberIds ?? []), ...(accountApprover ? [accountApprover] : [])] : [],
  );
  // M4 (12B.18): Advanced (Fields, Rules) and Data (Export, Save as template).
  const { role } = useProjectRole(project);
  const readsRules = role === 'owner' || role === 'member';
  const rules = useRules(readsRules ? projectId : null).data;
  const [exportOpen, setExportOpen] = React.useState(false);
  const [templateOpen, setTemplateOpen] = React.useState(false);

  // No answer yet (offline, busy phone): keep waiting rather than call it unavailable.
  if (loading || (!project && projectError === 'timeout'))
    return <View className="flex-1 bg-background" />;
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
  const nameValue = nameField.value;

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
  // KD-41 Default assignee (Owner, shared projects).
  const assigneeLabels = {
    none: MS.settings.assigneeNone,
    creator: MS.settings.assigneeCreator,
    you: MS.picker.you,
    viewer: MS.picker.viewer,
    notOnApp: MS.picker.notOnApp,
  };
  const assigneeValue = defaultAssigneeValue(project, pid, directory.nameOf, assigneeLabels);
  const assigneeChoices = defaultAssigneeChoices(
    buildMemberRows(members.data, pid, directory.nameOf),
    assigneeLabels,
  );
  const currentAssignee = liveDefaultAssignee(project);
  const assigneeAction = (choice: DefaultAssigneeChoice): SheetAction => ({
    key: choice.key,
    label: choice.label,
    ...(choice.detail ? { detail: choice.detail } : {}),
    checked: choice.value === currentAssignee,
    testID: TestIds.memberEntry.settingsAssigneeOption(choice.key),
    onPress: () =>
      choice.value !== currentAssignee &&
      updateProject(project.id, { defaultAssignee: choice.value }),
  });
  // KD-94 Approver (Owner, shared projects): counts at once for all open tasks.
  const currentApprover = project.approver ?? null;
  const approver = approverOf(null, project);
  const approverName = (id: string) => (id === pid ? APS.you : directory.nameOf(id));
  const approverValue = approver ? approverName(approver.personId) : APS.none;
  const approverNote = [
    approver?.level === 'account' ? APS.fromAccount : null,
    approver && !canApproveIn(project, approver.personId)
      ? fmt(APS.cantYou, { name: approverValue })
      : null,
  ]
    .filter(Boolean)
    .join('\n');
  const chooseApprover = (value: string | null) => {
    const apply = () => updateProject(project.id, { approver: value });
    const n = finishedBy(approverTasks.data, project, (task) => ({
      task,
      project: { ...project, approver: value },
    }));
    if (n === 0) return apply();
    runAfterSheetsClose(() =>
      confirm({
        title: APS.remove.title,
        description: plural(n, { one: APS.remove.one, other: APS.remove.other }),
        confirmLabel: APS.remove.confirm,
        cancelLabel: APS.remove.cancel,
        destructive: false,
        confirmTestID: TestIds.approval.removeConfirm,
        cancelTestID: TestIds.approval.removeCancel,
        onConfirm: apply,
      }),
    );
  };
  const approverAction = (choice: ApproverChoice): SheetAction => ({
    key: choice.key,
    label: choice.label,
    ...(choice.detail ? { detail: choice.detail } : {}),
    checked: choice.value === currentApprover,
    testID: TestIds.memberEntry.settingsApproverOption(choice.key),
    onPress: () => choice.value !== currentApprover && chooseApprover(choice.value),
  });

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
            className="px-gutter text-muted-foreground"
          >
            {PS.settings.ownerOnly}
          </Text>
        ) : null}

        <ListSection header={PS.settings.details}>
          <View testID={TestIds.projectSettings.iconRow} className="items-center bg-card p-4">
            <ProjectIcon name={nameValue} color={project.color} avatar={project.avatar} size={56} />
          </View>
          {editable ? (
            // F-5l: one compact row; the colours open in a sheet.
            <ListRow
              testID={TestIds.projectSettings.colorRow}
              icon={Palette}
              title={PS.settings.colour}
              value={projectColorName(colorValue)}
              trailing={
                <View
                  style={{ backgroundColor: projectFill(colorValue, colorScheme) }}
                  className="size-6 rounded-pill"
                />
              }
              onPress={() => setColorOpen(true)}
            />
          ) : null}
        </ListSection>
        <FormField label={PS.settings.name}>
          <Input
            testID={TestIds.projectSettings.nameInput}
            value={nameValue}
            onChangeText={nameField.onChangeText}
            onBlur={nameField.onBlur}
            editable={editable}
            maxLength={LIMITS.projectName}
            accessibilityLabel={PS.settings.name}
            {...nameKeys}
          />
          {nameField.reverted !== null ? (
            <Text
              testID={TestIds.projectSettings.nameError}
              variant="footnote"
              className="px-gutter text-destructive"
              accessibilityLiveRegion="polite"
            >
              {fmt(PS.settings.nameReverted, { name: nameField.reverted })}
            </Text>
          ) : null}
        </FormField>
        <FormField label={PS.settings.description}>
          <Input
            testID={TestIds.projectSettings.descriptionInput}
            value={descField.value}
            onChangeText={descField.onChangeText}
            onBlur={descField.onBlur}
            editable={editable}
            multiline
            maxLength={LIMITS.projectDescription}
            accessibilityLabel={PS.settings.description}
            {...descriptionKeys}
            className="min-h-24 py-3"
            textAlignVertical="top"
          />
        </FormField>

        {shared ? (
          <ListSection
            header={MS.settings.people}
            // The three lines of help for Default completion (Owner only).
            footer={
              isOwner
                ? [MS.settings.anyHelp, MS.settings.allHelp, MS.settings.defaultFootnote].join('\n')
                : null
            }
            footerTestID={TestIds.projectSettings.completionHelp}
          >
            <ListRow
              testID={TestIds.memberEntry.settingsMembersRow}
              icon={UsersRound}
              title={fmt(MS.settings.members, {
                n: members.data.length || project.memberIds.length,
              })}
              navigates
              onPress={() => router.push(membersHref(project.id))}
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
            {isOwner ? (
              <ListRow
                testID={TestIds.memberEntry.settingsDefaultAssignee}
                icon={UserRoundCheck}
                title={MS.settings.defaultAssignee}
                value={assigneeValue}
                onPress={() => setAssigneeOpen(true)}
              />
            ) : null}
            {isOwner ? (
              <ListRow
                testID={TestIds.memberEntry.settingsApprover}
                icon={BadgeCheck}
                title={APS.row}
                subtitle={approverNote || undefined}
                value={approverValue}
                onPress={() => setApproverOpen(true)}
              />
            ) : null}
          </ListSection>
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
                    <Icon as={TriangleAlert} size="sm" className="text-destructive" />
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
            className="px-gutter text-muted-foreground"
          >
            {fmt(PS.settings.created, {
              name: isOwner ? PS.settings.you : '—',
              date: formatDayMonth(created, created, { weekday: false, year: true }),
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
        <SheetHeader title={PS.settings.colour} />
        <View className="gap-3 px-4 pb-6">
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
      <ActionSheet
        open={assigneeOpen}
        onClose={() => setAssigneeOpen(false)}
        title={MS.settings.defaultAssignee}
        message={MS.settings.assigneeHelp}
        testID={TestIds.memberEntry.settingsAssigneeSheet}
        sections={[
          { actions: assigneeChoices.general.map(assigneeAction) },
          { title: MS.settings.people, actions: assigneeChoices.people.map(assigneeAction) },
        ]}
      />
      <ActionSheet
        open={approverOpen}
        onClose={() => setApproverOpen(false)}
        title={APS.row}
        message={APS.projectHelp}
        testID={TestIds.memberEntry.settingsApproverSheet}
        sections={[
          {
            actions: projectApproverChoices(project, approverName).map(approverAction),
          },
          {
            title: APS.people,
            actions: approverPeople(buildMemberRows(members.data, pid, directory.nameOf)).map(
              approverAction,
            ),
          },
        ]}
      />
      {confirmElement}
    </View>
  );
}
