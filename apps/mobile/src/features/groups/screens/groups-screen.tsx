import { Stack, useRouter } from 'expo-router';
import { ChevronRight, Pencil, Plus, Trash2, UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GROUP_LIMITS } from '@karyavali/shared';

import { EmptyState, hiddenWhileEmpty } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { deleteGroup, renameGroupDoc, useGroups, type GroupDoc } from '@/data/groups';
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
import { fmt, plural } from '@/i18n';

import { GroupFaces } from '../components/group-faces';
import { createGroupFromPicked } from '../data/group-actions';
import { GS, peopleCount } from '../strings';

/** Route of P10 for a group. */
export const groupHref = (groupId: string) =>
  ({ pathname: '/profile/groups/[groupId]', params: { groupId } }) as const;

/** Opens T10 in Group mode to make a new group (P9 "New", empty state). */
export const NEW_GROUP_OPTIONS = {
  mode: 'group',
  projectId: '',
  projectName: '',
  personal: true,
  isOwner: false,
} as const;

/** Shown when a dormant number could not be added (offline): it can be added again later. */
export const notAddedToast = (n: number) =>
  toast(plural(n, { one: GS.notAddedOne, other: GS.notAdded }));

/**
 * P9 Groups (ux-spec 12A.17): my private groups. "New" opens T10 in Group mode; a row opens P10;
 * long-press offers "Rename" and "Delete" (also screen-reader actions).
 */
export function GroupsScreen() {
  const router = useRouter();
  const groups = useGroups();
  const picker = React.useRef<PeoplePickerHandle>(null);
  const menu = React.useRef<MenuHandle>(null);
  const [menuGroup, setMenuGroup] = React.useState<GroupDoc | null>(null);
  const [renaming, setRenaming] = React.useState<GroupDoc | null>(null);
  const [deleting, setDeleting] = React.useState<GroupDoc | null>(null);
  const directory = usePersonDirectory(
    React.useMemo(() => groups.data.flatMap((g) => g.memberPersonIds.slice(0, 2)), [groups.data]),
  );

  const newGroup = () => picker.current?.present(NEW_GROUP_OPTIONS);
  const onPicked = (result: PeoplePickerResult) => {
    if (result.mode !== 'group' || !result.name) return;
    createGroupFromPicked(result.name, result.selected, resolvePeople, notAddedToast);
  };

  return (
    <View testID={TestIds.groups.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: GS.title,
          headerRight: () => (
            <Button
              variant="ghost"
              size="icon"
              testID={TestIds.groups.new}
              accessibilityLabel={GS.newLabel}
              {...hiddenWhileEmpty(!groups.loading && groups.data.length === 0)}
              onPress={newGroup}
            >
              <Icon as={Plus} size={22} className="text-primary" />
            </Button>
          ),
        }}
      />
      {groups.loading ? (
        <View className="gap-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </View>
      ) : groups.data.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={GS.emptyTitle}
          body={GS.emptyBody}
          titleTestID={TestIds.groups.emptyTitle}
          action={{ label: GS.emptyAction, onPress: newGroup, testID: TestIds.groups.emptyNew }}
        />
      ) : (
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={groups.data}
          keyExtractor={(g) => g.id}
          contentContainerClassName="py-2"
          renderItem={({ item }) => {
            const people = peopleCount(item.memberPersonIds.length);
            return (
              <Pressable
                testID={TestIds.groups.row(item.id)}
                onPress={() => router.push(groupHref(item.id) as never)}
                onLongPress={() => {
                  setMenuGroup(item);
                  menu.current?.present();
                }}
                className="min-h-14 flex-row items-center gap-3 bg-background px-4 py-2 active:bg-accent"
                android_ripple={{ borderless: false }}
                accessibilityRole="button"
                accessibilityLabel={fmt(GS.rowLabel, { name: item.name, people })}
                accessibilityActions={[
                  { name: 'rename', label: GS.rename },
                  { name: 'delete', label: GS.delete },
                ]}
                onAccessibilityAction={(e) => {
                  if (e.nativeEvent.actionName === 'rename') setRenaming(item);
                  else if (e.nativeEvent.actionName === 'delete') setDeleting(item);
                }}
              >
                <GroupFaces personIds={item.memberPersonIds} person={(id) => directory.get(id)} />
                <View className="flex-1 gap-0.5">
                  <Text>{item.name}</Text>
                  <Text variant="muted">{people}</Text>
                </View>
                {Platform.OS === 'ios' ? (
                  <Icon as={ChevronRight} size={16} className="text-muted-foreground" />
                ) : null}
              </Pressable>
            );
          }}
        />
      )}

      <OptionMenu
        ref={menu}
        title={menuGroup?.name ?? GS.title}
        sections={[
          {
            options: [
              { key: 'rename', label: GS.rename, icon: Pencil, testID: TestIds.groups.rename },
              {
                key: 'delete',
                label: GS.delete,
                icon: Trash2,
                destructive: true,
                testID: menuGroup ? TestIds.groups.rowDelete(menuGroup.id) : undefined,
              },
            ],
          },
        ]}
        onSelect={(key) => {
          if (key === 'rename') setRenaming(menuGroup);
          else if (key === 'delete') setDeleting(menuGroup);
        }}
      />
      <RenameSheet group={renaming} onClose={() => setRenaming(null)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={fmt(GS.deleteTitle, { group: deleting?.name ?? '' })}
        description={GS.deleteBody}
        confirmLabel={GS.delete}
        cancelLabel={GS.cancel}
        destructive
        confirmTestID={TestIds.groups.deleteConfirm}
        onConfirm={() => deleting && deleteGroup(deleting.id)}
      />
      <PeoplePicker ref={picker} onDone={onPicked} />
    </View>
  );
}

/**
 * "Rename" from P9: a small sheet with the name field. No Save (D14): the name saves after a pause,
 * on Done or when the sheet closes; an emptied name goes back to the saved one.
 */
function RenameSheet({ group, onClose }: { group: GroupDoc | null; onClose(): void }) {
  const sheet = React.useRef<SheetRef>(null);
  React.useEffect(() => {
    if (group) sheet.current?.present();
  }, [group]);
  return (
    <Sheet ref={sheet} onDismiss={onClose} accessibilityLabel={GS.renameTitle}>
      <SheetView>
        {group ? (
          <RenameForm key={group.id} group={group} onDone={() => sheet.current?.dismiss()} />
        ) : null}
      </SheetView>
    </Sheet>
  );
}

function RenameForm({ group, onDone }: { group: GroupDoc; onDone(): void }) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const name = useAutosaveText({
    saved: group.name,
    save: (value) => renameGroupDoc(group.id, value),
  });
  const done = () => {
    name.flush();
    onDone();
  };
  return (
    <View className="gap-3 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
      <View className="min-h-12 flex-row items-center justify-between">
        <Text variant="title3" role="heading">
          {GS.renameTitle}
        </Text>
        <Button variant="ghost" testID={TestIds.groups.renameSave} onPress={done}>
          <Text className="font-semibold text-primary">{GS.done}</Text>
        </Button>
      </View>
      <TextInput
        testID={TestIds.groups.renameInput}
        value={name.value}
        onChangeText={name.onChangeText}
        onBlur={name.onBlur}
        onSubmitEditing={done}
        autoFocus
        maxLength={GROUP_LIMITS.name}
        accessibilityLabel={GS.nameLabel}
        placeholderTextColor={colors.mutedForeground}
        className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
      />
      {name.reverted !== null ? (
        <Text variant="footnote" className="text-destructive" accessibilityLiveRegion="polite">
          {fmt(GS.nameReverted, { name: name.reverted })}
        </Text>
      ) : null}
    </View>
  );
}
