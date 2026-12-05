import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  CircleCheckBig,
  FolderX,
  ListOrdered,
  Tag,
  Trash2,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  LIMITS,
  validateProjectDescription,
  validateProjectKey,
  validateProjectName,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { ActionSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  archiveProject,
  millis,
  sanitiseKey,
  unarchiveProject,
  updateProject,
  useAllProjects,
  useMembers,
  useProject,
} from '@/data';
import { projectSubHref, PROJECTS_HREF } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import { membersHref } from '@/features/members';
import { MS } from '@/features/members/strings';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { keyErrorText } from './new-project-screen';
import { ProjectColorPicker } from '../components/project-color-picker';
import { ProjectIcon } from '../components/project-icon';
import { PS } from '../strings';

/**
 * J5 Project settings: details (icon and colour, name, key, description), Statuses, Tags,
 * Archived and Deleted tasks, Archive project. Only the owner edits; others see it read-only.
 * A key change asks first (old IDs stop working in search).
 */
export function ProjectSettingsScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const { data: project, loading } = useProject(projectId);
  const { data: all } = useAllProjects();

  const [name, setName] = React.useState<string | null>(null);
  const [key, setKey] = React.useState<string | null>(null);
  const [description, setDescription] = React.useState<string | null>(null);
  const [keyConfirm, setKeyConfirm] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [completionOpen, setCompletionOpen] = React.useState(false);
  const shared = !!project && !project.personal;
  const members = useMembers(shared ? projectId : null);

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
  const keysInUse = all.filter((p) => p.id !== project.id).map((p) => p.key);
  const nameValue = name ?? project.name;
  const keyValue = key ?? project.key;
  const descValue = description ?? project.description ?? '';
  const nameOk = validateProjectName(nameValue) === null;
  const keyCode = validateProjectKey(keyValue, keysInUse);
  const descOk = validateProjectDescription(descValue) === null;
  const changed =
    nameValue.trim() !== project.name ||
    keyValue !== project.key ||
    descValue.trim() !== (project.description ?? '');
  const canSave = editable && changed && nameOk && keyCode === null && descOk;

  const doSave = () => {
    updateProject(project.id, {
      ...(nameValue.trim() !== project.name ? { name: nameValue } : {}),
      ...(keyValue !== project.key ? { key: keyValue, keysInUse } : {}),
      ...(descValue.trim() !== (project.description ?? '') ? { description: descValue } : {}),
    });
    setName(null);
    setKey(null);
    setDescription(null);
  };
  const save = () => {
    if (!canSave) return;
    if (keyValue !== project.key) setKeyConfirm(true);
    else doSave();
  };

  const created = millis(project.createdAt);
  const tagCount = Object.keys(project.tags).length;

  return (
    <View testID={TestIds.projectSettings.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: PS.settings.title,
          headerRight: editable
            ? () => (
                <Pressable
                  testID={TestIds.projectSettings.save}
                  onPress={save}
                  disabled={!canSave}
                  role="button"
                  accessibilityLabel={PS.settings.save}
                  accessibilityState={{ disabled: !canSave }}
                  className={cn('min-h-12 justify-center px-2', !canSave && 'opacity-40')}
                >
                  <Text className="font-semibold text-primary">{PS.settings.save}</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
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
            {editable ? (
              <ProjectColorPicker
                value={project.color}
                onChange={(color) => updateProject(project.id, { color })}
              />
            ) : null}
          </View>
          <Labeled label={PS.settings.name}>
            <Input
              testID={TestIds.projectSettings.nameInput}
              value={nameValue}
              onChangeText={setName}
              editable={editable}
              maxLength={LIMITS.projectName}
              accessibilityLabel={PS.settings.name}
            />
          </Labeled>
          <Labeled label={PS.settings.key} help={PS.newProject.keyHelp}>
            <Input
              testID={TestIds.projectSettings.keyInput}
              value={keyValue}
              onChangeText={(t) => setKey(sanitiseKey(t))}
              editable={editable}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={LIMITS.projectKeyMax}
              accessibilityLabel={PS.settings.key}
            />
            {key !== null && keyCode ? (
              <Text
                testID={TestIds.projectSettings.keyError}
                variant="footnote"
                className="text-destructive"
              >
                {keyErrorText(keyCode, keyValue)}
              </Text>
            ) : null}
          </Labeled>
          <Labeled label={PS.settings.description}>
            <Input
              testID={TestIds.projectSettings.descriptionInput}
              value={descValue}
              onChangeText={setDescription}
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
          <Text variant="footnote" className="-mt-4 px-4 text-muted-foreground">
            {MS.settings.defaultFootnote}
          </Text>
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

        {isOwner ? (
          <ListSection header={PS.settings.danger}>
            {project.archived ? (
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
        open={keyConfirm}
        onClose={() => setKeyConfirm(false)}
        title={fmt(PS.settings.keyChangeTitle, { KEY: keyValue })}
        description={fmt(PS.settings.keyChangeBody, { KEY: keyValue })}
        confirmLabel={PS.settings.keyChangeConfirm}
        confirmTestID={TestIds.projectSettings.keyConfirm}
        onConfirm={doSave}
      />
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title={fmt(PS.settings.archiveTitle, { project: project.name })}
        description={PS.settings.archiveBody}
        confirmLabel={PS.settings.archiveConfirm}
        confirmTestID={TestIds.projectSettings.archiveConfirm}
        onConfirm={() => {
          archiveProject(project.id);
          router.dismissTo(PROJECTS_HREF);
        }}
      />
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
