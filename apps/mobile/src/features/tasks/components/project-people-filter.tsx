import { ChevronDown, ChevronUp } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { SAVED_FILTER_LIST_MAX } from '@karyavali/shared';

import { EmptyRow } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { SheetSearchFocus } from '@/components/options-sheet-search';
import { PersonAvatar } from '@/components/person-avatar';
import { SearchField } from '@/components/search-filter-bar/search-field';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc } from '@/data/types';
import { BS } from '@/features/board/strings';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { fmt, formatNumber } from '@/i18n';

import { searchByName, togglePick, type Picks } from '../domain/project-people';
import { FLS } from '../filter-strings';

import type { PeopleDirectory } from '../hooks/use-people-directory';

/** Choices from which a section has a search box, as the project picker (T15). */
const SEARCH_FROM = 8;

type Option = { id: string; name: string; subtitle?: string; avatar?: React.ReactNode };

const byName = (a: Option, b: Option) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

type Props = {
  /** The Filter sheet is open: each visit starts with both lists closed. */
  open: boolean;
  /** What to offer (`pickChoices`). */
  choices: Picks;
  picks: Picks;
  onChange(patch: Partial<Picks>): void;
  projectsById: ReadonlyMap<string, ProjectDoc>;
  directory: PeopleDirectory;
  /** `involved` (My Tasks): "People", without me. `assigned` (Search): "Assignee", "Me" first. */
  people: 'involved' | 'assigned';
  me: string | null;
};

/**
 * The Project and People sections of the My Tasks and Search filters (KD-90). Each is one row with
 * what is picked; it opens the choices under it (as the Project row of Make a copy), so 50 projects
 * don't fill the sheet. A section with nothing to choose between is not shown.
 */
export function ProjectPeopleFilter({
  open,
  choices,
  picks,
  onChange,
  projectsById,
  directory,
  people,
  me,
}: Props) {
  const projects = choices.projectIds.flatMap((id): Option[] => {
    const p = projectsById.get(id);
    if (!p) return [];
    return [
      {
        id,
        name: p.name,
        subtitle: p.archived ? FLS.archived : undefined,
        avatar: <ProjectIcon name={p.name} color={p.color} avatar={p.avatar} size={24} />,
      },
    ];
  });
  // Picked, but deleted or left since: still there to take off, after the others.
  const hidden = picks.projectIds
    .filter((id) => !projectsById.has(id))
    .map((id): Option => ({ id, name: FLS.hiddenProject }));

  const person = (id: string): Option => {
    const { name, avatarUrl, dormant } = directory.person(id);
    return {
      id,
      name: id === me ? BS.filters.me : name,
      avatar: <PersonAvatar name={name} uri={avatarUrl} dormant={dormant} size="sm" />,
    };
  };
  const mine = !!me && people === 'assigned' && choices.personIds.includes(me);
  const persons = [
    ...(mine ? [person(me)] : []),
    ...choices.personIds
      .filter((id) => id !== me)
      .map(person)
      .sort(byName),
  ];
  const involved = people === 'involved';

  return (
    <>
      <PickSection
        open={open}
        title={FLS.project}
        options={[...projects.sort(byName), ...hidden]}
        picked={picks.projectIds}
        onChange={(projectIds) => onChange({ projectIds })}
        min={2}
        searchLabel={FLS.searchProjects}
        testIDs={TestIds.filters.projects}
      />
      <PickSection
        open={open}
        title={involved ? FLS.people : BS.filters.assignee}
        help={involved ? FLS.peopleHelp : undefined}
        options={persons}
        picked={picks.personIds}
        onChange={(personIds) => onChange({ personIds })}
        min={involved ? 1 : 2}
        searchLabel={FLS.searchPeople}
        testIDs={TestIds.filters.people}
      />
    </>
  );
}

function PickSection({
  open,
  title,
  help,
  options,
  picked,
  onChange,
  min,
  searchLabel,
  testIDs,
}: {
  open: boolean;
  title: string;
  help?: string;
  options: readonly Option[];
  picked: readonly string[];
  onChange(ids: string[]): void;
  /** Fewer choices than this and none picked: no section. */
  min: number;
  searchLabel: string;
  testIDs: { row: string; search: string; option(id: string): string };
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const searchBox = React.useRef<React.ComponentRef<typeof View>>(null);
  const onSearchFocus = React.use(SheetSearchFocus);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setExpanded(false);
      setSearch('');
    }
  }
  if (options.length < min && picked.length === 0) return null;

  const value =
    picked.length === 0
      ? FLS.any
      : picked.length === 1
        ? (options.find((o) => o.id === picked[0])?.name ?? '')
        : fmt(FLS.selected, { n: formatNumber(picked.length) });
  const searchable = options.length > SEARCH_FROM;
  const listed = searchable ? searchByName(options, search) : options;
  // A saved filter holds this many.
  const full = picked.length >= SAVED_FILTER_LIST_MAX;

  return (
    <ListSection footer={help}>
      <ListRow
        testID={testIDs.row}
        title={title}
        value={value}
        onPress={() => setExpanded((v) => !v)}
        expanded={expanded}
        trailing={
          <Icon
            as={expanded ? ChevronUp : ChevronDown}
            size="md"
            className="text-muted-foreground"
          />
        }
      />
      {expanded && searchable ? (
        <View ref={searchBox} collapsable={false} className="px-gutter pb-3">
          <SearchField
            testID={testIDs.search}
            value={search}
            onChangeText={setSearch}
            onFocus={() => onSearchFocus(searchBox.current)}
            onBlur={() => onSearchFocus(null)}
            placeholder={searchLabel}
            plainText
          />
        </View>
      ) : null}
      {expanded
        ? listed.map((o) => {
            const on = picked.includes(o.id);
            return (
              <ListRow
                key={o.id}
                testID={testIDs.option(o.id)}
                title={o.name}
                subtitle={o.subtitle}
                avatar={o.avatar}
                selected={on}
                selectionRole="checkbox"
                disabled={full && !on}
                onPress={() => onChange(togglePick(picked, o.id))}
              />
            );
          })
        : null}
      {expanded && listed.length === 0 ? <EmptyRow text={FLS.noneFound} /> : null}
    </ListSection>
  );
}
