# Data model (Firestore) — DRAFT v0.1

Covers all IN features through M4. Items are tagged with the milestone that first uses them, but the model is designed once so nothing needs migrating later.

## Principles

1. **Identity is a `personId`, not a phone number.** The phone number is an attribute (conflict #6).
2. **Dormant people are real person records**, flagged `state: dormant`, so tasks and memberships can point at them.
3. **Membership lives on the project document** (`memberIds` array) so security rules and "my projects" queries stay cheap.
4. **Tasks are a subcollection of the project.** Cross-project views use collection-group queries.
5. **Audit trail is server-written** by Cloud Functions, append-only. Clients stamp `lastModifiedBy`; rules force it to equal the caller (see Audit).
6. **Soft delete only** (`deletedAt`), otherwise the trigger cannot tell who deleted.
7. **Client-generated IDs** so everything can be created offline.
8. **Small things are embedded** (columns, tags, checklist). Anything unbounded gets its own subcollection.

## Entity relationships

```mermaid
erDiagram
  PERSON ||--o{ MEMBER : "is"
  PROJECT ||--o{ MEMBER : "has"
  PROJECT ||--o{ TASK : "contains"
  TASK ||--o{ TASK : "parent of"
  TASK ||--o{ COMMENT : "has"
  TASK ||--o{ ATTACHMENT : "has"
  TASK ||--o{ TIMELOG : "has"
  TASK ||--o{ AUDIT : "has"
  TASK ||--o{ LINK : "has"
  TASK }o--o{ PERSON : "assigned to"
  TASK ||--o{ TASK : "mirrored as"
  PERSON ||--o{ INBOX : "receives"
```

## Collections

### `people/{personId}`  (M0)

| Field | Type | Notes |
|---|---|---|
| state | `active` \| `dormant` | dormant = invited or assigned, not signed up |
| displayName | string? | from profile; empty for dormant |
| avatarUrl | string? | |
| phoneE164 | string | readable by Cloud Functions only; never returned to other clients |
| phoneKey | string | HMAC of E.164 with a server secret; used for matching and uniqueness |
| authUid | string? | Firebase Auth uid once active |
| createdAt, claimedAt | timestamp | |
| theme, locale | string | profile prefs. `locale` (D16): `en` \| `hi` \| `fr` \| `de`, set through `updateProfile` (stores the language of a tag: `hi-IN` → `hi`) from onboarding (O6) or Settings → Language (P14); server text (push, daily summary) uses it, missing = English. The phone keeps its own copy (`karyavali.locale`) and adopts this value only when nothing was picked on that phone. |

Clients get another person's `displayName`, `avatarUrl`, `state` through a **public projection** `peoplePublic/{personId}` (written by Functions). The raw `people` doc is private.

**Sign-up claim:** a blocking `beforeUserCreated` function looks up `phoneKey`. If a dormant record exists, it activates that record (same `personId`, memberships and assignments stay valid). Otherwise it creates a new one. It then sets custom claim `pid = personId` on the auth token. Rules use `request.auth.token.pid`.

### `projects/{projectId}`  (M1)

| Field | Type | Notes |
|---|---|---|
| name, description, color, avatar | | A8 |
| key | string | "HOME", used for short IDs (A2) |
| nextNumber | int | counter, incremented in a Function |
| ownerId | personId | |
| memberIds | personId[] | **active and pending** members; drives rules and queries |
| columns | `[{id, name, category, order}]` | category = `open` \| `in_progress` \| `done`; default To do / Doing / Done (D10, E1) |
| tags | map `tagId → {name, color}` | |
| defaultCompletionMode | `any` \| `all` | default `any` |
| defaultAssignee | string? | KD-41 Default assignee of new tasks: `creator` (whoever creates the task), a personId in `memberIds` (pending people too), or null / missing = none. Owner-written; rules check the person is in `memberIds` when it changes. `syncMemberIds` sets it to null in the same write when that person leaves or is removed. Changes go to the project History as `default_assignee_changed`. The T2 draft and T3 "Add subtask" apply it (owner 2026-12-24; copies, repeats, imports and templates don't) |
| approver | string? | KD-94: the one person who takes tasks of this project into Done. A personId in `memberIds` (pending people too), `'none'` = no approver, or null / missing = as the Owner's account says. Owner-written. Not cleared when that person leaves: the Owner approves then. Changes go to the project History as `approver_changed` |
| ownerApprover | string? | KD-94, server-written copy of the Owner's account setting. Missing = no approver; never null, which the rules would read as someone |
| cannotApprove | personId[]? | KD-94, server-written: people in `memberIds` who can't approve now (Viewers, pending). For the app; the rules read the member document |
| fieldDefs | map | custom fields (M4) |
| archived | bool | A5 |
| createdAt, updatedAt, lastModifiedBy | | |

#### `projects/{projectId}/members/{personId}`  (M2)

| Field | Notes |
|---|---|
| role | `owner` \| `member` \| `viewer` |
| state | `active` \| `pending` (pending = dormant person, activates on signup) |
| addedBy, addedAt, via | via = `invite` \| `assignment` |

`memberIds` on the project is kept in sync with this subcollection by a Function (or in the same client batch, validated by rules).

#### `projects/{projectId}/rules/{ruleId}`  (M4)
Automation: `{trigger, conditions, actions, enabled}`.

### `projects/{projectId}/tasks/{taskId}`  (M1)

| Field | Type | Notes |
|---|---|---|
| kind | `task` \| `mirror` | mirror = linked card, see below |
| number | int? | set by Function after sync; UI shows ID once present (offline-safe) |
| title, description | string | description is light markdown |
| columnId | string | |
| statusCategory | enum | denormalised from the column; powers queries and mirror sync |
| order | string | fractional index within the column (drag and drop) |
| priority | `low`..`urgent` | |
| tagIds | string[] | |
| assigneeIds | personId[] | |
| completion | `{mode: any\|all, doneBy: {personId: timestamp}}` | `any`: first completion finishes it; `all`: done when every assignee is in `doneBy` |
| approver | string? | KD-94: the approver of this one task: a personId, `'none'`, or null / missing = same as the project. Written by the project's Owner, or by the creator while nobody above names one and they aren't assigned. Never on create: chosen right after |
| approverBy | string? | KD-94: who chose `approver`. The creator may change only their own choice, not the Owner's |
| sentBack | `{by, at, reason}?` | KD-94: the last time the approver sent it back (reason up to 500 characters). The server clears it when the task is done |
| creatorId | personId | |
| startAt, dueAt | timestamp? | |
| parentId | taskId? | null = top level |
| ancestorIds | taskId[] | for subtree queries; model allows any depth, UI shows 3 levels |
| inheritedIds | personId[]? | KD-77: everyone assigned to a task above it (parent's `assigneeIds` + `inheritedIds`, sorted); absent = nobody. Gives the same rights as being assigned, except those listed under "Subtasks of an assigned task" |
| checklist | `[{id, text, done}]` | embedded, no assignee |
| fields | map `fieldId → value` | custom fields (M4) |
| blockedByIds, openBlockerCount | | denormalised by Function from links; drives the Blocked badge |
| timeLoggedMinutes | int | denormalised total |
| coverAttachmentId | string? | B20 |
| recurrence | `{rule, nextAt}`? | E6 (M3) |
| archived | bool | done tasks archived (E5) |
| deletedAt | timestamp? | soft delete |
| createdAt, updatedAt, lastModifiedBy | | |

**Mirror tasks** (`kind: mirror`, M3) add:

| Field | Notes |
|---|---|
| source | `{projectId, taskId}` |
| linkState | `live` \| `frozen` |
| snapshot | `{title, statusLabel, statusCategory, assigneeIds, dueAt, updatedAt}` — copied by a Function whenever the source changes |
| columnId, order | the mirror holder's own placement |

Mirror rules (decided): holder can only move it between their own columns and comment on it. Mirror comments are a **separate thread on the mirror** (not synced to the source). Source deleted or holder loses source access → `linkState: frozen`, last snapshot kept, greyed card, user can remove it. Category (open/in progress/done) stays in sync; the mirror's column is the holder's choice.

#### Subcollections of a task

| Path | Fields | Milestone |
|---|---|---|
| `comments/{id}` | authorId, body, parentCommentId (threads), mentionIds, reactions `{emoji: personId[]}`, createdAt, editedAt, deletedAt | M2 |
| `attachments/{id}` | uploaderId, storagePath, name, mime, size, createdAt, uploadedAt? (KD-91) | M2 |
| `timeLogs/{id}` | personId, minutes, note, loggedAt | M3 |
| `links/{id}` | type (`blocks`, `blocked_by`, `relates_to`, `clones`, `cloned_by`), otherProjectId, otherTaskId | M2 |
| `audit/{eventId}` | see below | M0 |

Links are written on both tasks by a Function so each side shows the other.

### Audit trail (`audit/{eventId}`)  (M0)

Append-only. Clients cannot write; Functions can. Fields: `at` (server time), `actorId`, `actorKind` (`user` \| `automation` \| `system`), `type` (`field_changed`, `status_moved`, `assignee_added`, `completed_by`, `link_added`, `comment_added`, `comment_edited`, `comment_deleted`, `attachment_added`, `moved_project`, `shared_whatsapp`, …), `field`, `old`, `new`, `meta`.

**Who made the change?** A Firestore trigger does not know the caller. So every client write sets `lastModifiedBy`, and security rules require `lastModifiedBy == request.auth.token.pid`. The trigger diffs before/after and logs `lastModifiedBy` as the actor. A modified client cannot lie about identity, because the rule rejects the write.

Why soft delete: a hard delete leaves the trigger with no `lastModifiedBy`. Deletes are `deletedAt` updates. Deleted tasks are kept forever (decided), hidden from the UI, and restorable by Owners and Members (KD-58).

Server time only (decided): offline edits appear at sync time.

### User-owned data  (`people/{personId}/...`)

| Path | Purpose | Milestone |
|---|---|---|
| `devices/{deviceId}` | FCM token, platform | M2 |
| `inbox/{id}` | type, taskRef, actorId, createdAt, readAt | M2 |
| `prefs/main` | notification toggles, digest time, `approver` (KD-94), `defaultProject` (KD-101: project id, null = Personal; the app checks on each use that tasks can be added there), `timeStyle` (KD-98: `ago` or `date`; missing or unknown = `ago`) | M2 |
| `savedFilters/{id}` | name, query object | M2 |
| `pins/{id}` | pinned project or task | M1 |
| `phoneContacts/{deviceId}` | names of contacts on Karyavali, saved by each phone for the web app | K3 |
| `groups/{id}` | name, memberPersonIds (G4; see M3 additions) | M3 |
| `shareTemplates/{id}`, `shareTemplateUses/{id}` | WhatsApp templates and where each is used (see "WhatsApp templates") | F-4d ix |
| `nudges/{taskId}` | this person's last Nudge of a task `{projectId, taskId, at, dayKey, timeZone, recipientIds, via?}`; `via: 'tasks'` when written by a nudge of several tasks (KD-49, KD-61). Server-written (`nudgeTask`, `nudgeProject`, `nudgeTasks`), owner-readable | KD-39 |
| `projectNudges/{projectId}` | this person's last "Nudge everyone" of a project `{projectId, at, dayKey, timeZone, recipientIds, taskCount}` (once per project per day). Server-written (`nudgeProject`), owner-readable | KD-49 |
| `bulkChanges/{bulkId}` | one bulk change of tasks `{action, expected, state, createdAt, updatedAt}`, written by the app before the first group of tasks; the app may only lower `expected` (to 0). Deleted after 7 days | KD-57 |
| `bulkJobs/{jobId}` | one server job (KD-62, KD-63) `{action: 'move', 'copy' or 'link', projectId, projectName (null for tasks of several projects), copy? (what to include), toProjectId, toProjectName, total, done, failed, state: 'running' or 'done', createdAt, updatedAt, finishedAt}` and what the server needs to go on `{next, run, leaseUntilMs, startedAt, attempts}`. Written by `startBulkJob` and `onBulkJobRun` only; the owner reads it. Deleted after 7 days, when the person starts another job | KD-62 |
| `bulkJobs/{jobId}/failures/{index}` | a task that could not be done `{index, projectId, projectName, taskId, title, shortId, code}`; title and ID are empty when the person can't see the task; owner-readable | KD-62 |
| `bulkJobs/{jobId}/pages, parts, runs` | the tasks in pages of 300, the notifications owed per task, one document per run (each starts `onBulkJobRun`). Server only; deleted when the job is done | KD-62 |
| `bulkChanges/{bulkId}/parts/{projectId}~{taskId}` | the notifications planned for one task; server only, closed to clients | KD-57 |
| `inbox/{id}/taskPages/{00000…}` | the tasks behind an Inbox row about several tasks, 300 per page, server-written, owner-readable | KD-57 |

### Realtime Database (presence only)  (M3)

`/presence/{taskId}/{personId}: {at}` with `onDisconnect().remove()`. Superseded in M3: `/presence/{projectId}__{taskId}/{personId}/{connectionId}` plus a Function-kept `/taskAccess` list (see "M3 additions").

## Contacts and matching  (M0)

- The address book **never leaves the device** as a whole. Since 2026-12-16 the phone may save the names of contacts **who are on Karyavali** to `people/{pid}/phoneContacts/{deviceId}` (`people: [{name, phoneE164}]`, `updatedAt`), for the web app. Owner-only; written only with "Names on the web app" on; deleted when that or contacts is turned off, and on sign-out.
- To match contacts, the app sends E.164 numbers to a callable function over TLS. The function hashes them with a server secret (HMAC; plain hashes of phone numbers are easy to reverse), returns the matching `peoplePublic` records, and stores nothing about non-matches.
- Assigning an unregistered contact calls `ensureDormantPerson(phone)`, which creates or reuses a dormant person.
- Display name resolution on the device: local contact name, else profile name, else masked number (L2).

## Phone number change  (M2)

`reassignPerson(fromPersonId, toPersonId, scope)`, callable. If the old number belonged to a dormant person, the record is simply updated. Otherwise assignments and memberships created by the caller move to the other person (`scope: all_mine`) or stay (`keep_history`). Each move is written to the audit trail.

## Assignment gives task-only access  (M2, revised 2026-11-29)

Assigning someone not in `memberIds` does **not** make them a member; they are in the project with own tasks only (KD-103, below). They get task-only access through `assigneeIds`/`responsibleIds`: read the task, change status and their own completion, tick the checklist, comment. An explicit "Add as a Member" adds them as `member` (`via: assignment`, pending for dormant people). Audited either way.

### In the project with own tasks only  (KD-103)

`projects/{projectId}/taskPeople/{personId}` = `{ personId, state: 'in' | 'out', at, by, taskId, via: 'assignment' | 'number_change' | 'backfill' }`. Functions only: no rule names it, so it is closed to every client. `projectCards/{projectId}.taskPeopleIds` is the list of those `in` who are not in `memberIds`, written in the same transaction; `accessIds` includes it. These people have no member document and are **never in `memberIds`**: whatever asks for membership refuses them.

- **In:** `onTaskWrite`, for who is newly in `assigneeIds` (any app, rule, import, copy, move). Not in the Personal project, not for Linked tasks, a restore, members, or deleted accounts. History `task_person_added`; no notification of its own.
- **Out:** `removeMember` and `leaveProject`, also for full members. An assignment counts only when its commit time is after the removal's (`updateTime` of the `out` document), so late and repeated events bring nobody back. The next task of a repeat (`serverOrigin: 'recurrence'`) doesn't bring back who is out.
- **Account deletion** deletes the documents; a **number change** moves them in the projects the caller owns. Both find them with the collection-group index on `personId`.
- **Existing tasks:** `npm run task-people:backfill` in functions (dry run unless `--write`; `--undo`).
- Places that read membership, and what these people get in each: [RFC](../rfcs/KD-103-assignees-stay.md).

### Projects you only have tasks in  (KD-79)

The Projects list adds the cards (`projectCards`) of open projects you are not a member of: those whose `taskPeopleIds` has you (KD-103), or, for a Personal project and a card from before KD-103, while a live task there is assigned to you. Per such project two listeners, `TASK_QUERIES.projectAssignedToMe` and `projectBelowMine` (`inheritedIds`), shared by the list and the project's screen (`corpus.ts`); each has a composite index (`assigneeIds` or `inheritedIds` CONTAINS, `archived`, `deletedAt`). The rules did not change: the project, its members and its History stay closed. `accessIds` does not decide, because it also names the creator of an unassigned task and someone removed who still has one.

### Subtasks of an assigned task  (KD-77)

Someone assigned to a task may read and edit it and all its subtasks, at every level, with their comments, attachments, relations, time entries and History. Each subtask carries `inheritedIds`; rules cannot look up a chain of parents, and a query can only be allowed by a field.

| Who writes it | When |
|---|---|
| App (`buildNewTask`, `buildTaskCopy`) | On create while connected, from the parent it has, so the subtask shows at once. Offline it leaves the list to `onTaskWrite`, but for the person's own name: an old list would be refused, and so would every change queued behind the subtask; without their own name someone outside the project would not see what they added, nor be allowed the changes they queue on it. Rules (`inheritedOk`): only people assigned above it now, or project members; no list at all is fine (app 0.7.0). If refused, the app saves the subtask once more without the list. Never changed by the app after that |
| `onTaskWrite` | Works it out from the parent on every write of the subtask, and writes it to the direct children (also archived and deleted) when the people of a task or its place change; each child's own run passes it on |
| `moveTask`, repeats, import | With the tasks they write. A moved task leaves the people above it behind; tombstones keep the list, so an open subtask follows the move |

**What an assignee may change** (rules `assigneeEdit`, `assigneeCreates`; shared `taskPermissions().edit`; `full` = Owners and Members). An assignee is anyone in `assigneeIds` or `inheritedIds`, a Viewer or someone outside the project too.

| Allowed | Refused |
|---|---|
| Title, notes, dates, priority, tags, checklist, status, order | `projectId`, `parentId`, `inheritedIds`, `recurrence`, `fields`, `cover`, relations |
| `assigneeIds`, with `responsibleIds` following it | `completion.mode`, someone else's part in `completion.doneBy` |
| Archive, unarchive, soft delete | Restore; any other change of an archived task |
| A plain subtask below such a task | A task at the top, a Linked task, a subtask elsewhere |
| A new due date for a task with `recurrence` (since KD-86 the app offers it only when its next one is there) | Removing that due date |

The names in the People picker need no new access: `memberIds` is on the project card, and names are in `peoplePublic`. The member list and roles stay closed. `inheritedIds` alone gives no time entry, Linked task or relation (`isOnTaskDoc` in the rules leaves it out), and it is left out of `responsibleIds`, `projectCards.accessIds`, presence access lists, the collection-group rule, exports of a project and notifications (Export of selected tasks takes them, KD-64). The one exception: a mention on the subtask reaches them. Existing subtasks: `functions/scripts/inherited-backfill.mjs` (`npm run inherited:backfill`, dry run unless `--write`), after the functions are deployed.

## Additions from the UX spec (2026-11-29)

- `responsibleIds`: assigneeIds, or [creatorId] when unassigned; drives My Tasks.
- `priority` nullable (None); `dueHasTime`, `startHasTime` booleans.
- Personal project id `personal_<pid>`, key `ME`, created once after sign-up.
- `people/{pid}/contacts/{contactId}`: private manual contacts {name, phoneE164, deviceContactId?, numberLabel?}.
- Audit: completing with open blockers stores `openBlockerIds` in meta; type `shared_whatsapp`.

## Implementation additions (backend, 2026-11-29)

- `phoneKeys/{phoneKey} → {personId}`: server-only index keeping phone numbers unique.
- A person can read their own `people/{pid}`; nobody else can.
- `peoplePublic.phoneMasked` for dormant display (L2).
- `members.via` gains `creator` for the owner's own member doc.
- Only the owner edits project settings (including tags). Viewers cannot comment.
- Reactions, order-only moves and derived fields are not audited.
- Clients must `update` tasks, never full `set`.
- `recordShare` callable writes the `shared_whatsapp` History event.
- Known limit: the assignee checklist rule only checks list length; an assignee could change item text (rules cannot compare items).

## M1 additions (backend-m1, 2026-11-30)

- Write contracts, validators, query shapes and History types live in `packages/shared/src/{contracts,validation,queries,history}.ts` — the source of truth for client writes.
- Project fields: `columnMoves` (client, with a status deletion), `deletedColumns {id: {name, category, movedTo}}` and `deletedTags` (server-only).
- Task fields: `deletedWith`, `serverNote`; `deletedAt`, `parentId`, `ancestorIds` always present.
- `onProjectWrite` function: moves tasks out of deleted statuses (History credited to the owner, reason `status_deleted`), rewrites statusCategory when a status changes type, strips deleted tags.
- `onTaskWrite` maintains ancestorIds (reverts cycles with `serverNote`), cascades soft delete/restore to subtrees, corrects statusCategory.
- Board query includes subtasks; cards show `parentId == null`. Queries: board, archived, deleted, subtasks, myTasksOpen, myTasksDone (see `TASK_QUERIES`).
- Restore is for Owners and Members (KD-58; owner-only before); archived tasks and archived projects are read-only in the rules. Project key is 2–5 characters.

## M2 additions (backend-m2, 2026-12-05)

M2a (shared work) as built and deployed to `karyavali-dev`. Write contracts live in `packages/shared/src/{members,assignment,comments,relations}.ts`; History shapes in `history.ts`; query shapes in `queries.ts` (`TASK_QUERIES.assignedToMe`, `subtasksAssignedToMe`, `SUB_QUERIES`, `PROJECT_QUERIES.cards`).

### Roles and task-only access (ux-spec 12.1)

| Who | Can |
|---|---|
| Owner | Everything: settings, Statuses, tags, restore, add people (invite or "Add as a Member"), change roles Member ↔ Viewer, remove, transfer ownership. Cannot leave until ownership is transferred. |
| Member | Create and edit tasks, assign, relations, comments and reactions, **add new tags** (not rename or delete them, E40), leave. |
| Viewer | Read the project and all tasks. Leave. |
| Assignee (any role, or not a member) | On tasks where `pid in assigneeIds`: change status, their own `completion.doneBy` entry, tick checklist items (`done` only), comment and react, "Unassign me" (remove only their own id; `responsibleIds` falls back to `[creatorId]`). Nothing else. Rights follow the assignment, not the role (E15, E16). |

- Reads of a task are allowed to project members and to anyone in `assigneeIds` or `responsibleIds`. Write rights for non-editors use `assigneeIds` only.
- The Personal project (`personal_*`) never gets other members (A21): rules refuse member creates there; `transferOwnership` refuses it.

### Members

- `members/{personId}` gains `viaTaskId?` ("Add as a Member" names the task), `lastModifiedBy`, `updatedAt` (role changes).
- Create (owner only): rules require `addedBy == pid`, `addedAt == request.time`, an existing `peoplePublic/{personId}`, and `state == 'pending'` exactly when that person is dormant. Use `buildMember()`.
- Role change (owner): `changeMemberRole()`; only `member` ↔ `viewer`, never the owner's own doc, never to `owner`.
- No client deletes. Callables (asia-south1): `leaveProject({projectId})`, `removeMember({projectId, personId, unassign?})` (with `unassign: true` it removes the person from every live task, credited to the owner, History `assignee_removed` with `meta.reason: member_removed`), `transferOwnership({projectId, toPersonId})` (transaction: `ownerId`, both roles; refuses pending people and the Personal project). Errors are `failed-precondition` with `details.code` in `MemberCallableErrorCode`.
- `onMemberWrite`: syncs `memberIds`; sets a pending doc active if the person is already active; writes project History; writes `added_to_project` on `viaTaskId`; recomputes the person's task-only access.
- Sign-up of a dormant person (`onPersonWritten`, dormant → active): every pending membership becomes active (History `member_joined`), and every live task assigned to them gets `person_joined`.

### Project History (`projects/{p}/audit/{eventId}`, E26)

Same envelope as task History. Types: `member_added`, `member_role_changed`, `member_joined`, `member_removed` (`meta.unassignedCount`), `member_left`, `owner_transferred`, `default_completion_changed`, `approver_changed` (KD-94; old / new = a personId, `'none'` or null; `meta.account` when it follows from the Owner's account), `default_assignee_changed` (KD-41; old / new = `creator`, a personId or null; not written when the server clears it because that person left). Readable by members; server-written only.

### Project cards (`projectCards/{projectId}`, E13)

Function-maintained projection `{name, key, color, avatar, columns, tags, deletedColumns, archived, personal, ownerId, memberIds, approver, ownerApprover, cannotApprove, taskAccessIds, accessIds, updatedAt}`. `taskAccessIds` = non-members who are responsible or assigned on a live task; `accessIds` = members + taskAccessIds. Readable when `pid in accessIds`; never client-writable. Kept by `onProjectWrite` (card fields), `onTaskWrite` (people whose assignment changed) and `onMemberWrite`. The project document itself stays members-only. Cards are created on the next write of a project (no backfill was needed: no task-only access existed before M2).

### Assignees and completion

- Stored modes stay `any` / `all` (labels "Anyone completes" / "Everyone completes", `COMPLETION_MODE_LABEL`).
- Contracts: `setAssignees`, `addAssignee`, `removeAssignee`, `unassignMe`, `setCompletionMode`, `completeTask` (existing), `uncompleteTask` (E22: undoing my part of a done task goes to the first In progress status if others' parts remain, else Not started), `completionSummary`, `personCompletion`.
- `onTaskWrite` completion resolution: when a write changes completion, assignees or mode (and not the status), and the completion is now complete but the task is not in a Done status, the Function moves it to the first Done status with `serverNote {code: 'completed_by_all'}`. History: `status_moved` with `meta.reason: completed_by_all`, actor = the person whose write completed it. It never moves a task out of Done.
- A move into Done in "Everyone completes" before every part is marked records `meta.forced: true, doneCount, total` on `status_moved`. `completed_by` / `completion_undone` meta now carry `mode, done, total`.
- `serverNote.code` is now `parent_cycle | completed_by_all | member_removed`.

### Approver (KD-94)

- **Who:** `approverOf(task, project)` in `packages/shared/src/approver.ts`: task, then project, then `ownerApprover`; the nearest that says something wins, `'none'` included. `decidingApprover` gives the project's Owner while the named person can't approve (not a member, a Viewer, pending).
- **Waiting is not a state of its own.** A task waits when its completion is complete by its mode, it has an approver and it is not in a Done status (`isWaitingForApproval`). Everyone else finishes by writing their own `doneBy`; `planCompletionResolution` doesn't move the task to Done then.
- **Rules:** entering a done `statusCategory` is for `mayFinish` on the task and project as they were before the write; `sentBack` too. Creating a task straight in Done is checked the same way. The approver can't be chosen while creating: with those checks too, the fullest task would be over the limit of 1,000 expressions.
- **`onTaskWrite`** puts a task back that someone who isn't the approver got into a Done status under another type, or into a deleted one whose tasks go to such a status (no History, no notifications), clears `sentBack` when the task is done, and clears all parts when a task with an approver leaves Done.
- **A changed approver** (chosen, or the person joined, left or got another role) is settled by `approval/service.ts` `settleApprover`: waiting tasks go to whoever approves now, in one Inbox row, or become done when nobody does. `cannotApprove` is kept by `syncMemberIds`; missing means nobody is noted yet.
- **The account setting** is `people/{pid}/prefs/main.approver` (`setAccountApprover`; null = nobody), private to that person. `approval/account.ts` copies it to `ownerApprover` of every project they own, 100 projects and their cards per write (each write makes the Owner's phone read its whole lists again), reading the setting in the same transaction, so the last event to run leaves the right value: `onPrefsWrite` when it changes, `onProjectWrite` for a new project however it was made, and `transferOwnership` and account deletion with the new Owner's setting in the same write. History gets `approver_changed` with `meta.account`, unless the project has its own choice. The person named gets one `approver_changed` row for all projects (`meta.projectCount`), besides those of projects where tasks wait. A change of number (`reassignPerson`) and a deleted account are carried through; the latter needs the collection group index on `prefs.approver`. Those server changes leave `prefs.updatedAt` as it is when the person did not make them, so that they are told.
- **Copies and repeats** keep the task's own choice. Exception: subtasks copied along by a single Make a copy follow the project, because the app doesn't say what each was copied from (copying in bulk keeps theirs). In another project it is dropped: that project's approver counts.
- **Moving to another project** is refused (`moveTask`, bulk) except for the approver and the project's Owner. Rule actions that would finish a task are skipped with `needs_approval`.
- **History:** task `approver_changed`, `sent_back`, `completed_by` with `meta.waitingFor`, `status_moved` with `meta.approved`. Project `approver_changed`.
- **Inbox:** `approval_asked`, `approval_asked_tasks`, `approver_changed` (Assignments switch), `sent_back` (Status switch); `completed` and `completed_tasks` with `meta.approved`. Reminders leave waiting tasks out; the daily summary and Nudge turn to the approver (below).

### Finding what waits (KD-91)

- **`tasks.waitingFor`** (server-only person id; absent when the task waits for nobody, is archived or deleted) is there only to find tasks: one collection-group query `waitingFor == me` instead of one per project. `completion.doneBy` stays the truth, and every reader checks the task again with `waitingApprover(task, project)`, so a value that is late shows nothing wrong.
- **Kept by** `onTaskWrite` (with the other derived fields) and `settleApprover` when who approves changes, or when a project first notes who can't approve. Not in History, no notifications. Tasks that waited before: `functions/scripts/waiting-backfill.mjs`, once after the release of the Functions.
- **Rules:** clients can't write it; the group read of tasks also accepts `waitingFor == me`.
- **Used by** the daily summary (`meta.approvals`, at most 500 read) and one listener in My Tasks, only while "Waiting for my approval" is chosen. The filter in a project works on the tasks already there and doesn't need the field.
- **Nudge:** `nudgeTargets` gives the approver of a waiting task. `nudged` and `nudged_tasks` have `meta.toApprove` when all tasks in the row wait for the reader; a list with any of them has `taskList: true`.
- **Saved filters:** `query.waitingForApproval` (project and My Tasks).

### Needs a photo (KD-91)

- **Fields:** task `needsPhoto` (bool; also written on copies and repeats, never on a task created in Done) and `completion.photos` `{personId: attachmentId}`; attachment `uploadedAt`.
- **`doneBy` stays the truth.** Someone finishes by writing the attachment and their `completion.photos` entry in one batch, which works offline. After the upload their phone sets `uploadedAt`; `onAttachmentWrite` checks that the file is in Storage and adds their `doneBy` as their change. From there everything is as without a photo: Done, or the approver is asked. **Waiting for the photo** is an entry in `photos` without one in `doneBy`; it is not stored.
- **Who may go without** (`mayFinishWithoutPhoto` in `packages/shared/src/photos.ts`): the deciding approver; without one the project's Owner, and the creator while they are an Owner or Member and not assigned (here or above). The same Owner and creator have the switch; a creator who is assigned can only turn it on.
- **Rules:** for everyone else `doneBy` can't grow and Done can't be entered while `needsPhoto` is on, judged on the task before the write. A `photos` entry is the writer's own, and names an image of this task that they add in the same save.
- **Server** (`functions/src/photos`): a deleted photo opens that part again, unless the task is done. A part taken back, or a reopened task, drops its photo: the next time takes a new one. Turning the switch off finishes whoever was waiting for an upload. A photo that arrives on a task that is done changes nothing.
- **Skipped:** completing or moving to Done in bulk (`needs_photo`) and rule actions (`needs_photo`). **Moving to another project** is for who may go without a photo, and the Owner.
- **History:** `field_changed` with field `needsPhoto`; `status_moved` with `meta.noPhoto` when a photo was missing.

### Subtask counts (E14)

`subtaskCount` / `subtaskDoneCount` on the parent (live direct subtasks; done = Done type), server-written on subtask create, delete/restore, reparent and done-ness change. A task-only person lists all subtasks with `TASK_QUERIES.subtasksSharedWithMe` (KD-77; app 0.7.0: `subtasksAssignedToMe`, only their own).

### Comments

- Doc: `{authorId, body, parentCommentId, mentionIds, reactions, createdAt, editedAt, deletedAt, updatedAt, lastModifiedBy}`.
- Mentions: `@{personId}` tokens in `body` (E18); `mentionIds` derived (`parseMentions`, `commentSegments`, `commentPlainText`). For task-only people the @ list's first group is `mentionCandidates(task, commentAuthorIds, me)` (E37).
- Threads one level: a reply's `parentCommentId` must be an existing top-level comment (rules).
- Edit: author only, `editedAt = request.time`. Delete: author only (no moderation), soft delete with `body: ''` and `mentionIds: []`.
- **Deleted text (A27 revised)**: History shows only "deleted a comment" (`comment_deleted` with `old: null`). `onCommentWrite` saves the text to `people/{authorId}/deletedComments/{projectId}__{taskId}__{commentId}` `{projectId, taskId, commentId, body, deletedAt}`, readable by the author only, server-written.
- Reactions: `reactions: {personId: ReactionKey[]}` with the six fixed keys `thumbs_up, heart, laugh, party, surprised, thanks` (E21's set). Keyed by person rather than by emoji so rules can check "only my own entry changed" with one map diff. Not audited.
- Who may write: owners, members and the task's assignees create, reply and react; unassigned Viewers do not. No writes on deleted or archived tasks or in archived projects.
- History: `comment_added` meta `{commentId, parentCommentId, parentAuthorId, mentionIds}`; `comment_edited` meta `{commentId, mentionIds, addedMentionIds}`.

### Relations (`tasks/{t}/links/{relationId}`)

- Doc `{type, otherProjectId, otherTaskId, createdBy, createdAt, deletedAt, updatedAt, lastModifiedBy}`; id = `relationDocId(otherProjectId, otherTaskId)` = `{otherProjectId}__{otherTaskId}`, so a pair has one relation per side.
- Types `blocked_by`, `blocks`, `relates_to`, `clones`, `cloned_by` (the sheet offers the first three).
- Owners and members write one side (`buildRelation`, `changeRelationType`, `removeRelation` = soft delete); the other task must exist and be readable by them (cross-project allowed).
- `onRelationWrite` writes the inverse on the other task (skips when it already matches, so the echo stops), writes `link_added` / `link_removed` on both tasks phrased from each side (`meta {relationType, otherProjectId, otherTaskId, otherTitle, otherShortId}`), and recomputes `blockedByIds`, `openBlockerIds`, `openBlockerCount` on both. `onTaskWrite` recomputes the tasks a task blocks when its done-ness or deletion changes. A blocker blocks while it is not done and not deleted.
- **Deleted tasks (KD-85).** When a task is deleted, `onTaskWrite` sets `deletedAt` on the relation doc of each other task, as for a removed relation, without History; so the app, Blocked and exports leave it out, and someone who can't see the deleted task can't tell the two apart. The doc on the deleted task stays live and gets `otherSideHidden: true` (server-written; readable only with that task). A restore clears it and brings the other side back; with both tasks deleted, the pair comes back when the second one is restored. `onRelationWrite` does the same for a relation made just after the delete. Always worked out from both tasks and both docs in one transaction (`functions/src/collab/deleted-relations.ts`). A task deleted for good takes the other side's docs along, whichever of its relation docs and itself goes first: the event of each looks whether both are gone, and the task's own finds the other sides by `links.otherTaskId` (collection group; only on a hard delete, never for a moved task). No one can write `otherSideHidden`, and a doc that has it can't be changed by a person. Older data: `functions/scripts/deleted-relations.mjs`.

### History size (costs.md risk 3)

- `firestore.indexes.json` `fieldOverrides`: on the `audit` collection group every field except `at` is exempt from single-field indexes (`actorId, actorKind, type, field, old, new, meta`); `at` keeps ascending and descending collection indexes (History orders by it).
- Text values longer than `AUDIT_TEXT_LIMIT` (500) are cut; `meta.truncated` lists `old`/`new`, `meta.oldHash`/`newHash` are SHA-256 of the full text.
- Description autosaves coalesce: a description change by the same person within 10 minutes of the previous description entry updates that entry (keeps its `old`, takes the newest `new`, `meta.coalesced` counts saves, `meta.sourceMs` guards against out-of-order and retried deliveries).

### Indexes added

| Index | For |
|---|---|
| `tasks` (group): `assigneeIds` CONTAINS, `archived`, `deletedAt`, `updatedAt` desc | `assignedToMe` (Search, E34), `person_joined` fan-out |
| `tasks`: `responsibleIds` CONTAINS, `deletedAt` | task-only access check, remove-and-unassign |
| `tasks`: `assigneeIds` CONTAINS, `parentId`, `deletedAt`, `order` | `subtasksAssignedToMe` (app 0.7.0; the index was missing until KD-77) |
| `tasks`: `inheritedIds` CONTAINS, `parentId`, `deletedAt`, `order` | `subtasksSharedWithMe` (KD-77) |
| `links` field override `otherTaskId` (+ collection-group ascending) | relations to a task that was deleted for good (KD-85) |

### Notifications hook (M2b)

M2a writes no `inbox/*` docs and sends no pushes (E39). `onCommentWrite` computes `planCommentNotifications` (mentioned, repliedTo, others per decision #7, never the author); M2b delivers it (see "M2b additions").

### Designed for M2b (built: see "M2b additions" below)

| Item | Schema |
|---|---|
| Inbox (E23) | `people/{pid}/inbox/{id}` `{type, projectId, taskId?, commentId?, actorIds, excerpt?, groupKey (taskId + local day), createdAt, readAt}`, Function-written (dormant people too, no push); `people/{pid}.inboxUnread` counter kept by the Function. The app may create only its own `number_changed` items (E32). |
| Prefs (E24) | `people/{pid}/prefs/main` `{push {assignments, mentions, comments, status, reminders}, reminderLead: at_time|1h|1d, timeZone (IANA), dismissedCards[]}` |
| Reminders (E25) | `tasks/{t}.remindedFor {pid: timestamp}`, reset when `dueAt` changes; replaces the single `remindedAt` |
| Push (E35, E38) | payload `{inboxId, type, projectId, taskId?, commentId?, badge}`; thread/group = taskId; `status` and `completed` pushes collapse on `status-{taskId}`; a move to Done sends only "Completed" |
| Attachments (E17, E30) | `attachments/{id}` adds `thumbPath, width, height, deletedAt, commentId?`; `comments.attachmentIds` (max 4) |
| Saved filters (E33) | `people/{pid}/savedFilters/{id}` `{name, scope, projectId?, query, order?, createdAt}` |
| Number change | `reassignPerson` callable as described above |

## M2b additions (backend-m2b, 2026-12-05)

M2b (reach) backend as built. Contracts live in `packages/shared/src/{notifications,reminders,attachments,savedFilters,numberChange}.ts`; Functions in `functions/src/notify/`, `functions/src/attachments/`, `functions/src/people/reassign.ts`.

### Inbox (`people/{pid}/inbox/{itemId}`, E23)

- **One doc is one Inbox row.** The server merges unread events about the same task on the same recipient-local day into one doc when both types may merge (`MERGEABLE_INBOX_TYPES`: commented, status_moved, completed, unassigned, unassigned_self). Mentions, replies, assignments, reminders, number changes and project events never merge. Once a row is read, the next event starts a new row (12.3). So the client lists docs as rows and the counter counts rows.
- Fields: `type` (latest), `types[]`, `count`, `mergeable`, `projectId`, `taskId`, `commentId` (latest), `actorIds` (newest first, max 10), `excerpt` (latest comment, 100 chars, mentions as "@Name" with sender-side profile names), `groupKey` (`{taskId or projectId}_{YYYY-MM-DD}` in the recipient's zone), `meta` (taskTitle, shortId, projectName, statusName, role, openTaskCount, reminderKind, dueAtMs, dueHasTime, personId, taskCount, projectCount), `last {type, actorId, meta}` (mixed rows: "3 updates on {task}" + that sentence), `createdAt` (latest event; the Inbox orders by it), `firstAt`, `readAt`, `resolvedAt` (number_changed only), `eventIds` (server dedup).
- Types (`INBOX_TYPES`) and P7 switch per type (`INBOX_PUSH_CATEGORY`; null = Inbox only): assigned, added_to_project, owner_transferred, person_joined → Assignments; mentioned, replied → Mentions and replies; commented → Comments; status_moved, completed → Status changes; due_reminder → Reminders; unassigned, unassigned_self, role_changed, removed_from_project, member_left, number_changed → Inbox only.
- Rules: owner reads; owner may change only `readAt` (now or null), and may create only `number_changed` rows with id `number_*` (`buildNumberChangedItem`, E32) whose `resolvedAt` they may also set. No deletes.
- `people/{pid}.inboxUnread`: unread rows, recounted by `onInboxWrite` (count aggregation in a transaction, idempotent). `onPersonWritten` ignores counter-only changes.
- Queries: `INBOX_QUERIES.all` (createdAt desc), `.mentions` (type in mentioned/replied, createdAt desc; composite index), `.unread` (Mark all as read).

### Who is told (decision #7, ux-spec 16.3)

| Event (trigger) | Recipients | Row |
|---|---|---|
| Assignee added (onTaskWrite, also on create) | the person added | assigned |
| Assignee removed | the person removed (none when removed with the project) | unassigned |
| Unassign me | the creator | unassigned_self |
| Status moved | assignees + creator + people who have commented, who can see the task | status_moved, or completed when it enters a Done type |
| Comment (onCommentWrite) | mentioned → replied-to author → assignees, creator, previous commenters | mentioned / replied / commented |
| Comment edit adding mentions | newly mentioned | mentioned |
| Member added (onMemberWrite) | the person | added_to_project (role, open task count) |
| Role changed | the person | role_changed |
| leaveProject / removeMember / transferOwnership | owner / person / new owner | member_left / removed_from_project / owner_transferred |
| Dormant person signs up (onPersonWritten) | everyone who assigned or added them while dormant (read from the person's own Inbox) | person_joined (one per actor; project preferred over task) |
| Due date (sendDueReminders) | assignees whose part is not done, else the creator | due_reminder |

- Never the actor. People who can't see the task (not a member, assignee or responsible) get nothing, except the person just unassigned. One row per person per event; the strongest reason wins (mention > reply > assignment > comment > status).
- Silent: deleted, archived or Linked tasks, restores, moves caused by a deleted Status, number-change moves, History-only edits, reactions, relations, attachments outside comments, cover, part done, completion mode.
- `tasks/{t}.commenterIds` (server-written, `arrayUnion` on each new comment; backfilled once from comments for older tasks) supplies "people who have commented".
- Dormant people get rows (no devices, so no push). On sign-up their backlog stays unread; no catch-up push. The welcome card reads rows with `createdAt < claimedAt` (`isBeforeClaim`).

### Push (E35, E38, 12.16)

- FCM via `firebase-admin` `sendEachForMulticast` to every `people/{pid}/devices/*` token, only when the type is pushable, the person is active and their P7 switch is on. The Inbox row is written first; the push carries its id.
- Payload: `notification {title, body}` per 16.3 (`pushText`); `data` = `PushData {inboxId, type, projectId, taskId, commentId, badge, threadId, channelId}` (strings); Android `notification.channelId` = the P7 category (`assignments, mentions, comments, status, reminders`), priority high; iOS `aps {badge, sound, thread-id = taskId}`.
- Collapse: `status_moved` and `completed` set Android `tag` + `collapseKey` and iOS `apns-collapse-id` to `status-{taskId}` (`pushCollapseId`); other types stay unique.
- Tokens FCM reports as `registration-token-not-registered` or `invalid-registration-token` are deleted. Under the emulator pushes are written to `_pushLog` (server-only) instead of FCM.
- Android grouping per task is done on the device from `data.threadId` (FCM v1 has no group field). The app sets the small icon and accent colour in its manifest defaults.

### Devices and prefs (E24)

- `devices/{deviceId}` `{token, platform: android|ios, appVersion, createdAt, updatedAt}` (`buildDevice`); owner writes, validated.
- `prefs/main` `{push {assignments, mentions, comments, status, reminders}, reminderLead: at_time|1h|1d, timeZone (IANA), dismissedCards {cardId: ms}, updatedAt}` (`buildPrefs`, `setPushPref`, `setReminderLead`, `setTimeZone`, `dismissCard`; read with `resolvePrefs`). Missing prefs mean everything on, at due time, `Asia/Kolkata`. `dismissedCards` is a map (not a list) so the Inbox "×" can hide its card for 30 days.

### Due reminders (E25)

- `sendDueReminders` runs every 15 minutes (Cloud Scheduler, UTC). It scans tasks (collection group) with `archived == false`, `deletedAt == null`, `statusCategory in [open, in_progress]`, `dueAt` from now − 30 h to now + 50 h (composite index).
- Per person: timed → due time, 1 h or 1 day before; date-only (stored at local noon) → 09:00 in the person's zone on the due date, or the day before with "1 day before" (`reminderFireAt`). Skipped after the deadline (timed: due + 1 h; date-only: end of the due day).
- `tasks/{t}.remindedFor {pid: dueAtMs}` replaces `remindedAt`: it holds the due instant reminded for, so a changed `dueAt` re-arms without a reset. Delivery uses the key `reminder_{p}_{t}_{dueMs}` first, then `remindedFor` is set, so retries never send twice. Push off still writes the row.

### Attachments and cover (E17, E30)

- `tasks/{t}/attachments/{id}` `{uploaderId, name, mime, size, storagePath, thumbPath, width, height, durationMs?, commentId, createdAt, deletedAt, updatedAt, lastModifiedBy}` (`buildAttachment`). Storage: `attachments/{p}/{t}/{id}/file` and `/thumb` (512 px JPEG made on the device; the picture itself 1600 px since KD-87, 2048 px before; **no server thumbnailing**, it would need a native image library in Functions).
- Write order: doc first (offline), then upload. Firestore rules: Owners and Members attach on a live, unarchived task; assignees (any role or task-only) only with `commentId`; 10 MB, no `video/*`, paths fixed. Soft delete by the uploader or the Owner; the uploader may fill in `width/height/thumbPath`.
- Voice notes (KD-87): an attachment of type `audio/mp4` (`.m4a`, AAC, one channel, 32 kbit/s) with `durationMs` (optional, whole milliseconds, 1 to 300,000, only with an `audio/*` type; the rules check it on create and nobody can change it later). Without `durationMs` an audio file is an ordinary file; `isVoiceNote` needs both. No new collection, index or Function; the Storage rules are unchanged.
- Storage rules (cross-service): upload only while the doc is live and names the caller, content type equals the doc's `mime` (thumb: `image/jpeg` ≤ 1 MB), ≤ 10 MB, no video, no overwrite, no client delete; read mirrors task access (members, assignees, responsible, people assigned above it) while the doc is live.
- `onAttachmentWrite`: History `attachment_added` / `attachment_removed` (`meta {attachmentId, name, mime, size, commentId}`); on soft delete removes both objects and clears `coverAttachmentId` if it pointed there (credited to the deleter: "removed the cover").
- Cover History: `field_changed` on `coverAttachmentId` now carries `meta.oldName / newName`.
- Comments: `attachmentIds` (max 4, create only; `buildNewComment({attachmentIds})`).

### Saved filters (E33)

`savedFilters/{id}` `{name (1–60), scope: project|my_tasks|projects, projectId (project scope only), query (≤ 20 keys), order? (int 0–1000, the user's order in the place; absent on filters saved before D12/D13, which sort first by createdAt), createdAt, updatedAt}`. `projects` is the Projects list's saved views (F-5k). My Tasks (KD-90): `projectIds` = in any of these projects; `assigneeIds` = created by, or assigned to, any of these people; app versions before KD-90 ignore both. Rules validate shape and owner; 10 per place and unique names are enforced by `buildSavedFilter` / `renameSavedFilter` (`canSaveFilter`, `savedFilterNameTaken`).

### Number change (`reassignPerson`, L7)

- Callable (asia-south1) `{fromPersonId, toPhoneE164, scope: all_mine|keep_history}` → `{mode: moved|kept|updated_dormant, toPersonId, toActive, movedOpen, movedDone, movedMemberships}`. Errors: `failed-precondition` with `details.code` `same_person | same_number`, `not-found`.
- Old person dormant and created by the caller, new number unknown → the dormant record takes the new number (phoneKeys re-keyed, same personId).
- `all_mine`: every live task the caller created with the old person assigned gets the new person in place (part done moves too), `serverNote {code: 'number_changed', fromPersonId, toPersonId}`; History is one `person_reassigned` entry (no assignee add/remove, no notifications). Memberships the caller added in projects they own move to the new person (pending if dormant), with a project History `member_removed` (`meta.reason: number_changed`).
- `keep_history`: nothing moves; returns the new person for future tasks.

### Indexes added

| Index | For |
|---|---|
| `tasks` (group): `archived`, `deletedAt`, `statusCategory`, `dueAt` | sendDueReminders |
| `tasks` (group): `assigneeIds` CONTAINS, `deletedAt` | reassignPerson |
| `tasks`: `archived`, `deletedAt`, `statusCategory` | open task count in "added you to {project}" |
| `inbox`: `type`, `createdAt` desc | Inbox "Mentions" |
| `inbox`: `groupKey`, `mergeable`, `readAt` | row merging |

The old `remindedAt + dueAt` index is unused now; it is left in place so index deploys never prompt for deletion.

## M3 additions (backend-m3, 2026-12-05)

M3 (Connect and see) backend as built. Contracts live in `packages/shared/src/{mirrors,move,copy,timeLogs,recurrence,digest,groups,presence,dates}.ts`, History shapes in `history.ts` (`M3_HISTORY_SENTENCES`), Inbox types in `notifications.ts`. Functions in `functions/src/{mirrors,tasks/move.ts,tasks/copy.ts,tasks/recurrence.ts,time,presence,notify/digest.ts}` and `handlers/m3.ts`.

### Linked tasks (mirrors; E42–E49, A43–A53)

- Doc `projects/{holder}/tasks/mirror_{srcProjectId}__{srcTaskId}` (`mirrorDocId`), `kind: 'mirror'`, `source {projectId, taskId}`, `linkState live|frozen`, `frozenReason deleted|no_access|null`, `frozenAt`, `snapshot {title, statusLabel, statusCategory, dueAt, dueHasTime, dueDate, shortId, projectName, projectColor, archived, updatedAt}` (**no assignees**). The doc itself keeps `assigneeIds: []`, `responsibleIds: []`, `tagIds: []`, `priority: null`, `dueAt: null`; `title` mirrors the snapshot (on-device search). `creatorId` = the adder = the access anchor.
- Create (`buildMirror`, offline): rules require Owner/Member of the holder, the deterministic id, an original the caller can read that is a `task` (not a Linked task) and not deleted, in another project, and `statusCategory == snapshot.statusCategory` (or Not started when the original is In progress, A44 fallback). On sync `onTaskWrite` re-checks: refused → soft delete with `serverNote.code: mirror_denied`; a second live Linked task of the same original in that project (after a repeat re-pointed one) → `mirror_duplicate`. Otherwise it writes the real snapshot and placement.
- Holder writes: `placeMirror` (column + order, only statuses of the original's type while live; any when frozen), `setMirrorArchived`, `removeMirror` (soft delete; Owner restores, which re-checks access). Everything else is server-written. The Function also reverts a live Linked task placed in a disallowed status (`mirror_synced`).
- Fan-out: on an original's write that changes `title, columnId, statusCategory, dueAt, dueHasTime, dueDate, number, archived, deletedAt, assigneeIds, responsibleIds`, every Linked task is refreshed (collection-group query on `source.taskId`). Category change → first status of the new type in the holder project (`serverNote mirror_synced`, History `mirror_synced`, actorKind system). Project changes (`name, color, key, archived, columns, memberIds`) refresh the Linked tasks of all its tasks (`source.projectId`).
- Stop / resume (A46): live while the adder is a member of the original's project or in its `assigneeIds`/`responsibleIds`; frozen when the original is deleted (`deleted`) or the adder lost access (`no_access`), last values kept; resumes automatically. Where the adder sits in the holder project does not matter (decisions-log M3 validation 6). Freezing sends the adder an Inbox row `mirror_frozen` (Inbox only; never when the adder caused it).
- Original fields (server): `mirrorCount` = live, not deleted Linked tasks ("Also shown in {n} other projects"); `mirrorTotal` = also stopped ones (tells the trigger to look when access may come back).
- History: on the original only `mirror_added` / `mirror_removed` with `meta {side: 'original'}` and the actor (null + actorKind system when the remover can't see the original) — never the holder project id or name (A48). On the Linked task: `mirror_added` (`side: 'linked'`, source ids, project name, short ID), `status_moved` (placement), `mirror_synced`, `mirror_frozen {reason, personId}`, `mirror_resumed`, `mirror_followed_repeat`, task_deleted/restored/archived.
- Notifications (A49): status moves and completion of an original also go to the adder of each live Linked task (not the actor, can still see it, not already in the #7 set; `meta.viaLinkedTask: true`). Comments on a Linked task use the existing comment flow (holder members only). Nothing reaches the original's people from a Linked task.
- Repeats (A51): when the original repeats, live Linked tasks re-point to the next task (`mirror_followed_repeat`) and then follow its status type. Moves (A51): `moveTask` re-points them; one that would sit in the original's new project is removed (`mirror_denied`).

### Move to project (`moveTask`, E50, A54, A55)

- Callable `moveTask({projectId, taskId, toProjectId})` → `MoveTaskResult {projectId, taskId, number, shortId, movedCount, droppedTagNames}`. Errors `failed-precondition` with `details.code` in `MOVE_ERROR_CODES` (`not_editor, target_not_editor, same_project, deleted, archived, linked_task, project_archived, target_archived, moved`), `not-found`.
- Same task id under the target; status by category (`mapColumnByCategory`), tags by name ignoring case (`mapTagsByName`), new numbers from the target counter, `previousShortIds` += old ID, `movedFrom {projectId, taskId, at}`; the whole subtree moves (a subtask moved alone becomes top level). Comments, attachments (+ Storage `file`/`thumb` copied to the new path), time entries, relations (other sides re-pointed in the same batch) and History are copied, plus `moved_project` History `{fromProjectId, toProjectId, fromProjectName, toProjectName, fromShortId, toShortId, droppedTagNames}`. Pins move (collection-group `pins.taskId`).
- Old path = tombstone `{kind, title, assigneeIds, responsibleIds, creatorId, number, movedTo {projectId, taskId}, movedAt, deletedAt, ...}`; old subcollections deleted (hard deletes are ignored by the comment/time triggers; the attachment trigger removes the old files). Rules: tombstones are never edited, restored, commented or logged on; the app re-targets queued writes through `movedTo` (`resolveMovedTask`). Tombstones show in the J10 deleted query: filter `movedTo != null` on the device.
- Copied subcollection docs (createdAt before `movedFrom.at`) record no History; the moved task's create notifies no one. Inbox `moved_project` (Inbox only) to assignees and creator except the mover, `meta {taskTitle, shortId (new), projectName (old), toProjectName}`.

### Make a copy (E51, A56, A57, A70)

`buildTaskCopy` (client, offline, one batch) writes the copy with `copyOf {projectId, taskId}` (rules: the original readable by the caller; create-only) and its subtasks without `copyOf`. `onTaskWrite` (after the number) writes the `clones` / `cloned_by` relation pair in one batch (so `onRelationWrite` records nothing) and History `copied_from` on the copy / `copy_made` on the original (`CopyHistoryMeta`), instead of `task_created` + two `link_added`. Assignees on the copy get the normal "assigned" row (A70).

### Time spent (E52, A62)

`tasks/{t}/timeLogs/{id}` `{personId, minutes 1–1440, note ≤ 200 | null, workDate 'YYYY-MM-DD', createdAt, updatedAt, deletedAt, lastModifiedBy}` (`buildTimeLog`, `editTimeLog`, `deleteTimeLog`). Rules: create by Owners/Members or assignees on a live, unarchived task (not a Linked task or tombstone), `personId == pid`; the author edits and soft-deletes. `onTimeLogWrite` recomputes `timeLoggedMinutes` and `timeByPerson {pid: minutes}` from live entries and writes `time_logged` / `time_edited` (minutes or date changed) / `time_deleted`. Never notified.

### Repeats (E53, A63, A68; decisions-log M3 validation 3)

- `recurrence` = `Recurrence` (types.ts): rule `{freq daily|weekly|monthly|yearly, interval 1–99, byWeekday ['mon'..'sun'], monthMode day|weekday, ends {type never|on|after, on, count}, basis due|completion, tz}`, anchors from the due date `{day, month, week (1–4 or -1 last), weekday, time 'HH:mm'|null}`, series `{seriesId, index, nextTaskId, lastOne, previousTaskId, previousShortId}`. Build with `presetRule` / `buildRecurrence({withoutDue: true})`; write with `setRepeat` (takes the due date off in the same write, KD-86) / `stopRepeat`; a new series is `{taskId}_{time, base 36}`, since `{taskId}_r1` may be there from a repeat before; label with `recurrenceSummary`. Rules validate the shape (editors only).
- On entering Done (`shouldSpawnRepeat`): `planNextRepeat` → the next task `{seriesId}_r{index+1}` in a transaction (idempotent; `recurrence.nextTaskId` set on the completed one, so reopen + complete again creates nothing), first Not started status, same title/notes/priority/tags/assignees/completion mode, checklist unchecked, next dates (start moves by the same days), `serverOrigin: 'recurrence'`, plus copies of the **open** subtasks (any depth, unchecked, ids `{nextId}_s{hash}`). End of series → `recurrence.lastOne = true`, History `recurrence_spawned {last: true}`. History: `recurrence_spawned {nextTaskId, dueAtMs, dueHasTime, dueDate}` (system) on the old task, `created_from_recurrence {previousTaskId, previousShortId}` on the new. No "assigned" row for repeat-created tasks or their subtasks.
- Date math in `tz`: month-end clamps and returns to the anchor; 29 Feb → 28 Feb; timed tasks keep wall-clock time across DST; due basis skips missed dates to today or later; completion basis counts from the completion day; "After n" counts the first task.
- **Without a due date (KD-86, rfcs/KD-86-repeat-without-due-date.md).** A repeating task has no due date. `recurrence.anchor.on` is the schedule day it stands for (kept by `onTaskWrite`, no History). Finished, it gets `nextRepeatAt` (start of the next one's day in `tz`: the first schedule day after both `anchor.on` and the day it was finished) and `nextRepeatFrom` (when it was finished); reopening, deleting or stopping clears both, changing the repeat works them out again (`planRepeatFixes`). `sendDigest` (every 15 minutes) runs `makeDueRepeats`: the same IDs and code as above, only while the task is unchanged since it was read, `nextRepeatAt` cleared last. In an archived project it moves on to the next schedule day. All of it server-only.
- **Repeating tasks that still have a due date** work as above until `functions/scripts/repeat-dates.mjs` has removed the dates (kept in `dueBeforeRepeat`, `--undo` puts them back). It sets `_settings/repeats.noDueDate` (no client access); from then on `onTaskWrite` takes off a due date that an app up to 0.7.0 sets with a repeat. After that, functions from before KD-86 must not come back: they clear the repeat of a task without a due date.
- Removing the due date no longer clears `recurrence` on the server. Apps up to 0.7.0 do it themselves (`editTask({dueAt: null, repeating: true})`) → History `recurrence_stopped {reason: 'due_cleared'}`. Rule edits: `recurrence_set` / `recurrence_changed {summary}` / `recurrence_stopped`; server bookkeeping is not History.

### Floating date-only days (E60)

`dueDate` / `startDate` `'YYYY-MM-DD' | null`, kept by `onTaskWrite` for date-only values (the client's own day when it is within ±14 h of the instant's 12:00 UTC, else the instant's UTC date). New writes should store `dueAt = dateOnlyInstantMs(day)` (12:00 UTC); older local-noon values read as the same day (`dueDateOf`). Reminders and the digest compare date-only dues by this floating day.

### Daily summary (E54, A64, A69)

`prefs/main.digest {enabled (default false), time 'HH:mm' (default 08:00)}` (`setDigest`); `onPrefsWrite` keeps `people/{pid}.digestNextAt` (UTC Timestamp, removed when off). `sendDigest` (every 15 min, UTC) takes people with `digestNextAt <= now`, counts their open responsible tasks due today or overdue (floating day for date-only, local day for timed; Linked tasks never) and yesterday's still-unread Inbox rows, skips empty days, writes one row `people/{pid}/inbox/digest_{date}` (`type daily_summary`, not mergeable, `groupKey digest-{date}`, `excerpt` "Overdue: … / Today: …", `meta {dueToday, overdue, updates, overdueTitles, todayTitles, dateKey, digestTime}`) and a quiet push (Android channel `digest`, normal priority; iOS `interruption-level: passive`, no sound), then moves `digestNextAt` to the next day. `onPersonWritten` ignores `digestNextAt`-only changes.

### Groups (E56, A66)

`people/{pid}/groups/{id}` `{name 1–40, memberPersonIds ≤ 50, createdAt, updatedAt}`, owner only (rules validate). Helpers: `buildGroup`, `renameGroup`, `addGroupPeople`, `removeGroupPerson`, `groupSelectionState`, `applyGroup` (assign limit). `reassignPerson` with `all_mine` swaps the person in the caller's groups (`movedGroups` in the result).

### Presence (E55, A65; decisions-log presence access)

RTDB key `presenceKey(projectId, taskId)` = `{projectId}__{taskId}` (project-scoped, so Linked tasks in different projects and their original never share presence). `/presence/{key}/{pid}/{connectionId} {at}`; `/taskAccess/{key}/{pid}: true` written only by Functions: project members + the task's assignees; for a Linked task the holder project's members only. Kept on task create, assignee change, delete (removed), restore, move (old key removed, new written) and on every member change of the project (fan-out over its tasks). Rules: read presence and write your own connections only while on the list (removing is always allowed); read only your own access entry; never the root.

### Other

- Inbox types `mirror_frozen`, `moved_project` (Inbox only) and `daily_summary` (own quiet channel, gated by `prefs.digest`).
- `prefs/main.seen {linkedTaskWarning: true}` (`markSeen`): the T18 warning once per account (E58).
- `serverNote.code` gains `mirror_synced, mirror_denied, mirror_duplicate, mirror_followed_repeat`.
- Rules: no relations or attachments on Linked tasks; editors cannot change `copyOf/source/linkState/snapshot` after create.

### Indexes added

| Index | For |
|---|---|
| `tasks` field override `source.taskId`, `source.projectId` (+ collection-group ascending) | Linked tasks of an original / of a project |
| `pins` field override `taskId` (+ collection-group ascending) | pins move with a moved task |
| `tasks` (group): `responsibleIds` CONTAINS, `archived`, `deletedAt`, `statusCategory`, `dueAt` | daily summary |
| `tasks` field override `waitingFor` (+ collection-group ascending) | what waits for one approver (KD-91) |
| `inbox`: `readAt`, `createdAt` | daily summary "updates yesterday" |
| `timeLogs`: `workDate` desc, `createdAt` desc | T20 entries (`M3_SUB_QUERIES.timeLogs`) |

## M4 additions (backend-m4, 2026-12-05)

M4 (Power) backend as built. Contracts live in `packages/shared/src/{fields,automation,templates,csv,importExport}.ts`, History shapes in `history.ts` (`M4_HISTORY_SENTENCES`, `AutomationHistoryMeta`), Inbox types in `notifications.ts`. Functions in `functions/src/{automation,fields,imports,exports,templates}/` and `handlers/m4.ts`. Overrides of ux-spec §12B from the M4 validation (decisions-log 2026-12-05) are applied: Members read rules, "Archive the task" only after completion-type Whens, Archived = Yes rows import archived. A rule can run any number of times (KD-56, 2026-12-24; it paused at 100 runs an hour before).

### Custom fields (E63–E70)

- `projects.fieldDefs[fieldId]` = `FieldDef {name 1–24, type text|number|date|select|yesno, options [{id, name 1–30}] (select 1–20, ordered), order, createdAt, deletedAt}`. Owner-written (`addFieldDef`, `renameFieldDef`, `setFieldDefOptions`, `moveFieldDef`, `deleteFieldDef` = soft delete). Up to 10 live (client + map ≤ 40 entries in rules). Names unique ignoring case/accents and not built-in (`validateFieldName`). The type never changes: `onProjectWrite` restores it.
- `tasks.fields[fieldId]` = text ≤ 500 (one line) · number (≤ 15 digits, 4 decimals) · `YYYY-MM-DD` · option id · boolean; absent = empty (Yes or no absent = No). Owners and Members only (`setTaskField`, `clearTaskField`); rules cap the map at 10. `onTaskWrite` drops values whose field is deleted or whose shape is wrong (stamp `system/field_backstop`, not History).
- `projectCards.fieldDefs` = live definitions (task-only people show field rows).
- Deleting a field or option: `onProjectWrite` clears the values from every task (query `fields.{id} != null` / `== optionId`), one History entry per task (`field_deleted` / `field_option_deleted`, `field: custom:{id}`, meta `{fieldName, fieldType, oldLabel}`, actor = the Owner), bulk stamp so no rules start; rules that use it pause. Project History: `field_added/renamed/deleted`, `field_option_added/renamed/deleted`.
- Field History: one `field_changed` per field, `field: 'custom:{fieldId}'`, meta `{fieldName, fieldType, oldLabel, newLabel}` (replaces the old whole-map `fields` entry).
- Move / Copy / Repeat (E68): `mapFieldsByName` (name + type, options by name); `moveTask` and `buildTaskCopy` return `droppedFieldNames`; repeats copy `fields`. Filters: `matchesFieldFilter`, `fieldSortValue`; saved filters gain `query.fields` (≤ 10). Search: `searchableFieldText` + `importRef`.

### Who made a write (rules gate)

- `tasks.serverWrite` (server-only) `ServerWriteStamp {kind: rule|bulk|system, id (unique per write), ruleId, runId, ruleName, causeActorId, causeEventId, causeType, reason}`. Bulk stamps are now set by J6 delete-and-move (`status_deleted`), J7 retype (`status_retyped`), tag delete (`tag_deleted`), field/option clean-up, "Remove and unassign" (`member_removed`) and P8 (`number_changed`). `system` stamps: `field_backstop`, and `rule_follow_up` (KD-56) on what the server adds to a rule's write, such as completing the task, so it starts no rules.
- `tasks.origin` (create-only) `import | template`; `tasks.templateName`; `tasks.importRef` (≤ 32, server). `serverOrigin: 'recurrence'` unchanged.
- `writeOriginOf(before, after)` → `person | rule | import | recurrence | mirror | move | template | bulk | system`; only `person` starts rules.

### Rules (E71–E76)

- `projects/{p}/rules/{ruleId}` = `RuleDoc {name 1–40, enabled, order, trigger {type created|moved_to|completed|subtasks_done|field_changed, columnId?, field? (priority|dueAt|tagIds|assigneeIds|custom:{id})}, conditions ≤ 3 [{kind, fieldId?, op?, value?}], actions 1–3 [{kind, fieldId?, value?}], state active|paused, pausedReason {code, label}|null, createdAt, updatedAt, lastModifiedBy}`. `runWindow` and `lastRunAt` (server) are still on rules that ran before KD-56; nothing reads or writes them, and firestore.rules still allows them on the document. Write with `buildRule`, `updateRule` (clears a pause), `setRuleEnabled` (only `too_often` can be switched back on directly), `moveRule`; check with `validateRule` (errors per part: choose_status, same_status, changes_twice, archive_not_allowed, enter_number…); sentence `ruleSentence`; examples `ruleExamples`.
- Rules: Owner writes (unarchived project), Owners and Members read, client pauses only `needs_person`, `runWindow` and `lastRunAt` closed to clients, ≤ 10 per project (client + `onRuleWrite` deletes the 11th). `runs/{runId}` = `RuleRunDoc {at, taskId, shortId, title, outcome done|skipped, applied [{kind, value, fieldId, label}], skipped [{kind, reason}], skipReason}`, Owner-readable. Records are created, never replaced, and stop a repeated delivery of the same event; those of the last day all stay, of the older ones the newest 50 (deleted at most once per rule in 10 minutes per instance).
- `projects.activeRuleCount` / `rulesVersion` (server, `onRuleWrite`): the onTaskWrite gate and the per-instance rule cache key.
- Evaluation: last step of `onTaskWrite`, only for `person` writes on live, unarchived tasks of unarchived projects with `activeRuleCount > 0`. Events from status types (`ruleEventsOf`), rules in `order`, conditions on the task as earlier rules left it, one write per rule stamped `rule` (idempotent run id per trigger event), skipped actions recorded (blocked, assignees_full, no_change, task_gone, not_member, missing_reference). "All subtasks done" checks the parent's live direct subtasks. "Archive the task" also archives live descendants. Due dates count in the Owner's `prefs/main.timeZone` (keeps a time of day).
- History of a rule write: `actorKind: 'automation'`, `actorId` = rule id, every entry's meta + `{ruleName, causeActorId, causeEventId, causeType}`. Notifications as for a person, with the causing person as the actor; Inbox rows carry `meta.ruleName/ruleId` and no actor; pushes use the rule wording.
- Pausing: deleted status or tag (`onProjectWrite`), deleted field or option, person removed or left (`onMemberWrite`). `too_often` is not set any more (KD-56); rules paused by it are switched on by `functions/scripts/rules-resume.mjs`, and the code stays so old rules, History and Inbox rows can be read. Each pause writes project History `rule_paused` and an Inbox `rule_paused` row to the Owner (not for `needs_person`).

### Import (E77, E78)

- Phone: `readImportFile` (UTF-8 ±BOM, UTF-16 LE/BE, other encodings → `encoding`), `autoMapColumns`, `readCsvRows` / `rowsFromKaryavaliJson`, `parseImportDate` (ISO, Jira `dd/MMM/yy h:mm a`, numeric with day/month order), `mapImportPriority`, `guessStatusCategory`, `parseChecklistCell`, `matchPersonByName` (unique only, emails never), `buildImportPayload` → `ImportPayload` (refs for statuses/tags/fields/people, tasks with `row`/`parentRow`, relations, problems ≤ 100). Upload `imports/{pid}/{importId}.json` (Storage rules: owner create once, ≤ 5 MB, JSON), then `people/{pid}/imports/{importId}` = `buildImportJob` (`queued`).
- `onImportJobWrite` (retry on, 540 s, 1 GiB): claim (one running per person, else `stopped/busy`), check payload (`validateImportPayload`), create the new project (caller = Owner) or require ownership of the existing one, add statuses/tags/fields with deterministic ids (`i{importId8}_{ref}`, names reused), resolve people (person ids; `phoneE164` only hashed to a phoneKey lookup, never stored), optional Members with `via: 'import'` (no push), reserve numbers once (`numberStart` on the job), tasks `imp_{importId}_{row}` parents first in batches (existing ones skipped), `origin: 'import'`, History `task_imported {fileName, importRef, importId}`, relations (one side), Inbox `import_assigned` (one per assignee, `taskCount`) and `import_done`, project History `tasks_imported`, upload deleted. Errors a retry can't fix → `stopped` + Inbox `import_stopped`; after 3 attempts too. "Try again" = owner sets `stopped → queued`.
- Job fields: `state, fileName, projectId, projectName, total, written, skipped, problems, createdAt, updatedAt` (client) + `attempts, runEventId, numberStart, stopCode, startedAt, finishedAt` (server).

### Export (E79)

- **Selected tasks (KD-64):** `scope: 'tasks'` with `tasks: TaskSource[]`, any number, of any projects. Allowed for each task `taskAccess` lets the caller see (so also with one task only, or through `inheritedIds`); one that can't be seen, is deleted, moved, or is a Linked task refuses the whole call with `no_access` and counts nothing. The file holds exactly those tasks, without rules; someone outside the project gets no project description (as `projectCards`).
- Callable `exportData(ExportRequest {scope project|all|tasks, projectId?, tasks?, format csv|json, includeArchived, includeActivity, retryExportId?, timeZone?})` → `ExportResult {exportId, fileName, path, size, url|null, expiresAtMs, countToday, reused}`. Members of any role; live tasks only (no Linked tasks, tombstones, deleted); rules only for the Owner. CSV columns `EXPORT_CSV_COLUMNS` + one per field, BOM, formula guard; "everything" CSV = zip of per-project CSVs; JSON = `KaryavaliExport` (person ids + profile names, no phone numbers). File `exports/{pid}/{exportId}.{csv|json|zip}` (owner may read it), record `people/{pid}/exports/{exportId}` (owner reads), count `people/{pid}.exportCount {date, n}` (10/day, counted when ready). Errors `failed-precondition` `details.code` `daily_limit | not_member | expired | no_access`.

### Templates (E80)

- Built-ins `BUILT_IN_TEMPLATES` (home, trip, event, software). Saved: `people/{pid}/templates/{id}` = `TemplateDoc {name 1–40, icon, color, columns, tags, fieldDefs, rules [{…, needsPerson}], defaultCompletionMode, starterTasks ≤ 50, createdAt, updatedAt}`, owner only (rules validate sizes). `buildTemplateFromProject` strips people (rules that named someone → `needsPerson`) and drops rules that already point at something deleted.
- Using one: `planProjectFromTemplate` → project + owner member (batch 1), rule docs (person-naming ones `paused/needs_person`) and starter tasks (`origin: 'template'`, History `created_from_template`) (batch 2). Online: callables `createProjectFromTemplate` (project History `project_from_template`) and `saveProjectAsTemplate` (Owner only; `name_taken`, `limit`, `not_owner`).

### Other

- Inbox types `rule_paused`, `import_assigned`, `import_done`, `import_stopped` (Inbox only); `InboxMeta` gains `ruleName, ruleId, pausedCode, pausedLabel, importId, fileName, written, total, skipped`.
- Repeats (coordinator request): the next task's short number is reserved when it is made, and `recurrence_spawned.meta.nextShortId` names it (with `dueAtMs/dueHasTime/dueDate`).
- `MEMBER_VIA` gains `import`.
- Index added: `tasks` `columnId` ASC, `order` DESC (import appends after the last task of a status).

## WhatsApp templates (F-4d ix, D11, 2026-12-13)

Personal; never shared with project members. Contracts in `packages/shared/src/shareTemplates.ts`.

| Path | Fields | Limits |
|---|---|---|
| `people/{pid}/shareTemplates/{id}` | `{name, body, copiedFrom (built-in or own id, or null), createdAt, updatedAt}` | 20 per person (app); name 1–40, body 1–1,000 (rules) |
| `people/{pid}/shareTemplateUses/{useId}` | `{scope: global\|project\|status\|task, projectId, statusId (column id), taskId, templateId, updatedAt}` | One doc per place; id is `global`, `project~P`, `status~P~S` or `task~P~T` (rules check it matches) |

- Built-ins (`builtin_detailed`, `builtin_short`, `builtin_reminder`) exist only in code; the rules refuse `builtin_*` ids. The first is used when nothing is set.
- Which template a share uses: task > status > project > global > Detailed (`resolveShareTemplate`). A use whose template was deleted is skipped; deleting a template also deletes its uses (one batch).
- Body variables: `{name}` (recipient), `{title}`, `{id}`, `{status}`, `{project}`, `{due}`, `{priority}`, `{assignees}` (others), `{checklist}` ("2 of 5 done"), `{subtasks}` (titles of the open direct subtasks, KD-98; an app from before it sends the name as written), `{blockedBy}`, `{notes}` (120-character excerpt), `{link}` (open/install line). `renderShareTemplate`: a line, or a " · " part, whose variables are all empty is left out; unknown `{names}` stay as written; `{{` `}}` give literal braces; values are inserted once (not re-expanded).

## Delete account (KD-36, 2026-12-22)

Callable `deleteAccount` (asia-south1, `functions/src/handlers/account.ts`, service `functions/src/account/service.ts`, contract and plan `packages/shared/src/account.ts`). `{ preview: true }` returns `DeleteAccountPlan {deleteProjects, handOver[{…, toPersonId}], leaveProjects, assignedTaskCount}`; `{ confirm: 'DELETE' }` carries it out and returns the plan with counts. Every step can run again; the Auth user is deleted only when all steps succeeded (else `internal` with `details.code: 'partial'`, people/{pid} kept so the app still works).

| Step | What |
|---|---|
| Plan | Projects with `memberIds` containing the pid (plus `personal_<pid>`); member docs give the successor (`successorOf`: active Member with the earliest `addedAt`, else active Viewer). No other active member → deleted |
| Hand over | Transaction: `ownerId`, the successor's role `owner`, their own member doc deleted; project History `owner_transferred` (`meta.reason: account_deleted`) and `member_left`, ids `account_owner_<pid>` / `account_left_<pid>` |
| Leave | Member doc deleted, History `member_left` (`account_left_<pid>`), Owner told (`member_left`) |
| Unassign | Live tasks (collection group `assigneeIds` CONTAINS + `deletedAt == null`) outside deleted projects: pid out of `assigneeIds`, `responsibleIds` recomputed, `completion.doneBy.<pid>` removed, `lastModifiedBy: pid`, `serverWrite {kind: bulk, id: account_deleted_<pid>, reason: account_deleted}` → History "unassigned themselves", no rules (`bulk`), no notifications (`accountDeletionWrite` in notify/plan) |
| Groups | Other people's `people/*/groups` with the pid in `memberPersonIds` (collection-group CONTAINS field override) |
| Delete projects | `deletingAt` set on the project; Storage `attachments/<projectId>/`; `recursiveDelete`; `projectCards/<id>`; inverse Relations on other projects' tasks hard-deleted + blockers recomputed; Linked tasks elsewhere frozen (`refreshMirrorsOfProject` with no source); originals of its own Linked tasks recounted. Triggers skip History for hard deletes in a project that is gone or has `deletingAt` (onTaskWrite, onAttachmentWrite (files still go), onTimeLogWrite, rule writes), so nothing is left under the deleted path |
| Person | Storage `avatars/<pid>/`, `imports/<pid>/`, `exports/<pid>/`; `recursiveDelete(people/<pid>)` (contacts, phoneContacts, pins, deletedComments, inbox, devices, prefs, savedFilters, templates, imports, exports, shareTemplates, shareTemplateUses, groups, nudges, projectNudges); `peoplePublic/<pid>`; `phoneKeys` entries (stored key and the HMAC of the token's number) that point to the pid |
| Auth | `deleteUser(uid)` (missing user is fine) |

Kept: tasks, comments, reactions, attachments, time logs and History they wrote in projects that stay (their pid resolves to "Someone"); `creatorId` (so `responsibleIds` of their unassigned tasks there still holds the pid; harmless); dormant people they created for others' numbers. RTDB presence entries go with the connection (onDisconnect) and `taskAccess` lists follow the task and member triggers. Clients can't delete any of it themselves (rules test `firestore.account.rules.test.ts`).

## Queries and indexes

| Screen | Query |
|---|---|
| My projects | `projects where memberIds array-contains pid` |
| Board | `tasks (in project) where archived == false, order by columnId, order` |
| Subtasks | `tasks where parentId == X` |
| My Tasks | collection group `tasks where assigneeIds array-contains pid and statusCategory != done` |
| Search | client-side over cached tasks for M1; add Algolia/Typesense or a Function-built index only if needed (open) |
| Calendar | `tasks where dueAt in range` |
| Inbox | `inbox order by createdAt desc` |
| Due reminders | scheduled Function every 15 min: collection group `tasks` live, not done, `dueAt` in a window; per person `remindedFor` (M2b) |

## Bulk changes (KD-48, slices 2 to 8, KD-57 to KD-63)

- `tasks.bulkId` (optional string): the last bulk change that wrote the task. Bookkeeping: no History entry; Move and Make a copy do not carry it over. Allowed for everyone who may make the change itself.
- `onTaskWrite` treats a write as bulk only when `bulkId` changed in it and `people/{lastModifiedBy}/bulkChanges/{bulkId}` exists. It then stores the planned notifications as a part instead of sending them. History, subtask counts, repeats and rules run as for a single change.
- **Server jobs (KD-62).** `startBulkJob` writes the job; `onBulkJobRun` does its tasks one by one, for 4 minutes per run, then creates the next run. One run at a time holds a lease of 10 minutes (longer than a function can live). `next` moves on in the same write as the count, so a run that stopped goes on at the task it was at. A task is tried 3 times, then what it left behind is taken back (`undoMove`) and it is listed in `failures`. An action adds `check`, `run` and `undo` (`functions/src/jobs/work.ts`).
- **Copies and Linked tasks by a job (KD-63).** Rights are read again for each task: seeing it is enough, and Owner or Member of the target. The ID of a copy is a hash of person, job and original, so a second try finds its own work and nothing is copied twice; a copy and its subtasks are written in one transaction with their numbers (400 tasks at most, then the next), so `onTaskWrite` has none to give out. `serverOrigin: 'copy_job'` (server only, like `'recurrence'`) keeps `onTaskWrite` from telling assignees: the job does, one row per person. History, Clones, `inheritedIds` and rules run as for a single copy. A Linked task carries the job's ID in `bulkId`, which tells a second try from "already there".
- **A move can stop at any point and go on (KD-62).** The task is copied with everything in it, then the old documents become tombstones in one transaction. Until then the task is in its old project; from then on only in the new one. Linked tasks, pins and deleting the old subcollections come after that. A second try reuses the new ID and the time of the first, so History gets one entry.
- When as many parts as `expected` are in, or nothing new came for 15 minutes (existing schedule), one function takes a lease on the change and sends one Inbox row and at most one push per person. Row ids come from the change, so a retry sends nothing twice.
- Inbox types `status_moved_tasks` and `completed_tasks` (category `status`), `assigned_tasks` (category `assignments`), `unassigned_tasks` and `unassigned_self_tasks` (Inbox only); none is mergeable. `meta.mixed` on `unassigned_tasks`: the actor took this person off some tasks and themselves off others. A person with one task in the change gets the ordinary single type.
- Who and what is allowed: `planBulk()` in `packages/shared/src/bulk.ts`, used by the bar and by the check after a refusal. The app writes groups of 100 per project.
- Actions: `status`, `complete`, `reopen`, `archive`, `unarchive`, `delete`, `restore`, `assign`, `unassign`, `unassign_me`, `due`, `priority`, `tags`. Archive to Restore, `due`, `priority` and `tags` notify nobody, but their parts are still counted. A task whose ancestor is in the same delete or restore is not written: `onTaskWrite` marks it `deletedWith` and brings it back with the ancestor.
- `assign` and `unassign` write `assigneeIds` and `responsibleIds` with `arrayUnion` / `arrayRemove`, so an assignee added meanwhile (or while this phone was offline) stays. `responsibleIds` is written whole only when the creator stops or starts being responsible; `onTaskWrite` repairs it if that was out of date. `unassign_me` writes the same patch as for one task. At most 10 people per task, as in the People picker (the security rules accept 50): a task that would have more is skipped.
- `due` writes `dueAt`, `dueHasTime` and `dueDate` (repeating tasks are skipped, KD-86). New dates are worked out per task on the phone, in its time zone: a new day without a time, and moving by days, keep the time a task has. `tags` uses `arrayUnion` or `arrayRemove`; a change that adds and removes at once writes the whole list, because Firestore can't do both to one field in one write.
- Pin and Unpin for several tasks are plain writes to `people/{pid}/pins`, 100 per batch, with no bulk change record.

## Security rules (summary)

| Resource | Read | Write |
|---|---|---|
| `people` | no | Functions only |
| `peoplePublic` | signed in | Functions only |
| `projects` | pid in `memberIds` | owner edits settings; members per role |
| `members` | project members | owner creates and changes roles; leave/remove/transfer via callables (M2) |
| `tasks` | project member, or pid in `assigneeIds` | role `member`/`owner` (viewer read-only); `lastModifiedBy == pid` |
| `comments` | as parent task | owners, members and the task's assignees create and react; author edits/deletes own (M2) |
| `audit` | as parent task | **none** (Functions only) |
| `inbox`, `devices`, `prefs`, `savedFilters`, `pins`, `groups` | owner | owner |

**The limit of 1,000 expressions.** The emulator counts them per written document, also in a save of 100 (KD-48 batches). Every call, operator, literal and `.` counts, and a refusal for this reason looks like any other. So the task rules read a field once (`let`), check the role before anything else for editors, and check the changed fields before the whole task for assignees. Room left on the fullest task (50 people, both days, a weekly repeat that ends after some times), measured 2026-12-25: a Member's change about 170 to 200, an assignee's status or completion about 150 to 170, creating a task about 90, a copy about 60, one from a template about 45. Measure again when adding to them; `firestore.inherited.rules.test.ts` ("limits") fails when a write goes over. Owners and Members: the repeat, the longest check, is only looked at when it changes (KD-91). With the approver (KD-94) and the photo (KD-91, `firestore.photo.rules.test.ts`) all of these still fit, also 100 at once and creating straight in Done (`firestore.approver.rules.test.ts`, "limits"); a copy below another task would not, and the app never makes one.

## Cloud Functions

| Function | Trigger | Does |
|---|---|---|
| beforeUserCreated | auth | claim dormant person, set `pid` claim |
| matchContacts, ensureDormantPerson, reassignPerson | callable | contacts, dormant people, number change |
| onTaskWrite | Firestore | audit entries, short ID assignment, openBlockerCount, snapshot fan-out to mirrors, notifications |
| onCommentWrite | Firestore | audit, @mention and recipient notifications |
| onMemberWrite | Firestore | keep `memberIds` in sync, activate pending, freeze mirrors on access loss |
| sendDueReminders | schedule | push before due date |
| sendDigest | schedule | daily digest |
| recurrence | schedule + on completion | next instance of a recurring task |
| runAutomation | Firestore | project rules (M4) |

### Events are tried again (KD-48)

`onTaskWrite`, `onInboxWrite`, `onRelationWrite`, `onAttachmentWrite`, `onCommentWrite`, `onMemberWrite`, `onProjectWrite` and `onTimeLogWrite` have `retry: true`: an event whose function fails, crashes or gets no instance is delivered again, with waits of 10 seconds up to 10 minutes. `functions/src/lib/events.ts` ends events older than an hour and errors that cannot pass (a wrong request, a bug), both with an error in the log. So these handlers must give the same result when an event comes **twice** or **late**:

| What | How |
|---|---|
| History | Entry ids are made of the event id and only ever created, so an entry keeps its first time. A description joined to an earlier entry leaves the event id there (`joinedEvents`) |
| Inbox | One row per person and event, also after that row was read (`eventIds`). A push is sent at most once: if the function stops between the row and the push, the row is there without a push |
| Bulk change | A part per task. If sending fails, the same round is sent again: who has their row gets no second one |
| The task's own derived fields | Written only on the version the event is about; if the task changed since, worked out again from the task as it is now |
| Delete and restore of subtasks, presence access, Relations, Linked tasks | Follow the documents as they are now, never the event's older copy |
| Totals (subtasks, open blockers, unread, people on the project card, time spent) | Counted again after writing, until nothing changes |
| Next repeat | One per series and index; a second run writes what is missing (History, Linked tasks). Without a due date (KD-86) the 15-minute job makes it; the latest time the task was finished counts, whatever order the events come in |
| Rules | One run record per event, rule and task, kept for a day |
| Comments | A comment deleted since is sent to no one; the text and the mentions are those it has now |
| People of a project | Someone who left since is not told, not made active and not let in again; a rule naming someone who is back stays on |
| Project settings | A Status, tag, field or option that is back since is left alone; tasks go to a Status that still exists; presence lists and Linked tasks take the project as it is now |

Where a step changes something and tells someone, it tells first: the row is written once per event, and a repeated event still finds the change to do. When the project is gone or being deleted, an event writes nothing.

A step that fails does not stop the others; the event fails at the end. A new step in one of these handlers needs a test in `functions/test/integration/repeated-events.test.ts` (tasks, Relations) or `repeated-events-settings.test.ts` (the rest).

**Short numbers.** All of a project's numbers come from `nextNumber`. Tasks that wait in one instance are numbered together, up to 200 in one transaction (`assignTaskNumber`).

## Notification recipients (decided)

Assignees, creator, @mentioned people, people who have commented, and the people on a mirrored task's source. No follow button.

## Open points

Resolved 2026-11-29:

1. **Mirror privacy:** accepted. The snapshot is visible to the holder's whole project. Mirroring shows a one-time warning: "Everyone in this project will see this task's title and status."
2. **Search:** on-device only, over locally cached tasks. Revisit only if it hurts.
3. **Short IDs offline:** a card shows a "pending" tag until sync assigns the number.
4. **Retention:** audit entries and soft-deleted tasks are both kept forever.
6. **Name:** Karyavali (bundle id `com.karyavali.app`, Firebase project `karyavali`, to be confirmed when created). **Licence:** MIT.

Still open:

5. **Cost estimate:** reads per board open, audit writes per edit, Functions invocations, SMS OTP price; to be written in `architecture/costs.md`.
7. **Storage growth:** keeping everything forever means audit and deleted data grow without bound; revisit if the cost estimate shows it matters.

