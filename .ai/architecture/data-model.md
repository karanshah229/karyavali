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
| theme, locale | string | profile prefs |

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
| creatorId | personId | |
| startAt, dueAt | timestamp? | |
| parentId | taskId? | null = top level |
| ancestorIds | taskId[] | for subtree queries; model allows any depth, UI shows 3 levels |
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
| `attachments/{id}` | uploaderId, storagePath, name, mime, size, createdAt | M2 |
| `timeLogs/{id}` | personId, minutes, note, loggedAt | M3 |
| `links/{id}` | type (`blocks`, `blocked_by`, `relates_to`, `clones`, `cloned_by`), otherProjectId, otherTaskId | M2 |
| `audit/{eventId}` | see below | M0 |

Links are written on both tasks by a Function so each side shows the other.

### Audit trail (`audit/{eventId}`)  (M0)

Append-only. Clients cannot write; Functions can. Fields: `at` (server time), `actorId`, `actorKind` (`user` \| `automation` \| `system`), `type` (`field_changed`, `status_moved`, `assignee_added`, `completed_by`, `link_added`, `comment_added`, `comment_edited`, `comment_deleted`, `attachment_added`, `moved_project`, `shared_whatsapp`, …), `field`, `old`, `new`, `meta`.

**Who made the change?** A Firestore trigger does not know the caller. So every client write sets `lastModifiedBy`, and security rules require `lastModifiedBy == request.auth.token.pid`. The trigger diffs before/after and logs `lastModifiedBy` as the actor. A modified client cannot lie about identity, because the rule rejects the write.

Why soft delete: a hard delete leaves the trigger with no `lastModifiedBy`. Deletes are `deletedAt` updates. Deleted tasks are kept forever (decided), hidden from the UI, and restorable by the owner.

Server time only (decided): offline edits appear at sync time.

### User-owned data  (`people/{personId}/...`)

| Path | Purpose | Milestone |
|---|---|---|
| `devices/{deviceId}` | FCM token, platform | M2 |
| `inbox/{id}` | type, taskRef, actorId, createdAt, readAt | M2 |
| `prefs/main` | notification toggles, digest time | M2 |
| `savedFilters/{id}` | name, query object | M2 |
| `pins/{id}` | pinned project or task | M1 |
| `groups/{id}` | name, memberPersonIds (G4) | M3 |

### Realtime Database (presence only)  (M3)

`/presence/{taskId}/{personId}: {at}` with `onDisconnect().remove()`.

## Contacts and matching  (M0)

- The address book **never leaves the device** as a list of names. Local contact names stay on the device only.
- To match contacts, the app sends E.164 numbers to a callable function over TLS. The function hashes them with a server secret (HMAC; plain hashes of phone numbers are easy to reverse), returns the matching `peoplePublic` records, and stores nothing about non-matches.
- Assigning an unregistered contact calls `ensureDormantPerson(phone)`, which creates or reuses a dormant person.
- Display name resolution on the device: local contact name, else profile name, else masked number (L2).

## Phone number change  (M2)

`reassignPerson(fromPersonId, toPersonId, scope)`, callable. If the old number belonged to a dormant person, the record is simply updated. Otherwise assignments and memberships created by the caller move to the other person (`scope: all_mine`) or stay (`keep_history`). Each move is written to the audit trail.

## Assignment gives task-only access  (M2, revised 2026-11-29)

Assigning someone not in `memberIds` does **not** make them a member. They get task-only access through `assigneeIds`/`responsibleIds`: read the task, change status and their own completion, tick the checklist, comment. An explicit "Also add to project" adds them as `member` (`via: assignment`, pending for dormant people). Audited either way.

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
- Restore is owner-only; archived tasks and archived projects are read-only in the rules. Project key is 2–5 characters.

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
| Due reminders | scheduled Function every 15 min: `tasks where dueAt in window and remindedAt == null` (collection group) |

## Security rules (summary)

| Resource | Read | Write |
|---|---|---|
| `people` | no | Functions only |
| `peoplePublic` | signed in | Functions only |
| `projects` | pid in `memberIds` | owner edits settings; members per role |
| `members` | project members | owner (roles, remove); self (leave) |
| `tasks` | project member, or pid in `assigneeIds` | role `member`/`owner` (viewer read-only); `lastModifiedBy == pid` |
| `comments` | as parent task | author edit/delete own; members create |
| `audit` | as parent task | **none** (Functions only) |
| `inbox`, `devices`, `prefs`, `savedFilters`, `pins`, `groups` | owner | owner |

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

