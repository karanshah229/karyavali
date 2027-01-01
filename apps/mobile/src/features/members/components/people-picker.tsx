import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { Check, Minus, Phone, UserPlus, UsersRound, X } from 'lucide-react-native';
import * as React from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';

import { Callout } from '@/components/callout';
import { EmptyRow } from '@/components/empty-state';
import { ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { useSheetKeyboardOpen } from '@/components/ui/sheet-keyboard';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useGroups } from '@/data/groups';
import { useMembers, useProjectCard } from '@/data/members';
import { usePublicPeople } from '@/data/people';
import { PhoneField } from '@/features/auth/components/phone-field';
import {
  addFromContactPicker,
  addManualContact,
  matchAll,
  refreshContacts,
  requestPermission,
} from '@/features/contacts/data/contacts-service';
import { usePeopleRows } from '@/features/contacts/hooks/use-people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { GS, peopleCount } from '@/features/groups/strings';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, S } from '@/i18n';
import { section } from '@/i18n/section';
import { systemAlert } from '@/lib/alert';
import { canPickContacts } from '@/lib/contact-picker';
import {
  defaultCountry,
  detectInternational,
  evaluatePhone,
  formatInternational,
  INDIA,
  type Country,
} from '@/lib/phone';
import { useSubmitKeys } from '@/lib/submit-keys';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import {
  addNumberCandidate,
  buildPickerSections,
  nonMembers,
  selectionChanged,
  showAlsoAdd,
  toggleSelection,
  MAX_ASSIGNEES,
  peopleFromCard,
  withNames,
  type PickedPerson,
  type PickerMode,
  type PickerRow,
  type PickerSectionKey,
  type ProjectPerson,
} from '../domain/picker';
import {
  groupCheck,
  pickableIds,
  tapGroup,
  visibleGroups,
  type PickerGroup,
} from '../domain/picker-groups';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

const P = section(() => MS.picker);

export type PeoplePickerOptions = {
  mode: PickerMode;
  projectId: string;
  projectName: string;
  personal: boolean;
  /** Owner: "Add as a Member" (Assign) is offered. */
  isOwner: boolean;
  /**
   * KD-77, Assign mode, set when the viewer is not in the project: they can't read its member list,
   * so its people are the ids on the project card, by name only (no role, no number).
   */
  cardMemberIds?: readonly string[];
  /** Assign mode: the task's current assignees (personIds). */
  initialIds?: readonly string[];
  /**
   * Assign mode for several tasks (KD-59): people are only added, so nobody is ticked to start with
   * and the button is "Add". The line says what happens to the people already there.
   */
  addingNote?: string;
  /**
   * M3 Group mode (12A.17): the group people are added to (P10 "Add"); absent = "New group" with a
   * name field. Pass `personal: true` and empty project fields in this mode.
   */
  group?: { id: string; memberPersonIds: readonly string[] } | null;
};

export type PeoplePickerResult =
  | {
      mode: 'assign';
      selected: PickedPerson[];
      added: PickedPerson[];
      removed: PickedPerson[];
      /** Owner switched "Add as a Member" on: add `added` non-members as Members. */
      alsoAddToProject: boolean;
    }
  | { mode: 'add'; selected: PickedPerson[]; role: 'member' | 'viewer' }
  /** M3 Group mode: `name` when creating, `groupId` when adding to a group. */
  | { mode: 'group'; name: string | null; groupId: string | null; selected: PickedPerson[] };

export type PeoplePickerHandle = { present(options: PeoplePickerOptions): void };

type Props = {
  ref?: React.Ref<PeoplePickerHandle>;
  onDone(result: PeoplePickerResult, options: PeoplePickerOptions): void;
};

type Item =
  | { type: 'section'; key: string; section: PickerSectionKey; title: string }
  | { type: 'row'; key: string; row: PickerRow }
  | { type: 'skeleton'; key: string }
  | { type: 'add-number'; key: string; e164: string }
  | { type: 'add-by-number'; key: string }
  | { type: 'pick-contacts'; key: string }
  | { type: 'groups-section'; key: string }
  | { type: 'group'; key: string; group: PickerGroup }
  | { type: 'groups-more'; key: string; n: number };

const SECTION_TITLE: Record<PickerSectionKey, string> = section(() => ({
  you: P.you,
  project: P.inProject,
  'on-app': P.onApp,
  'not-on-app': P.notOnApp,
}));

/**
 * T10 People picker (ux-spec 12.5): one sheet, two modes. Assign returns the new assignee list
 * (the caller writes it, resolving numbers with `resolvePeople`); Add to project returns the
 * people and the role. Mount once per screen and call `ref.present(options)`.
 */
export function PeoplePicker({ ref, onDone }: Props) {
  const sheet = React.useRef<SheetRef>(null);
  const [options, setOptions] = React.useState<PeoplePickerOptions | null>(null);
  const [session, setSession] = React.useState(0);

  React.useImperativeHandle(ref, () => ({
    present: (next) => {
      setOptions(next);
      setSession((s) => s + 1);
      sheet.current?.present();
      void refreshContacts();
    },
  }));

  return (
    // The list has no height of its own, so the sheet takes the whole height and the list gets what
    // the rest leaves over (KD-102: with the keyboard up only one person was visible).
    <Sheet ref={sheet} accessibilityLabel={P.title} maxHeight={0.95} fill>
      {options ? (
        <PickerBody
          key={session}
          options={options}
          onClose={() => sheet.current?.dismiss()}
          onDone={(result) => {
            onDone(result, options);
            sheet.current?.dismiss();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function PickerBody({
  options,
  onClose,
  onDone,
}: {
  options: PeoplePickerOptions;
  onClose(): void;
  onDone(result: PeoplePickerResult): void;
}) {
  const { mode, projectId, projectName, isOwner, cardMemberIds } = options;
  // Someone from outside may hand the task back to the owner of a personal project.
  const personal = options.personal && !cardMemberIds;
  const keyboardOpen = useSheetKeyboardOpen();
  const { colors } = useColorScheme();
  const online = useIsOnline();
  const pid = useAuthStore((s) => s.pid);
  const contacts = usePeopleRows();
  const permission = useContactsStore((s) => s.permission);
  const matchStatus = useContactsStore((s) => s.matchStatus);
  const members = useMembers(personal || cardMemberIds ? null : projectId);
  // KD-103: who is in the project with own tasks only. Shown to its members, in Assign mode.
  const card = useProjectCard(
    personal || cardMemberIds || mode !== 'assign' ? null : projectId || null,
  ).data;
  const groupMode = mode === 'group';
  // M3: "Groups" section in Assign and Add to project modes (hidden in Group mode).
  const groups = useGroups(!groupMode).data;

  const memberIds = React.useMemo(
    () =>
      new Set(
        (cardMemberIds ?? members.data.map((m) => m.personId)).concat(
          !cardMemberIds && pid ? pid : [],
        ),
      ),
    [members.data, cardMemberIds, pid],
  );
  const ownTaskIds = React.useMemo(
    () => (card?.taskPeopleIds ?? []).filter((id) => id !== pid && !memberIds.has(id)),
    [card?.taskPeopleIds, memberIds, pid],
  );
  const lookupIds = React.useMemo(
    () => [
      ...memberIds,
      ...ownTaskIds,
      ...(options.initialIds ?? []),
      ...groups.flatMap((g) => g.memberPersonIds),
    ],
    [memberIds, ownTaskIds, options.initialIds, groups],
  );
  const directory = usePersonDirectory(lookupIds);

  const profiles = usePublicPeople(cardMemberIds ?? NO_CARD);
  const projectPeople: ProjectPerson[] = React.useMemo(() => {
    if (cardMemberIds)
      return peopleFromCard(cardMemberIds, pid, directory, (id) => profiles[id]?.displayName);
    return members.data
      .filter((m) => m.personId !== pid)
      .map<ProjectPerson>((m) => {
        const info = directory.get(m.personId);
        return {
          personId: m.personId,
          name: info.name,
          avatarUrl: info.avatarUrl,
          role: m.role,
          pending: m.state === 'pending',
        };
      })
      .concat(
        ownTaskIds.map((personId) => {
          const { name, avatarUrl, dormant } = directory.get(personId);
          return { personId, name, avatarUrl, role: 'own', pending: dormant };
        }),
      );
  }, [members.data, ownTaskIds, cardMemberIds, profiles, pid, directory]);

  const initial = React.useMemo<PickedPerson[]>(
    () =>
      (options.initialIds ?? []).map((id) => {
        const info = directory.get(id);
        return {
          key: id,
          personId: id,
          phoneE164: info.phoneE164,
          name: id === pid ? P.you : info.name,
          avatarName: info.name,
          avatarUrl: info.avatarUrl,
          dormant: info.dormant,
          state: info.dormant ? 'dormant' : 'active',
        };
      }),
    // Only the ids decide the starting selection; `selected` refreshes the names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options.initialIds, pid],
  );

  const [picked, setSelected] = React.useState<PickedPerson[]>(initial);
  /** With the names of now: someone may be ticked before their name is here. */
  const selected = React.useMemo(
    () => withNames(picked, new Set(lookupIds), directory, pid),
    [picked, lookupIds, directory, pid],
  );
  const [query, setQueryText] = React.useState('');
  const listRef = React.useRef<FlashListRef<Item>>(null);
  /** Another search starts at the top, where the best match is. */
  const setQuery = (text: string) => {
    setQueryText(text);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };
  const [limitHit, setLimitHit] = React.useState(false);
  const [alsoAdd, setAlsoAdd] = React.useState(false);
  const [role, setRole] = React.useState<'member' | 'viewer'>('member');
  const [numberPage, setNumberPage] = React.useState<string | null>(null);
  const [groupName, setGroupName] = React.useState('');
  const [groupLimit, setGroupLimit] = React.useState<string | null>(null);
  const [groupsExpanded, setGroupsExpanded] = React.useState(false);

  // Kept while people are ticked: with a large address book these are thousands of rows (KD-97).
  const excludeIds = options.group?.memberPersonIds;
  const sections = React.useMemo(() => {
    const me = pid ? directory.get(pid) : null;
    return buildPickerSections({
      mode,
      personal,
      you: me && { personId: me.personId, name: me.name, avatarUrl: me.avatarUrl },
      projectPeople,
      contacts,
      query,
      labels: {
        you: P.you,
        viewer: MS.members.viewer,
        ownTasksOnly: MS.members.ownTasksOnly,
        notOnApp: P.notOnApp,
      },
      excludeIds,
    });
  }, [mode, personal, pid, directory, projectPeople, contacts, query, excludeIds]);
  const addNumber = addNumberCandidate(query, defaultCountry().callingCode, sections, contacts);
  const checking = matchStatus === 'checking' && online;
  const selectedKeys = new Set(selected.map((p) => p.key));
  const changed = selectionChanged(initial, selected);
  // Only who is added now: "Add as a Member" does nothing for people on the task already.
  const outsiders = nonMembers(
    selected.filter((p) => !initial.some((i) => i.key === p.key)),
    memberIds,
  );
  const alsoAddVisible = showAlsoAdd({
    mode,
    isOwner,
    personal,
    nonMemberCount: outsiders.length,
  });

  /** What the people chosen from outside will see: every task as a Member, else only their own. */
  const sees = (asMember: boolean) =>
    outsiders.length === 1
      ? fmt(asMember ? P.alsoAddOne : P.ownOnlyOne, {
          name: outsiders[0]?.name ?? '',
          project: projectName,
        })
      : fmt(asMember ? P.alsoAddMany : P.ownOnlyMany, {
          n: outsiders.length,
          project: projectName,
        });

  // Add to project leaves out people who are already members; Assign can pick anyone.
  const groupExclude = mode === 'add' ? memberIds : NO_IDS;
  const items = React.useMemo<Item[]>(() => {
    const shownGroups = groupMode
      ? { rows: [], more: 0 }
      : visibleGroups(groups, query, groupsExpanded);
    const groupItems: Item[] =
      shownGroups.rows.length > 0
        ? [
            { type: 'groups-section', key: 's-groups' },
            ...shownGroups.rows.map<Item>((g) => ({ type: 'group', key: `g-${g.id}`, group: g })),
            ...(shownGroups.more > 0
              ? [{ type: 'groups-more' as const, key: 'groups-more', n: shownGroups.more }]
              : []),
          ]
        : [];
    // First in Add to project mode and in search results; after "In this project" in Assign mode.
    const groupsFirst = mode === 'add' || query.trim().length > 0;
    const groupsAfter: PickerSectionKey | null = groupsFirst
      ? null
      : sections.some((sec) => sec.key === 'project')
        ? 'project'
        : sections.some((sec) => sec.key === 'you')
          ? 'you'
          : null;

    const list: Item[] = groupsFirst || !groupsAfter ? [...groupItems] : [];
    for (const section of sections) {
      list.push({
        type: 'section',
        key: `s-${section.key}`,
        section: section.key,
        title: SECTION_TITLE[section.key],
      });
      for (const row of section.rows) list.push({ type: 'row', key: `r-${row.key}`, row });
      if (section.key === groupsAfter) list.push(...groupItems);
      if (section.key === 'on-app' && checking && section.rows.length === 0) {
        for (let i = 0; i < 3; i += 1) list.push({ type: 'skeleton', key: `sk-${i}` });
      }
    }
    if (checking && !sections.some((s) => s.key === 'on-app') && !query) {
      list.push({ type: 'section', key: 's-on-app', section: 'on-app', title: P.onApp });
      for (let i = 0; i < 3; i += 1) list.push({ type: 'skeleton', key: `sk-${i}` });
    }
    if (addNumber) list.push({ type: 'add-number', key: 'add-number', e164: addNumber });
    list.push({ type: 'add-by-number', key: 'add-by-number' });
    if (canPickContacts()) list.push({ type: 'pick-contacts', key: 'pick-contacts' });
    return list;
  }, [groupMode, groups, query, groupsExpanded, mode, sections, checking, addNumber]);

  const toggle = (person: PickedPerson) => {
    const next = toggleSelection(selected, person, mode);
    if (next === null) {
      setLimitHit(true);
      return;
    }
    setLimitHit(false);
    setGroupLimit(null);
    setSelected(next);
  };

  // One function for all rows, so a tick draws only the row that changed.
  const latestToggle = React.useRef(toggle);
  React.useEffect(() => {
    latestToggle.current = toggle;
  });
  const onRow = React.useCallback((person: PickedPerson) => latestToggle.current(person), []);

  const personOf = (id: string): PickedPerson => {
    const info = directory.get(id);
    return {
      key: id,
      personId: id,
      phoneE164: info.phoneE164,
      name: id === pid ? P.you : info.name,
      avatarName: info.name,
      avatarUrl: info.avatarUrl,
      dormant: info.dormant,
      state: info.dormant ? 'dormant' : 'active',
    };
  };

  const onGroup = (group: PickerGroup) => {
    const result = tapGroup(group, selected, personOf, {
      exclude: groupExclude,
      max: mode === 'assign' ? MAX_ASSIGNEES : undefined,
    });
    if (result.limited) {
      setGroupLimit(
        fmt(GS.picker.assignLimit, {
          group: group.name,
          n: pickableIds(group, groupExclude).length,
        }),
      );
      return;
    }
    setGroupLimit(null);
    setLimitHit(false);
    setSelected(result.selected);
  };

  const cancel = () => {
    if (!changed) {
      onClose();
      return;
    }
    // Native alert: it shows above this sheet's modal on both platforms.
    systemAlert(P.discardTitle, undefined, [
      { text: P.keepEditing, style: 'cancel' },
      { text: P.discard, style: 'destructive', onPress: onClose },
    ]);
  };

  const done = () => {
    if (mode === 'group') {
      if (selected.length === 0 || (!options.group && !groupName.trim())) return;
      onDone({
        mode: 'group',
        name: options.group ? null : groupName.trim(),
        groupId: options.group?.id ?? null,
        selected,
      });
      return;
    }
    if (mode === 'add') {
      if (selected.length === 0) return;
      onDone({ mode: 'add', selected, role });
      return;
    }
    const before = new Set(initial.map((p) => p.key));
    const after = new Set(selected.map((p) => p.key));
    onDone({
      mode: 'assign',
      selected,
      added: selected.filter((p) => !before.has(p.key)),
      removed: initial.filter((p) => !after.has(p.key)),
      alsoAddToProject: alsoAddVisible && alsoAdd,
    });
  };
  // Desktop web (KD-3): Enter or Ctrl/Cmd+Enter in the group name is Create / Add.
  const groupNameKeys = useSubmitKeys({ onSubmit: done });

  if (numberPage !== null) {
    return (
      <AddByNumberPage
        prefill={numberPage}
        onBack={() => setNumberPage(null)}
        onAdded={(person) => {
          setNumberPage(null);
          setQuery('');
          if (!selectedKeys.has(person.key)) toggle(person);
        }}
      />
    );
  }

  const doneLabel = groupMode
    ? options.group
      ? GS.picker.add
      : GS.picker.create
    : mode === 'assign' && !options.addingNote
      ? P.done
      : P.add;
  const doneDisabled =
    ((mode === 'add' || !!options.addingNote) && selected.length === 0) ||
    (groupMode && (selected.length === 0 || (!options.group && !groupName.trim())));
  const title = groupMode ? (options.group ? GS.picker.addTitle : GS.picker.newTitle) : P.title;

  /* Notices and the contacts callout sit under the search field; with the keyboard up they move
     into the list and scroll with it, so the role choice and "Done" stay in view (KD-17). */
  const notices = (
    <>
      {limitHit ? (
        <Text
          testID={groupMode ? TestIds.groups.pickerLimit : TestIds.peoplePicker.limit}
          variant="footnote"
          className="text-destructive"
        >
          {groupMode ? GS.picker.limit : P.limit}
        </Text>
      ) : null}
      {groupLimit ? (
        <Text
          testID={TestIds.groups.pickerLimit}
          variant="footnote"
          className="text-destructive"
          role="alert"
        >
          {groupLimit}
        </Text>
      ) : null}
      {permission.status === 'undetermined' ? (
        // The same callout as People (P3); `--card` is the sheet's raised group fill.
        <Callout
          testID={TestIds.peoplePicker.priming}
          title={S.people.notAskedTitle}
          actions={[
            {
              label: S.people.allow,
              testID: TestIds.peoplePicker.allowContacts,
              onPress: () => void requestPermission(),
              primary: true,
            },
          ]}
        >
          {S.people.notAskedBody}
        </Callout>
      ) : null}
      {!online ? (
        <Text
          testID={TestIds.peoplePicker.offline}
          variant="footnote"
          className="text-muted-foreground"
        >
          {P.offline}
        </Text>
      ) : matchStatus === 'failed' ? (
        <View
          testID={TestIds.peoplePicker.matchError}
          className="flex-row flex-wrap items-center gap-2"
        >
          <Text variant="footnote" className="flex-1 text-destructive">
            {P.matchFailed}
          </Text>
          <Button variant="link" onPress={() => void matchAll()}>
            <Text>{P.tryAgain}</Text>
          </Button>
        </View>
      ) : checking ? (
        <Text variant="footnote" className="text-muted-foreground" accessibilityLiveRegion="polite">
          {P.checking}
        </Text>
      ) : null}
      {query.trim() && sections.length === 0 ? (
        <ListSection>
          <EmptyRow
            testID={TestIds.peoplePicker.noResults}
            text={fmt(P.noResults, { q: query.trim() })}
          />
        </ListSection>
      ) : null}
    </>
  );
  const hasNotices =
    limitHit ||
    !!groupLimit ||
    permission.status === 'undetermined' ||
    !online ||
    matchStatus === 'failed' ||
    checking ||
    (!!query.trim() && sections.length === 0);

  // Adding to a project: until someone is chosen there is no role to set and nothing to add, so
  // while typing the list gets that room too (KD-102).
  const hideBottomBar = keyboardOpen && mode === 'add' && selected.length === 0;

  return (
    <View testID={TestIds.peoplePicker.sheet} style={{ flex: 1 }}>
      {/* KD-10.6: title left and × in the header; the commit ("Add", "Done") is the footer. */}
      <SheetHeader
        title={title}
        description={options.addingNote}
        onClose={cancel}
        closeLabel={P.close}
        closeTestID={TestIds.peoplePicker.cancel}
      />
      <View className="gap-2 px-4 pb-2">
        {groupMode && !options.group ? (
          <TextInput
            testID={TestIds.groups.pickerNameInput}
            value={groupName}
            onChangeText={setGroupName}
            placeholder={GS.picker.groupName}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={GS.picker.groupName}
            maxLength={40}
            {...groupNameKeys}
            autoCapitalize="words"
            className="min-h-12 rounded-control border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
        ) : null}
        <SearchField
          testID={TestIds.peoplePicker.search}
          value={query}
          onChangeText={setQuery}
          placeholder={P.search}
          plainText
        />
        {selected.length > 0 ? <SelectedStrip people={selected} onRemove={toggle} /> : null}
        {keyboardOpen ? null : notices}
      </View>

      {/* Everything between the search field and the role choice. "Done" stays above the keyboard
          (KD-17), because the list is what shrinks. */}
      <View
        testID={TestIds.peoplePicker.list}
        style={{ flex: 1, minHeight: keyboardOpen ? 96 : 200 }}
      >
        <FlashList
          ref={listRef}
          data={items}
          // Otherwise a row that is in both results stays put, with the better ones above it.
          maintainVisibleContentPosition={{ disabled: true }}
          ListHeaderComponent={
            keyboardOpen && hasNotices ? <View className="gap-2 px-4 pb-2">{notices}</View> : null
          }
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          extraData={selected}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            switch (item.type) {
              case 'section':
                return (
                  <Text
                    testID={TestIds.peoplePicker.section(item.section)}
                    variant="section"
                    role="heading"
                    className="px-4 pb-1 pt-4"
                  >
                    {item.title}
                  </Text>
                );
              case 'skeleton':
                return (
                  <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
                    <Skeleton className="size-10 rounded-full" />
                    <Skeleton className="h-4 flex-1" />
                  </View>
                );
              case 'row':
                return (
                  <PickerRowView
                    row={item.row}
                    selected={selectedKeys.has(item.row.key)}
                    onPress={onRow}
                  />
                );
              case 'add-number':
                return (
                  <ActionRow
                    testID={TestIds.peoplePicker.addNumberRow}
                    icon={Phone}
                    label={fmt(P.addNumber, { number: formatInternational(item.e164) })}
                    onPress={() => setNumberPage(item.e164)}
                  />
                );
              case 'groups-section':
                return (
                  <Text
                    testID={TestIds.groups.pickerSection}
                    variant="section"
                    role="heading"
                    className="px-4 pb-1 pt-4"
                  >
                    {GS.picker.section}
                  </Text>
                );
              case 'group':
                return (
                  <GroupRowView
                    group={item.group}
                    check={groupCheck(item.group, selected, groupExclude)}
                    selectedCount={
                      pickableIds(item.group, groupExclude).filter((id) => selectedKeys.has(id))
                        .length
                    }
                    avatar={(id) => directory.get(id)}
                    onPress={() => onGroup(item.group)}
                  />
                );
              case 'groups-more':
                return (
                  <ActionRow
                    testID={TestIds.groups.pickerShowAll}
                    icon={UsersRound}
                    label={fmt(GS.picker.showAll, { n: item.n })}
                    onPress={() => setGroupsExpanded(true)}
                  />
                );
              case 'add-by-number':
                return (
                  <ActionRow
                    testID={TestIds.peoplePicker.addByNumber}
                    icon={UserPlus}
                    label={P.addByNumber}
                    onPress={() => setNumberPage('')}
                  />
                );
              case 'pick-contacts':
                return (
                  <ActionRow
                    testID={TestIds.people.pickContacts}
                    icon={UsersRound}
                    label={S.web.pickContacts}
                    onPress={() => pid && void addFromContactPicker(pid)}
                  />
                );
            }
          }}
        />
      </View>

      {alsoAddVisible ? (
        <View className="flex-row items-center gap-3 border-t border-border px-4 py-3">
          <View className="flex-1 gap-0.5">
            <Text>{P.alsoAdd}</Text>
            {/* Steps aside while typing: at 200% text it pushed "Done" under the keyboard. */}
            {keyboardOpen ? null : <Text variant="muted">{sees(alsoAdd)}</Text>}
          </View>
          <Switch
            testID={TestIds.peoplePicker.alsoAddToggle}
            checked={alsoAdd}
            onCheckedChange={(on) => {
              // So what they will see can be read.
              Keyboard.dismiss();
              setAlsoAdd(on);
            }}
            accessibilityLabel={P.alsoAdd}
            accessibilityHint={sees(true)}
          />
        </View>
      ) : null}
      {mode === 'add' && !hideBottomBar ? (
        <View className="gap-2 border-t border-border px-4 py-3">
          <SegmentedControl
            accessibilityLabel={P.role}
            value={role}
            onChange={setRole}
            options={[
              { value: 'member', label: P.member, testID: TestIds.peoplePicker.role('member') },
              { value: 'viewer', label: P.viewer, testID: TestIds.peoplePicker.role('viewer') },
            ]}
          />
          {/* The explanation steps aside while typing, so the list keeps room above "Done". */}
          {keyboardOpen ? null : (
            <Text variant="footnote" className="text-muted-foreground">
              {fmt(P.roleNote, { project: projectName })}
            </Text>
          )}
        </View>
      ) : null}
      {hideBottomBar ? null : (
        <SheetFooter>
          <Button
            testID={
              groupMode && !options.group ? TestIds.groups.pickerCreate : TestIds.peoplePicker.done
            }
            onPress={done}
            disabled={doneDisabled}
            accessibilityLabel={doneLabel}
          >
            <Text>{doneLabel}</Text>
          </Button>
        </SheetFooter>
      )}
    </View>
  );
}

function rowLabel(row: PickerRow, selected: boolean): string {
  return [
    row.name,
    row.dormant ? S.common.notOnKaryavali.toLowerCase() : null,
    selected ? P.selectedState : P.notSelectedState,
  ]
    .filter(Boolean)
    .join(', ');
}

const PickerRowView = React.memo(function PickerRowView({
  row,
  selected,
  onPress,
}: {
  row: PickerRow;
  selected: boolean;
  onPress(row: PickerRow): void;
}) {
  return (
    <Pressable
      testID={TestIds.peoplePicker.row(row.key)}
      onPress={() => onPress(row)}
      role="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={rowLabel(row, selected)}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
    >
      <PersonAvatar name={row.avatarName ?? row.name} uri={row.avatarUrl} dormant={row.dormant} />
      <View className="flex-1 gap-0.5">
        <Text>{row.name}</Text>
        {row.subtitle ? <Text variant="muted">{row.subtitle}</Text> : null}
      </View>
      <View
        className={cn(
          'size-6 items-center justify-center rounded-full border-2',
          selected ? 'border-primary bg-primary' : 'border-input',
        )}
      >
        {selected ? <Icon as={Check} size="sm" className="text-primary-foreground" /> : null}
      </View>
    </Pressable>
  );
});

const NO_IDS: ReadonlySet<string> = new Set();
const NO_CARD: readonly string[] = [];

/** T10 group row: overlapped avatars · name · "{n} people" · check (none, some "–", all). */
function GroupRowView({
  group,
  check,
  selectedCount,
  avatar,
  onPress,
}: {
  group: PickerGroup;
  check: 'none' | 'some' | 'all';
  selectedCount: number;
  avatar(personId: string): { name: string; avatarUrl: string | null; dormant: boolean };
  onPress(): void;
}) {
  const faces = group.memberPersonIds.slice(0, 2);
  const people = peopleCount(group.memberPersonIds.length);
  return (
    <Pressable
      testID={TestIds.groups.pickerGroup(group.id)}
      onPress={onPress}
      role="checkbox"
      accessibilityState={{ checked: check === 'all' ? true : check === 'some' ? 'mixed' : false }}
      accessibilityLabel={fmt(GS.picker.rowLabel, {
        name: group.name,
        people,
        n: selectedCount,
      })}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
    >
      <View className="size-10 flex-row items-center">
        {faces.length === 0 ? (
          <View className="size-10 items-center justify-center rounded-full bg-primary-tint">
            <Icon as={UsersRound} size="md" className="text-primary" />
          </View>
        ) : (
          faces.map((id, i) => {
            const info = avatar(id);
            return (
              <View
                key={id}
                className={cn('rounded-full border-2 border-background', i > 0 && '-ml-5')}
              >
                <PersonAvatar
                  name={info.name}
                  uri={info.avatarUrl}
                  dormant={info.dormant}
                  size="sm"
                />
              </View>
            );
          })
        )}
      </View>
      <View className="flex-1 gap-0.5">
        <Text>{group.name}</Text>
        <Text variant="muted">{people}</Text>
      </View>
      <View
        className={cn(
          'size-6 items-center justify-center rounded-full border-2',
          check === 'none' ? 'border-input' : 'border-primary bg-primary',
        )}
      >
        {check === 'all' ? (
          <Icon as={Check} size="sm" className="text-primary-foreground" />
        ) : check === 'some' ? (
          <Icon as={Minus} size="sm" className="text-primary-foreground" />
        ) : null}
      </View>
    </Pressable>
  );
}

function ActionRow({
  testID,
  icon,
  label,
  onPress,
}: {
  testID: string;
  icon: typeof Phone;
  label: string;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
    >
      <View className="size-10 items-center justify-center rounded-full bg-primary-tint">
        <Icon as={icon} size="md" className="text-primary" />
      </View>
      <Text className="flex-1 text-primary">{label}</Text>
    </Pressable>
  );
}

function SelectedStrip({
  people,
  onRemove,
}: {
  people: readonly PickedPerson[];
  onRemove(person: PickedPerson): void;
}) {
  const names = people.map((p) => p.name).join(', ');
  return (
    <View accessible={false}>
      <Text className="sr-only" accessibilityLiveRegion="polite" style={{ height: 0, opacity: 0 }}>
        {fmt(P.selected, { names })}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {people.map((p) => (
          <Pressable
            key={p.key}
            testID={TestIds.peoplePicker.selected(p.key)}
            onPress={() => onRemove(p)}
            role="button"
            accessibilityLabel={fmt(P.deselect, { name: p.name })}
            className="min-h-12 flex-row items-center gap-1.5 rounded-full bg-muted py-1 pl-1 pr-3"
          >
            <PersonAvatar
              name={p.avatarName ?? p.name}
              uri={p.avatarUrl}
              dormant={p.dormant}
              size="sm"
            />
            <Text variant="subhead">{p.name.split(/\s+/)[0]}</Text>
            <Icon as={X} size="sm" className="text-muted-foreground" />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** P4 inside the sheet: number + private name; the new person comes back selected. */
function AddByNumberPage({
  prefill,
  onBack,
  onAdded,
}: {
  prefill: string;
  onBack(): void;
  onAdded(person: PickedPerson): void;
}) {
  const { colors } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);
  const contacts = usePeopleRows();
  // D1: India by default, whatever the device locale; a prefilled number keeps its own country.
  const [initial] = React.useState(() => prefillNumber(prefill));
  const [country, setCountry] = React.useState<Country>(initial.country);
  const [digits, setDigits] = React.useState(initial.digits);
  const [name, setName] = React.useState('');
  const evaluation = evaluatePhone(digits, country);
  const existing = evaluation.e164
    ? (contacts.find((c) => c.phoneE164 === evaluation.e164) ?? null)
    : null;
  const canAdd = !!evaluation.e164 && (!!existing || name.trim().length > 0) && !!pid;

  const add = () => {
    if (!canAdd || !evaluation.e164 || !pid) return;
    const e164 = evaluation.e164;
    if (!existing) addManualContact(pid, name, e164);
    onAdded({
      key: existing?.match?.personId ?? e164,
      personId: existing?.match?.personId ?? null,
      phoneE164: e164,
      name: existing?.displayName ?? name.trim(),
      avatarUrl: existing?.avatarUrl ?? null,
      dormant: !(existing?.onKaryavali ?? false),
      state: existing?.match?.state ?? null,
    });
  };

  return (
    <View>
      <SheetHeader
        title={P.numberTitle}
        onBack={onBack}
        backLabel={P.numberBack}
        backTestID={TestIds.peoplePicker.numberBack}
      />
      <View className="gap-3 px-4">
        <Text variant="subhead" className="font-semibold">
          {P.phone}
        </Text>
        <PhoneField
          country={country}
          onCountryChange={setCountry}
          digits={digits}
          onDigitsChange={setDigits}
          autoFocus={!prefill}
          countryTestID={`${TestIds.peoplePicker.numberInput}-country`}
          inputTestID={TestIds.peoplePicker.numberInput}
        />
        {existing ? null : (
          <>
            <Text variant="subhead" className="font-semibold">
              {P.name}
            </Text>
            <TextInput
              testID={TestIds.peoplePicker.nameInput}
              value={name}
              onChangeText={setName}
              onSubmitEditing={add}
              autoFocus={!!prefill}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={`${P.name}. ${P.nameHelp}`}
              autoCapitalize="words"
              maxLength={100}
              className="min-h-12 rounded-control border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
            />
            <Text variant="footnote" className="text-muted-foreground">
              {P.nameHelp}
            </Text>
          </>
        )}
      </View>
      <SheetFooter>
        <Button
          testID={TestIds.peoplePicker.numberAdd}
          onPress={add}
          disabled={!canAdd}
          accessibilityLabel={P.numberAdd}
        >
          <Text>{P.numberAdd}</Text>
        </Button>
      </SheetFooter>
    </View>
  );
}

/** National digits for a prefilled E.164 number in the device country, else the raw digits. */
function prefillNumber(e164: string): { country: Country; digits: string } {
  if (!e164) return { country: INDIA, digits: '' };
  const international = detectInternational(e164);
  if (international) return { country: international.country, digits: international.national };
  return { country: INDIA, digits: e164.replace(/\D/g, '') };
}
