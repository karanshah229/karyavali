import { FlashList } from '@shopify/flash-list';
import { Check, ChevronLeft, Phone, UserPlus, X } from 'lucide-react-native';
import * as React from 'react';
import { Alert, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useMembers } from '@/data/members';
import { PhoneField } from '@/features/auth/components/phone-field';
import {
  addManualContact,
  matchAll,
  refreshContacts,
  requestPermission,
} from '@/features/contacts/data/contacts-service';
import { usePeopleRows } from '@/features/contacts/hooks/use-people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, S } from '@/i18n';
import { deviceCountry, evaluatePhone, formatInternational, type Country } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import {
  addNumberCandidate,
  buildPickerSections,
  nonMembers,
  selectionChanged,
  showAlsoAdd,
  toggleSelection,
  type PickedPerson,
  type PickerMode,
  type PickerRow,
  type PickerSectionKey,
  type ProjectPerson,
} from '../domain/picker';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

const P = MS.picker;

export type PeoplePickerOptions = {
  mode: PickerMode;
  projectId: string;
  projectName: string;
  personal: boolean;
  /** Owner: "Also add to project" (Assign) is offered. */
  isOwner: boolean;
  /** Assign mode: the task's current assignees (personIds). */
  initialIds?: readonly string[];
};

export type PeoplePickerResult =
  | {
      mode: 'assign';
      selected: PickedPerson[];
      added: PickedPerson[];
      removed: PickedPerson[];
      /** Owner switched "Also add to project" on: add `added` non-members as Members. */
      alsoAddToProject: boolean;
    }
  | { mode: 'add'; selected: PickedPerson[]; role: 'member' | 'viewer' };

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
  | { type: 'add-by-number'; key: string };

const SECTION_TITLE: Record<PickerSectionKey, string> = {
  you: P.you,
  project: P.inProject,
  'on-app': P.onApp,
  'not-on-app': P.notOnApp,
};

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
    <Sheet ref={sheet} accessibilityLabel={P.title} maxHeight={0.95}>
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
  const { mode, projectId, projectName, personal, isOwner } = options;
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const online = useIsOnline();
  const pid = useAuthStore((s) => s.pid);
  const contacts = usePeopleRows();
  const permission = useContactsStore((s) => s.permission);
  const matchStatus = useContactsStore((s) => s.matchStatus);
  const members = useMembers(personal ? null : projectId);

  const memberIds = React.useMemo(
    () => new Set(members.data.map((m) => m.personId).concat(pid ? [pid] : [])),
    [members.data, pid],
  );
  const lookupIds = React.useMemo(
    () => [...memberIds, ...(options.initialIds ?? [])],
    [memberIds, options.initialIds],
  );
  const directory = usePersonDirectory(lookupIds);

  const projectPeople: ProjectPerson[] = React.useMemo(
    () =>
      members.data
        .filter((m) => m.personId !== pid)
        .map((m) => {
          const info = directory.get(m.personId);
          return {
            personId: m.personId,
            name: info.name,
            avatarUrl: info.avatarUrl,
            role: m.role,
            pending: m.state === 'pending',
          };
        }),
    [members.data, pid, directory],
  );

  const initial = React.useMemo<PickedPerson[]>(
    () =>
      (options.initialIds ?? []).map((id) => {
        const info = directory.get(id);
        return {
          key: id,
          personId: id,
          phoneE164: info.phoneE164,
          name: id === pid ? P.you : info.name,
          avatarUrl: info.avatarUrl,
          dormant: info.dormant,
          state: info.dormant ? 'dormant' : 'active',
        };
      }),
    // Only the ids decide the starting selection; names refresh in the chips below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options.initialIds, pid],
  );

  const [selected, setSelected] = React.useState<PickedPerson[]>(initial);
  const [query, setQuery] = React.useState('');
  const [limitHit, setLimitHit] = React.useState(false);
  const [alsoAdd, setAlsoAdd] = React.useState(false);
  const [role, setRole] = React.useState<'member' | 'viewer'>('member');
  const [numberPage, setNumberPage] = React.useState<string | null>(null);

  const you = pid
    ? {
        personId: pid,
        name: directory.get(pid).name,
        avatarUrl: directory.get(pid).avatarUrl,
      }
    : null;
  const sections = buildPickerSections({
    mode,
    personal,
    you,
    projectPeople,
    contacts,
    query,
    labels: { you: P.you, viewer: MS.members.viewer, notOnApp: P.notOnApp },
  });
  const addNumber = addNumberCandidate(query, deviceCountry().callingCode, sections, contacts);
  const checking = matchStatus === 'checking' && online;
  const selectedKeys = new Set(selected.map((p) => p.key));
  const changed = selectionChanged(initial, selected);
  const outsiders = nonMembers(selected, memberIds);
  const alsoAddVisible = showAlsoAdd({
    mode,
    isOwner,
    personal,
    nonMemberCount: outsiders.length,
  });

  const items: Item[] = [];
  for (const section of sections) {
    items.push({
      type: 'section',
      key: `s-${section.key}`,
      section: section.key,
      title: SECTION_TITLE[section.key],
    });
    for (const row of section.rows) items.push({ type: 'row', key: `r-${row.key}`, row });
    if (section.key === 'on-app' && checking && section.rows.length === 0) {
      for (let i = 0; i < 3; i += 1) items.push({ type: 'skeleton', key: `sk-${i}` });
    }
  }
  if (checking && !sections.some((s) => s.key === 'on-app') && !query) {
    items.push({ type: 'section', key: 's-on-app', section: 'on-app', title: P.onApp });
    for (let i = 0; i < 3; i += 1) items.push({ type: 'skeleton', key: `sk-${i}` });
  }
  if (addNumber) items.push({ type: 'add-number', key: 'add-number', e164: addNumber });
  items.push({ type: 'add-by-number', key: 'add-by-number' });

  const toggle = (person: PickedPerson) => {
    const next = toggleSelection(selected, person, mode);
    if (next === null) {
      setLimitHit(true);
      return;
    }
    setLimitHit(false);
    setSelected(next);
  };

  const cancel = () => {
    if (!changed) {
      onClose();
      return;
    }
    // Native alert: it shows above this sheet's modal on both platforms.
    Alert.alert(P.discardTitle, undefined, [
      { text: P.keepEditing, style: 'cancel' },
      { text: P.discard, style: 'destructive', onPress: onClose },
    ]);
  };

  const done = () => {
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

  const doneLabel = mode === 'assign' ? P.done : P.add;
  const doneDisabled = mode === 'add' && selected.length === 0;

  return (
    <View
      testID={TestIds.peoplePicker.sheet}
      style={{ flexShrink: 1, paddingBottom: insets.bottom }}
    >
      <View className="min-h-12 flex-row items-center justify-between px-2">
        <Pressable
          testID={TestIds.peoplePicker.cancel}
          onPress={cancel}
          role="button"
          accessibilityLabel={Platform.OS === 'ios' ? P.cancel : P.close}
          className="min-h-12 min-w-12 items-center justify-center px-2"
        >
          {Platform.OS === 'ios' ? (
            <Text className="text-primary">{P.cancel}</Text>
          ) : (
            <Icon as={X} size={22} className="text-foreground" />
          )}
        </Pressable>
        <Text variant="headline" role="heading">
          {P.title}
        </Text>
        <Pressable
          testID={TestIds.peoplePicker.done}
          onPress={done}
          disabled={doneDisabled}
          role="button"
          accessibilityLabel={doneLabel}
          accessibilityState={{ disabled: doneDisabled }}
          className={cn(
            'min-h-12 min-w-12 items-center justify-center px-2',
            doneDisabled && 'opacity-40',
          )}
        >
          <Text className="font-semibold text-primary">{doneLabel}</Text>
        </Pressable>
      </View>

      <View className="gap-2 px-4 pb-2">
        <TextInput
          testID={TestIds.peoplePicker.search}
          value={query}
          onChangeText={setQuery}
          placeholder={P.search}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={P.search}
          autoCorrect={false}
          returnKeyType="search"
          className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
        />
        {selected.length > 0 ? <SelectedStrip people={selected} onRemove={toggle} /> : null}
        {limitHit ? (
          <Text testID={TestIds.peoplePicker.limit} variant="footnote" className="text-destructive">
            {P.limit}
          </Text>
        ) : null}
        {permission.status === 'undetermined' ? (
          <View testID={TestIds.peoplePicker.priming} className="gap-2 rounded-xl bg-muted p-3">
            <Text variant="headline" role="heading">
              {S.people.notAskedTitle}
            </Text>
            <Text variant="muted">{S.people.notAskedBody}</Text>
            <Button
              testID={TestIds.peoplePicker.allowContacts}
              onPress={() => void requestPermission()}
              className="self-start"
            >
              <Text>{S.people.allow}</Text>
            </Button>
          </View>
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
          <Text
            variant="footnote"
            className="text-muted-foreground"
            accessibilityLiveRegion="polite"
          >
            {P.checking}
          </Text>
        ) : null}
        {query.trim() && sections.length === 0 ? (
          <Text
            testID={TestIds.peoplePicker.noResults}
            variant="muted"
            className="py-2 text-center"
          >
            {fmt(P.noResults, { q: query.trim() })}
          </Text>
        ) : null}
      </View>

      <View style={{ flexShrink: 1, minHeight: 200 }}>
        <FlashList
          data={items}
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
                    onPress={() => toggle(item.row)}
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
              case 'add-by-number':
                return (
                  <ActionRow
                    testID={TestIds.peoplePicker.addByNumber}
                    icon={UserPlus}
                    label={P.addByNumber}
                    onPress={() => setNumberPage('')}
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
            {alsoAdd ? (
              <Text variant="muted">
                {outsiders.length === 1
                  ? fmt(P.alsoAddOne, { name: outsiders[0]?.name ?? '', project: projectName })
                  : fmt(P.alsoAddMany, { n: outsiders.length, project: projectName })}
              </Text>
            ) : null}
          </View>
          <Switch
            testID={TestIds.peoplePicker.alsoAddToggle}
            checked={alsoAdd}
            onCheckedChange={setAlsoAdd}
            accessibilityLabel={P.alsoAdd}
            accessibilityHint={
              outsiders.length === 1
                ? fmt(P.alsoAddOne, { name: outsiders[0]?.name ?? '', project: projectName })
                : fmt(P.alsoAddMany, { n: outsiders.length, project: projectName })
            }
          />
        </View>
      ) : null}
      {mode === 'add' ? (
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
          <Text variant="footnote" className="text-muted-foreground">
            {fmt(P.roleNote, { project: projectName })}
          </Text>
        </View>
      ) : null}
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

function PickerRowView({
  row,
  selected,
  onPress,
}: {
  row: PickerRow;
  selected: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={TestIds.peoplePicker.row(row.key)}
      onPress={onPress}
      role="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={rowLabel(row, selected)}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent"
    >
      <PersonAvatar name={row.name} uri={row.avatarUrl} dormant={row.dormant} />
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
        {selected ? <Icon as={Check} size={14} className="text-primary-foreground" /> : null}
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
        <Icon as={icon} size={20} className="text-primary" />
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
            <PersonAvatar name={p.name} uri={p.avatarUrl} dormant={p.dormant} size="sm" />
            <Text variant="subhead">{p.name.split(/\s+/)[0]}</Text>
            <Icon as={X} size={14} className="text-muted-foreground" />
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
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);
  const contacts = usePeopleRows();
  const [country, setCountry] = React.useState<Country>(deviceCountry);
  const [digits, setDigits] = React.useState(() => prefillDigits(prefill, deviceCountry()));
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
    <View className="gap-3 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
      <View className="min-h-12 flex-row items-center justify-between">
        <Pressable
          testID={TestIds.peoplePicker.numberBack}
          onPress={onBack}
          role="button"
          accessibilityLabel={P.numberBack}
          className="min-h-12 min-w-12 flex-row items-center"
        >
          <Icon as={ChevronLeft} size={22} className="text-primary" />
          <Text className="text-primary">{P.numberBack}</Text>
        </Pressable>
        <Text variant="headline" role="heading">
          {P.numberTitle}
        </Text>
        <Pressable
          testID={TestIds.peoplePicker.numberAdd}
          onPress={add}
          disabled={!canAdd}
          role="button"
          accessibilityLabel={P.numberAdd}
          accessibilityState={{ disabled: !canAdd }}
          className={cn('min-h-12 min-w-12 items-center justify-center', !canAdd && 'opacity-40')}
        >
          <Text className="font-semibold text-primary">{P.numberAdd}</Text>
        </Pressable>
      </View>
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
            className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
          />
          <Text variant="footnote" className="text-muted-foreground">
            {P.nameHelp}
          </Text>
        </>
      )}
    </View>
  );
}

/** National digits for a prefilled E.164 number in the device country, else the raw digits. */
function prefillDigits(e164: string, country: Country): string {
  if (!e164) return '';
  const code = `+${country.callingCode}`;
  return e164.startsWith(code) ? e164.slice(code.length) : e164.replace(/\D/g, '');
}
