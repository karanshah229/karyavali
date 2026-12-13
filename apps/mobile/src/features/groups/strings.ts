import { defineStrings } from '@/i18n/catalog';
import { plural } from '@/i18n/format';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** P3 "Groups" row, P9 Groups, P10 Group and the T10 group strings (ux-spec 12A.17, 16.2). */
const en = {
  row: 'Groups',
  title: 'Groups',
  new: 'New',
  newLabel: 'New group',
  people: '{n} people',
  peopleOne: '1 person',
  rename: 'Rename',
  renameTitle: 'Rename group',
  save: 'Save',
  cancel: 'Cancel',
  delete: 'Delete',
  emptyTitle: 'No groups yet',
  emptyBody: 'Make a group like Family or Flatmates to add everyone at once.',
  emptyAction: 'New group',
  rowLabel: '{name}, {people}',
  name: 'Name',
  nameLabel: 'Group name',
  nameRequired: 'A group needs a name.',
  // D14 (wave 3 sweep): Rename autosaves; Done closes.
  done: 'Done',
  nameReverted: "A group needs a name. It's back to {name}.",
  // D15: removing someone asks first.
  removeTitle: 'Remove {name} from this group?',
  removeBody: 'They stay in your projects and tasks.',
  add: 'Add',
  addLabel: 'Add people',
  addPeople: 'Add people',
  peopleSection: 'People · {n}',
  noOne: 'No one in this group yet.',
  remove: 'Remove',
  removeFromGroup: 'Remove from group',
  footnote: 'Only you see this group. Adding it to a task or project adds each person.',
  deleteGroup: 'Delete group',
  deleteTitle: 'Delete {group}?',
  deleteBody: 'People stay in your projects and tasks.',
  unavailable: 'This group was deleted.',
  notAdded: "Couldn't add {n} people. Add them again when you're online.",
  notAddedOne: "Couldn't add 1 person. Add them again when you're online.",
  picker: {
    section: 'Groups',
    showAll: 'Show all {n}',
    groupName: 'Group name',
    create: 'Create',
    add: 'Add',
    newTitle: 'New group',
    addTitle: 'Add people',
    limit: 'Up to 50 people in a group.',
    assignLimit: '{group} has {n} people. Up to 10 people can be assigned.',
    rowLabel: '{name}, {people}, {n} selected',
  },
} as const;

export type GroupsStrings = typeof en;
export const GS = defineStrings('groups', en, { hi, fr, de });

export const peopleCount = (n: number) => plural(n, { one: GS.peopleOne, other: GS.people });
