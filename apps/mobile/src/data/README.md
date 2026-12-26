# `src/data` — data layer (M1)

Firestore reads and writes shared by every feature. Import from `@/data`. Owner: mobile-board.
Built on the backend's contracts in `@karyavali/shared` (`contracts.ts` builders, `queries.ts`
`TASK_QUERIES`, `validation.ts`, `history.ts`).

## Rules

- **Live and offline-first.** Every read hook is an `onSnapshot` listener with
  `includeMetadataChanges`, so cached data shows at once and a local write appears immediately with
  `pending: true` ("Pending" chip) until the server acknowledges it.
- **Never await a write in UI.** Mutations return synchronously (new ids included, generated on the
  phone). `commit()` queues the write, counts it in `usePendingWrites` (sign-out guard) and records a
  rejection in `useWriteErrors` (P1 sync row, T3 "Couldn't save your changes.").
- **Shared builders only.** Documents and patches come from `@karyavali/shared` with
  `now = serverTimestamp()`. Create = `setDoc` on a client id; every later change = `updateDoc`.
  Every write carries `lastModifiedBy = pid` and `updatedAt`.
- **Server follow-ups are not repeated on the phone:** deleting a Status writes only the project patch
  (`columnMoves`; a Function moves the tasks), deleting a tag only the project patch (a Function
  strips it), soft delete only the task (a Function cascades to subtasks).
- **Validate before calling.** Builders throw `ContractError` on invalid input; screens use the shared
  validators (`validateProjectName`, `validateProjectKey`, `validateTaskTitle`, `canDeleteColumn`, …).
- **Dates in the API are epoch millis**; mutations convert to Timestamps. Read models keep the
  Firestore Timestamp (`millis(ts)`; null while a serverTimestamp is pending).

## View models (`types.ts`)

| Type | Shape |
| --- | --- |
| `ProjectDoc` | `Project` + `id`, `personal`, `pending`, `fromCache`; `columns` sorted in board order |
| `TaskDoc` | `Task` + `id`, `projectId`, `pending`, `fromCache` (defaults filled: `priority` null, `tagIds` [], `checklist` [], `deletedAt` null…) |
| `HistoryEvent` | `AuditEvent` + `id` |
| `Pin` | `PinDoc` + `id` at `people/{pid}/pins/{pinId}` (id from shared `pinId`) |
| `ListState<T>` | `{ data: T[], loading, error }` |
| `DocState<T>` | `{ data: T \| null, loading, missing, error }` (a doc not in the cache stays `loading` until the server answers) |

## Read hooks (`queries.ts`)

| Hook | Query | Notes |
| --- | --- | --- |
| `useAllProjects()` | `projects where memberIds array-contains pid` | archived included |
| `useProjects()` | same | open only; Personal first, then most recently updated (J1) |
| `useArchivedProjects()` | same | J11 |
| `useProject(projectId)` | `projects/{id}` | |
| `useBoardTasks(projectId)` | `TASK_QUERIES.board` | live tasks incl. subtasks; views show `parentId == null` as cards |
| `useArchivedTasks(projectId)` | `TASK_QUERIES.archived` | J9 |
| `useDeletedTasks(projectId)` | `TASK_QUERIES.deleted` | J10; cascade-deleted subtasks have `deletedWith` |
| `useTask(projectId, taskId)` | `projects/{p}/tasks/{t}` | deleted tasks are returned (check `deletedAt`) |
| `useSubtasks(projectId, parentId)` | `TASK_QUERIES.subtasks` | not deleted; archived included |
| `useMyOpenTasks()` / `useMyDoneTasks(max = 50)` | `TASK_QUERIES.myTasksOpen` / `myTasksDone` | collection group; each task has `projectId` |
| `useMyTasks()` | both merged | |
| `useTaskHistory(projectId, taskId)` | `audit order by at desc` | newest first |
| `usePins()` / `usePinLookup()` | `people/{pid}/pins` | lookup: `projects: Set<projectId>`, `tasks: Set<"p/t">` |
| `useSearchCorpus()` | my projects + per project board and archived queries | on-device Search (X1); no deleted tasks |
| `buildTaskQuery(name, { projectId?, param?, max? })` | any `TASK_QUERIES` shape | for one-off listeners |

## Mutations (`mutations.ts`)

| Function | Shared builder |
| --- | --- |
| `createProject({ name, key, description?, color?, avatar?, keysInUse? }) → projectId` | `buildNewProject` (project + owner member, one batch) |
| `updateProject(projectId, ProjectSettingsChanges)` | `updateProjectSettings` |
| `archiveProject(id)`, `unarchiveProject(id)` | `setProjectArchived` |
| `addColumn(project, { name, category }, afterId?) → columnId` | `addColumn` |
| `updateColumn(project, columnId, { name?, category? })` | `updateColumn` |
| `moveColumn(project, columnId, 'left' \| 'right')` | `moveColumn` |
| `deleteColumn(project, columnId, moveToColumnId)` | `deleteColumn` (+ shared `defaultMoveTarget`) |
| `createTag(project, { name, color }) → tagId`, `updateTag(project, tagId, tag)`, `deleteTag(project, tagId)` | `upsertTag`, `deleteTag` |
| `createTask({ project, title, columnId, order, description?, priority?, tagIds?, dueAt?, dueHasTime?, startAt?, startHasTime?, assigneeIds?, completionMode?, parent? }) → taskId` | `buildNewTask` |
| `createSubtask(project, parent, title, siblings?) → taskId` | `buildNewTask` with parent |
| `updateTask(projectId, taskId, { title?, description?, priority?, tagIds?, dueAt?, dueHasTime?, startAt?, startHasTime?, completionMode? })` | `editTask` |
| `setTaskParent(projectId, taskId, parent \| null)` | `setTaskParent` |
| `moveTask(project, task, columnId, order, onlyOwnCompletion?)` | `moveTask` / `reorderTask` (same column) |
| `setStatus(project, task, columnId, targetTasks?, onlyOwnCompletion?)` | `moveTask`, appended |
| `toggleComplete(project, task, targetTasks?, onlyOwnCompletion?)` | `completeTask` / `reopenTask` |
| `archiveTask`, `unarchiveTask`, `archiveTasks(projectId, ids)` | `setTaskArchived` |
| `softDeleteTask(projectId, taskId)`, `restoreTask(projectId, taskId)` | `softDeleteTask`, `restoreTask` |
| `addChecklistItem(task, text, index?) → itemId`, `toggleChecklistItem`, `editChecklistItem`, `removeChecklistItem`, `moveChecklistItem(task, itemId, toIndex)` | checklist builders |
| `pinProject(projectId, pins)`, `unpinProject`, `pinTask(projectId, taskId, pins)`, `unpinTask`, `reorderPin` | `buildPin`, `pinId` |
| `newId(collectionPath)`, `shortId()`, `ts(ms)` | helpers |

## Pure helpers (unit-tested)

- `board.ts`: `BoardFilters` + `DEFAULT_FILTERS`, `matchesFilters`, `countActiveFilters`, `isFiltered`,
  `sortTasks`, `PRIORITY_RANK`, `groupByColumn` (Board view / List by status), `groupForList`
  (List by priority / due / tag / none), `orderAtIndex` / `orderAtEnd` (fractional keys via shared
  `keyBetween`), `sanitiseKey`. Status rules and key derivation come from shared (`firstColumnOf`,
  `canDeleteColumn`, `canChangeColumnCategory`, `defaultMoveTarget`, `deriveProjectKey`).
- `dates.ts`: `startOfDay`, `dayOffset`, `isOverdue`, `isDueToday`, `formatDueDate` (§16.1 rules).
- `mappers.ts`: `toProjectDoc`, `toTaskDoc`, `toHistoryEvent`, `toPin`, `millis`, `projectIdFromTaskPath`.
- `write.ts`: `commit`, `useWriteErrors`, `useTaskWriteErrors(taskId)`.

## Routes

- Project screen: `/project/[projectId]` (inside the Projects tab, tab bar visible).
- Task detail (mobile-task): `/project/[projectId]/task/[taskId]` (on the app stack, tab bar hidden).

## M2a members (`members.ts`, `member-ops.ts`, `people.ts`; owner: mobile-people)

| Hook / function | Notes |
| --- | --- |
| `useMembers(projectId)`, `useMyMembership(projectId)`, `useProjectRole(project)` | role + shared `projectPermissions` (live, E41) |
| `useProjectCard(id)`, `useProjectCards()` | `projectCards` (task-only access, E13) |
| `useProjectHistory(projectId, max?)` | `projects/{p}/audit`, newest first (J12, J13) |
| `addMembers(projectId, people, role)`, `setMemberRole(projectId, personId, role)` | Firestore writes, offline-first |
| `removeMember(projectId, personId, unassign)`, `leaveProject(projectId)` | callables via `runMemberCall`: pending offline, retried online, row error on refusal (`useMemberOps`) |
| `transferOwnership(projectId, toPersonId)` | callable, awaited, online only (A41) |
| `usePublicPeople(ids)` | `peoplePublic/{id}`, one ref-counted listener per person; names via `usePersonDirectory` (features/members) |

## M2a shared work (mobile-task: `collab.ts`, `collab-mutations.ts`, `collab-mappers.ts`)

| Hook / function | Notes |
| --- | --- |
| `useProjectAccess(projectId)` | `{ project, role, loading }` from live listeners (E41): members read the project and their member doc; others fall back to the project card. A refused project listener (removed while open) switches to task-only. |
| `useComments`, `useRelations`, `useOtherTask` | T3 comments (oldest first, deleted included), relation docs, and the other task of a relation (`retry: false`: unreadable = hidden row). |
| `useAssignedToMe`, `useSubtasksSharedWithMe` | Tasks assigned to me anywhere; all subtasks of a task, for people outside the project. |
| `useVisibleCorpus()` | Search / T12 corpus: my projects + tasks assigned to me elsewhere with their cards (`taskOnlyProjectIds`). |
| `setAssignees`, `unassignMe`, `setCompletionMode`, `markPartDone`, `markPartNotDone` | Shared `assignment.ts` builders. |
| `addComment`, `editComment`, `deleteComment`, `toggleReaction` | Shared `comments.ts`; a refused send has label `COMMENT_WRITE_LABEL`. |
| `addRelation`, `removeRelation` | Shared `relations.ts` (one side; the Function writes the inverse). |
| `isPermissionDenied(code)` | `useLiveDoc`/`useLiveQuery` now expose the error code while retrying with old data. |
