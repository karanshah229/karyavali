import { Stack, useRouter } from 'expo-router';
import { UserMinus, UserPlus, UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { GROUP_LIMITS } from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  deleteGroup,
  removePersonFromGroup,
  renameGroupDoc,
  useGroups,
  type GroupDoc,
} from '@/data/groups';
import {
  PeoplePicker,
  type PeoplePickerHandle,
  type PeoplePickerResult,
} from '@/features/members/components/people-picker';
import { resolvePeople } from '@/features/members/data/invites';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { useAutosaveText } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, S } from '@/i18n';

import { notAddedToast } from './groups-screen';
import { addPickedToGroup } from '../data/group-actions';
import { GS } from '../strings';

/**
 * P10 Group (ux-spec 12A.17): name (saves on blur), the people (long-press "Remove from group",
 * no alert), "Add" opens T10 in Group mode, and "Delete group" after an alert.
 */
export function GroupScreen({ groupId }: { groupId: string }) {
  const groups = useGroups();
  const group = groups.data.find((g) => g.id === groupId) ?? null;
  if (groups.loading)
    return (
      <View className="flex-1 gap-3 bg-background p-4">
        <Stack.Screen options={{ title: '' }} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-14 w-full" />
      </View>
    );
  if (!group)
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: '' }} />
        <EmptyState icon={UsersRound} title={GS.unavailable} body="" />
      </View>
    );
  return <GroupDetail group={group} />;
}

function GroupDetail({ group }: { group: GroupDoc }) {
  const router = useRouter();
  const { colors } = useColorScheme();
  const directory = usePersonDirectory(group.memberPersonIds);
  const picker = React.useRef<PeoplePickerHandle>(null);
  const menu = React.useRef<MenuHandle>(null);
  // D14: the name saves after a pause, on blur or when leaving; an emptied one goes back.
  const nameField = useAutosaveText({
    saved: group.name,
    save: (value) => renameGroupDoc(group.id, value),
  });
  const [menuPerson, setMenuPerson] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const { confirm, element: confirmElement } = useConfirm();
  // D15: removing someone from the group asks first.
  const askRemove = (personId: string) =>
    confirm({
      title: fmt(GS.removeTitle, { name: directory.get(personId).name }),
      description: GS.removeBody,
      confirmLabel: GS.remove,
      cancelLabel: GS.cancel,
      confirmTestID: TestIds.groups.memberRemoveConfirm,
      onConfirm: () => removePersonFromGroup(group, personId),
    });

  const addPeople = () =>
    picker.current?.present({
      mode: 'group',
      projectId: '',
      projectName: '',
      personal: true,
      isOwner: false,
      group: { id: group.id, memberPersonIds: group.memberPersonIds },
    });
  const onPicked = (result: PeoplePickerResult) => {
    if (result.mode !== 'group') return;
    addPickedToGroup(group, result.selected, resolvePeople, notAddedToast);
  };
  const people = [...group.memberPersonIds].sort((a, b) =>
    directory.get(a).name.localeCompare(directory.get(b).name),
  );

  return (
    <View testID={TestIds.groups.groupScreen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: group.name,
          headerRight: () => (
            <Button
              variant="ghost"
              size="icon"
              testID={TestIds.groups.addPeople}
              accessibilityLabel={GS.addLabel}
              onPress={addPeople}
            >
              <Icon as={UserPlus} size={22} className="text-primary" />
            </Button>
          ),
        }}
      />
      <ScrollView contentContainerClassName="gap-6 p-4" keyboardShouldPersistTaps="handled">
        <View className="gap-1">
          <Text variant="section" role="heading" className="px-4">
            {GS.name.toUpperCase()}
          </Text>
          <TextInput
            testID={TestIds.groups.nameInput}
            value={nameField.value}
            onChangeText={nameField.onChangeText}
            onBlur={nameField.onBlur}
            onSubmitEditing={nameField.flush}
            maxLength={GROUP_LIMITS.name}
            accessibilityLabel={GS.nameLabel}
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="done"
            className="min-h-12 rounded-xl bg-card px-4 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
          {nameField.reverted !== null ? (
            <Text
              testID={TestIds.groups.nameError}
              variant="footnote"
              className="px-4 text-destructive"
              role="alert"
            >
              {GS.nameRequired}
            </Text>
          ) : null}
        </View>

        <View className="gap-1">
          <Text variant="section" role="heading" className="px-4">
            {fmt(GS.peopleSection, { n: people.length }).toUpperCase()}
          </Text>
          {people.length === 0 ? (
            <View
              testID={TestIds.groups.emptyPeople}
              className="items-start gap-2 rounded-xl bg-card p-4"
            >
              <Text variant="muted">{GS.noOne}</Text>
              <Button variant="secondary" onPress={addPeople}>
                <Text>{GS.addPeople}</Text>
              </Button>
            </View>
          ) : (
            <View className="overflow-hidden rounded-xl bg-card">
              {people.map((id, i) => {
                const info = directory.get(id);
                return (
                  <Pressable
                    key={id}
                    testID={TestIds.groups.member(id)}
                    onLongPress={() => {
                      setMenuPerson(id);
                      menu.current?.present();
                    }}
                    className={
                      i < people.length - 1
                        ? 'min-h-14 flex-row items-center gap-3 border-b border-border px-4 py-2 active:bg-accent'
                        : 'min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent'
                    }
                    accessibilityLabel={[
                      info.name,
                      info.dormant ? S.common.notOnKaryavali.toLowerCase() : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    accessibilityActions={[{ name: 'remove', label: GS.removeFromGroup }]}
                    onAccessibilityAction={() => askRemove(id)}
                  >
                    <PersonAvatar name={info.name} uri={info.avatarUrl} dormant={info.dormant} />
                    <View className="flex-1 gap-0.5">
                      <Text>{info.name}</Text>
                      {info.dormant ? <Text variant="muted">{S.common.notOnKaryavali}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Text variant="footnote" className="px-4 pt-1.5 text-muted-foreground">
            {GS.footnote}
          </Text>
        </View>

        <Button
          variant="ghost"
          testID={TestIds.groups.delete}
          onPress={() => setConfirmDelete(true)}
        >
          <Text className="text-destructive">{GS.deleteGroup}</Text>
        </Button>
      </ScrollView>

      <OptionMenu
        ref={menu}
        title={menuPerson ? directory.get(menuPerson).name : GS.title}
        sections={[
          {
            options: [
              {
                key: 'remove',
                label: GS.removeFromGroup,
                icon: UserMinus,
                destructive: true,
                testID: menuPerson ? TestIds.groups.memberRemove(menuPerson) : undefined,
              },
            ],
          },
        ]}
        onSelect={() => menuPerson && askRemove(menuPerson)}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={fmt(GS.deleteTitle, { group: group.name })}
        description={GS.deleteBody}
        confirmLabel={GS.delete}
        cancelLabel={GS.cancel}
        destructive
        confirmTestID={TestIds.groups.groupDeleteConfirm}
        onConfirm={() => {
          deleteGroup(group.id);
          router.back();
        }}
      />
      <PeoplePicker ref={picker} onDone={onPicked} />
      {confirmElement}
    </View>
  );
}
