/**
 * T10 People picker logic (ux-spec 12.5): sections, search, the "Add {number}" row, selection
 * limit and the "Add as a Member" rule. Pure; unit-tested.
 */
import {
  GROUP_LIMITS,
  LIMITS,
  normalizePhone,
  type PersonState,
  type Role,
} from '@karyavali/shared';

import { filterRows, sortByName, type PersonRow } from '@/features/contacts/domain/people';

import type { PersonDirectory } from './directory';

/** M3 adds 'group': T10 Group mode (make a group, or add people to one; 12A.17). */
export type PickerMode = 'assign' | 'add' | 'group';

/** A person the picker can return. `personId` is null for numbers not known to the server yet. */
export type PickedPerson = {
  /** personId when known, else the E.164 number (testIDs use it too). */
  key: string;
  personId: string | null;
  phoneE164: string | null;
  name: string;
  /** Name the avatar initials come from when `name` is a label ("You"): the real name. */
  avatarName?: string;
  avatarUrl: string | null;
  /** Not on Karyavali yet (dormant or unmatched). */
  dormant: boolean;
  /** Known server state; null = unmatched number. */
  state: PersonState | null;
};

export type ProjectPerson = {
  personId: string;
  name: string;
  avatarUrl: string | null;
  /** null: not known to the viewer (`peopleFromCard`). `own`: own tasks only (KD-103). */
  role: Role | 'own' | null;
  pending: boolean;
};

/**
 * KD-77: the people of a project the viewer is not in, from its card. Someone without a name is
 * left out (only part of their number is known), unless they are in the viewer's own contacts.
 */
export function peopleFromCard(
  memberIds: readonly string[],
  viewerId: string | null,
  directory: Pick<PersonDirectory, 'get'>,
  profileName: (id: string) => string | null | undefined,
): ProjectPerson[] {
  return memberIds.flatMap((personId) => {
    if (personId === viewerId) return [];
    const { name, avatarUrl, dormant, phoneE164 } = directory.get(personId);
    if (!phoneE164 && !profileName(personId)?.trim()) return [];
    return [{ personId, name, avatarUrl, role: null, pending: dormant }];
  });
}

export type PickerRow = PickedPerson & { subtitle: string | null; selectable: boolean };

export type PickerSectionKey = 'you' | 'project' | 'on-app' | 'not-on-app';
export type PickerSection = { key: PickerSectionKey; rows: PickerRow[] };

/**
 * Up to 10 assignees per task in the picker (ux-spec A22). Shared `LIMITS.maxAssignees` (the data
 * contract cap) is higher; the UI keeps the spec's limit.
 */
export const MAX_ASSIGNEES = Math.min(10, LIMITS.maxAssignees);

export function fromContact(row: PersonRow): PickedPerson {
  return {
    key: row.match?.personId ?? row.phoneE164,
    personId: row.match?.personId ?? null,
    phoneE164: row.phoneE164,
    name: row.displayName,
    avatarUrl: row.avatarUrl,
    dormant: !row.onKaryavali,
    state: row.match?.state ?? null,
  };
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const contactRows = new WeakMap<PersonRow, PickerRow>();

/** A contact as a row: the same object each time, so a list draws it only when it changed (KD-97). */
function contactRow(row: PersonRow, notOnApp: string): PickerRow {
  const subtitle = row.onKaryavali
    ? row.numberLabel
    : [row.numberLabel, notOnApp].filter(Boolean).join(' · ');
  const known = contactRows.get(row);
  if (known && known.subtitle === subtitle) return known;
  const made = { ...fromContact(row), subtitle, selectable: true };
  contactRows.set(row, made);
  return made;
}

type SectionInput = {
  mode: PickerMode;
  personal: boolean;
  you: { personId: string; name: string; avatarUrl: string | null } | null;
  /** Other people of the project (not the viewer): members, and who is in with own tasks only. */
  projectPeople: readonly ProjectPerson[];
  contacts: readonly PersonRow[];
  query: string;
  labels: { you: string; viewer: string; ownTasksOnly: string; notOnApp: string };
  /** Group mode: people already in the group (left out of the lists). */
  excludeIds?: readonly string[];
};

/** Builds the four sections, filtered by the search text. Empty sections are left out. */
export function buildPickerSections(input: SectionInput): PickerSection[] {
  const { mode, personal, you, projectPeople, contacts, query, labels } = input;
  const q = fold(query.trim());
  const memberIds = new Set(projectPeople.map((p) => p.personId));
  if (you) memberIds.add(you.personId);
  for (const id of input.excludeIds ?? []) memberIds.add(id);
  const sections: PickerSection[] = [];

  if (
    mode === 'assign' &&
    you &&
    (!q || fold(labels.you).includes(q) || fold(you.name).includes(q))
  ) {
    sections.push({
      key: 'you',
      rows: [
        {
          key: you.personId,
          personId: you.personId,
          phoneE164: null,
          name: labels.you,
          avatarName: you.name,
          avatarUrl: you.avatarUrl,
          dormant: false,
          state: 'active',
          subtitle: null,
          selectable: true,
        },
      ],
    });
  }

  if (mode === 'assign' && !personal) {
    const rows = [...projectPeople]
      .sort((a, b) => Number(a.pending) - Number(b.pending) || a.name.localeCompare(b.name))
      .filter((p) => !q || fold(p.name).includes(q))
      .map<PickerRow>((p) => ({
        key: p.personId,
        personId: p.personId,
        phoneE164: null,
        name: p.name,
        avatarUrl: p.avatarUrl,
        dormant: p.pending,
        state: p.pending ? 'dormant' : 'active',
        subtitle:
          [
            p.role === 'viewer' && !p.pending ? labels.viewer : null,
            p.role === 'own' ? labels.ownTasksOnly : null,
            p.pending ? labels.notOnApp : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        selectable: true,
      }));
    if (rows.length > 0) sections.push({ key: 'project', rows });
  }

  // Contacts: never someone already listed above (or already a member in Add mode).
  const seen = new Set<string>();
  const on: PickerRow[] = [];
  const notOn: PickerRow[] = [];
  for (const row of filterRows(sortByName(contacts), query)) {
    const picked = contactRow(row, labels.notOnApp);
    if (picked.personId && memberIds.has(picked.personId)) continue;
    if (seen.has(picked.key)) continue;
    seen.add(picked.key);
    (row.onKaryavali ? on : notOn).push(picked);
  }
  if (on.length > 0) sections.push({ key: 'on-app', rows: on });
  if (notOn.length > 0) sections.push({ key: 'not-on-app', rows: notOn });
  return sections;
}

/** A full valid number that matches no row: offer "Add {number}" (→ P4 prefilled). */
export function addNumberCandidate(
  query: string,
  callingCode: string,
  sections: readonly PickerSection[],
  contacts: readonly PersonRow[],
): string | null {
  const text = query.trim();
  if (!/^\+?[\d\s()-]{6,}$/.test(text)) return null;
  const e164 = normalizePhone(text, callingCode);
  if (!e164) return null;
  if (contacts.some((c) => c.phoneE164 === e164)) return null;
  if (sections.some((s) => s.rows.some((r) => r.phoneE164 === e164))) return null;
  return e164;
}

/**
 * The chosen people with the names and pictures `directory` has now, for the `known` ids it keeps
 * up to date. The viewer stays "You"; people from contacts keep the name they were chosen by.
 */
export function withNames(
  people: readonly PickedPerson[],
  known: ReadonlySet<string>,
  directory: Pick<PersonDirectory, 'get'>,
  viewerId: string | null,
): PickedPerson[] {
  return people.map((p) => {
    if (!p.personId || p.personId === viewerId || !known.has(p.personId)) return p;
    const { name, avatarUrl } = directory.get(p.personId);
    return { ...p, name, avatarName: name, avatarUrl };
  });
}

/** Toggles a person; returns null when the limit would be exceeded (Assign mode). */
export function toggleSelection(
  selected: readonly PickedPerson[],
  person: PickedPerson,
  mode: PickerMode,
): PickedPerson[] | null {
  if (selected.some((p) => p.key === person.key))
    return selected.filter((p) => p.key !== person.key);
  if (mode === 'assign' && selected.length >= MAX_ASSIGNEES) return null;
  if (mode === 'group' && selected.length >= GROUP_LIMITS.maxPeople) return null;
  return [...selected, person];
}

/** True when the selection differs from the starting one (discard prompt, Done). */
export function selectionChanged(
  initial: readonly PickedPerson[],
  selected: readonly PickedPerson[],
): boolean {
  if (initial.length !== selected.length) return true;
  const keys = new Set(initial.map((p) => p.key));
  return selected.some((p) => !keys.has(p.key));
}

/** People chosen in Assign mode who are not members, for "Add as a Member" (own tasks only too). */
export function nonMembers(
  selected: readonly PickedPerson[],
  memberIds: ReadonlySet<string>,
): PickedPerson[] {
  return selected.filter((p) => !p.personId || !memberIds.has(p.personId));
}

/** "Add as a Member" shows for the Owner only, never in Personal, when a non-member is chosen. */
export function showAlsoAdd(args: {
  mode: PickerMode;
  isOwner: boolean;
  personal: boolean;
  nonMemberCount: number;
}): boolean {
  return args.mode === 'assign' && args.isOwner && !args.personal && args.nonMemberCount > 0;
}
