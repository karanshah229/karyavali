# KD-48 · Bulk actions on tasks

**Task:** KD-48 · **Status:** In review · **Started:** 2026-12-24 · **PR:** [#30](https://github.com/karanshah229/karyavali/pull/30) · **Approved:**

Select many tasks, then change them all at once. The selection bar takes the place of the search, filter and sort
row; filters stay on. All 16 actions from [features/bulk-actions.md](../features/bulk-actions.md) are covered, in
8 slices.

## 1. Problem

Every task action works on one task at a time. Moving 20 tasks to Done, or giving 10 tasks to someone else, means
opening or long-pressing each one. The only exceptions are "Archive all done tasks" on a Done column and "Mark all
as read" in the Inbox. The people assigned would also get one notification per task.

The owner's brief on KD-48: "Come up with a list of bulk actions that can be performed on tickets. Eg: Delete,
archive, move, nudge, etc." The owner has since chosen all 16 actions, a limit of 100 tasks, and equal rights for
everyone who can edit.

## 2. Goals and non-goals

Goals:
- Select up to 100 tasks in List, Board, Table, Swimlanes, My Tasks and Search, on phone and web.
- Run any of the 16 actions on the selection.
- Send each person one notification for the whole change, not one per task.
- Keep one History entry per task, as today.
- Let Owners **and Members** restore deleted tasks, one at a time or many.

Non-goals (not built under this RFC):
- Undo after a bulk change (K9 is OUT) and keyboard shortcuts (K5 is OUT).
- A checkbox on hover on web. The owner dropped it.
- Selecting in Calendar, where a long-press already drags the date.
- Bulk changes to Relations, subtasks, custom fields or who completes a task; one WhatsApp message for many tasks.

Inventory rows touched on approval: J8 Bulk edit (OUT → IN), J10 Deleted tasks (who can restore). Neither file is
changed by this PR.

## 3. What the user sees

Mockups: [mockups.html](KD-48-bulk-actions/mockups.html) (open it in a browser). Names and tasks are made up.

![Phone, light: normal, menu, selecting, More](KD-48-bulk-actions/phone-light.png)
![Phone, dark: List and Board](KD-48-bulk-actions/phone-dark.png)
![Narrow phone and 200% text](KD-48-bulk-actions/phone-tight.png)
![Web, light: List](KD-48-bulk-actions/web-light.png)
![Web, dark: Table](KD-48-bulk-actions/web-dark.png)

### Starting and stopping

| Way in | What happens |
|---|---|
| **Select** button, last in the search, filter and sort row (icon on phone, icon and word on wide web) | Selecting starts with nothing ticked |
| **Select** in the task's long-press or right-click menu, after "Open" | Selecting starts with that task ticked |

Table, My Tasks and Search rows have no long-press menu today. Slice 1 gives them the same menu as List.

Selecting stops with **×**, with Back, or when an action has been done. Closing a sheet or a confirmation without
going ahead keeps the selection.

### While selecting

- A tap or click **anywhere on a row or card** ticks or unticks it. It never opens the task, and in Table it never
  opens a cell's picker.
- The completion circle becomes a round tick mark, so a task cannot be completed by accident. Phone Board cards,
  which have no circle, show the tick mark at the top right. Square boxes stay for Checklist only.
- Dragging, swiping and long-press are off. The "+" button is hidden. "Add task" rows stay in place, dimmed, so
  nothing jumps when selecting starts.
- Each group, Board column and Swimlanes cell offers **Select all**. "Select all {n}" for everything shown is in
  the bar on wide web and at the top of More on phone.
- Only tasks the filter shows can be selected. A selected task that stops matching, because someone else changed it,
  leaves the selection and the count goes down.
- Selecting a task does not select its subtasks. My Tasks and Search list subtasks, so there they can be ticked.
- At 100, another tick shows "You can change up to 100 tasks at once." Select all ticks the first 100 shown.

### The bar

The bar has the same place and height as the row it replaces: 48, or two lines at large text, where that row already
uses two lines. It shows × · "3 selected" · the filter line · actions · More.

**The filter stays visible.** Under the count, a filter icon and "Filtered · 5" (wide web: "Filtered · 5 of 24 tasks
shown"). With no filter, that line is left out. To change a filter, stop selecting first.

| Width | Buttons in the bar | Under More |
|---|---|---|
| Phone, about 390 and up | Complete, Change Status, Assign | the rest |
| Narrow phone (360) | Complete, Change Status | the rest |
| Text at 130% and above | Second line: Complete, Change Status, Assign | the rest |
| Wide web | With words: Complete, Change Status, Assign, Nudge, Archive | the rest |

The number of buttons follows the measured width, not the device type. Every icon button has a spoken label. If an
action is not allowed for the selection, the next one in the More order takes its place.

More, in order: Select all · Nudge, Assign, Unassign me, Due date, Priority, Tags, Pin · Move to project, Make a copy,
Show in another project, Export · Archive, Delete.

### Per screen

| Screen | Notes |
|---|---|
| List | The search row scrolls away today. While selecting, the bar stays fixed at the top |
| Table | Same as List. The bar stays above the column headings, and the tick mark sits in the frozen Task column |
| Board | The bar is already in a fixed place. Select all is in the column heading, in place of ⋯ |
| Swimlanes | As Board. Select all covers one Status inside one lane |
| My Tasks, Search | Fixed bar. The selection can cover several projects |
| Archived tasks, Deleted tasks | Their own Select, with one action: Restore |

### The 16 actions

"Editors" are the Owner and Members of the task's project. "Status people" are Editors plus anyone assigned to the
task, as today.

| # | Action | Who | Asks first | Offline | Notes |
|---|---|---|---|---|---|
| 1 | Change Status | Status people | no | yes | One project only |
| 2 | Complete / Reopen | Status people | no | yes | Reopen shows when all are done. When everyone has to complete a task, it marks only your part |
| 3 | Assign / Unassign people | Editors | no | yes | Add keeps the people already there |
| 4 | Unassign me | The assignee | yes | yes | You may lose sight of tasks you see only because they are yours |
| 5 | Due date | Editors | no | yes | Set, clear, or move by a number of days |
| 6 | Priority | Editors | no | yes | |
| 7 | Tags | Editors | no | yes | Add or remove. One project only |
| 8 | Pin / Unpin | Anyone who sees the task | no | yes | Your own pins |
| 9 | Archive / Unarchive | Editors | yes | yes | Linked tasks too |
| 10 | Restore | Editors | no | yes | In Archived tasks and Deleted tasks |
| 11 | Delete | Editors | yes | yes | Says how many subtasks go too |
| 12 | Nudge | Status people | no | no | One nudge per task per day, as today |
| 13 | Move to another project | Editors of both projects | yes | no | From one project at a time |
| 14 | Make a copy | Editors of the target | yes | yes | |
| 15 | Show in another project | Editors of the target | the existing privacy alert, once | yes | Linked tasks cannot be linked again |
| 16 | Export | Anyone who sees the task | no | no | CSV or JSON; counts as one of the 10 exports a day |

Actions that need a connection say "Connect to the internet to move tasks." and change nothing.

### When some tasks cannot be changed

1. An action is shown when **at least one** selected task allows it. Otherwise it is hidden, not greyed.
2. If some will be skipped, the user is told before anything changes, even for actions that do not normally ask:
   "Change 4 of 6 tasks? 2 are skipped: you can only view them."
3. Reasons, one line each: you can only view it, it is archived, it is a Linked task, it is in an archived project, it
   was nudged today.
4. Afterwards: "Changed 4 tasks · 2 skipped".

Change Status, Tags and Move need tasks from one project. With a mixed selection they are hidden, and a line at the
bottom of More says why.

### Confirmations

| Action | Title | Text |
|---|---|---|
| Archive | Archive 6 tasks? | They move to Archived tasks. You can restore them anytime. |
| Delete | Delete 6 tasks? | They and their 4 subtasks are removed for everyone. Owners and Members can restore them from Deleted tasks. |
| Move | Move 6 tasks to Garden? | Lists the matching Status for each current one, tags that will be dropped, and assignees who are not in Garden |
| Unassign me | Unassign yourself from 6 tasks? | Adds how many you will no longer see |

If a task and its subtask are both selected, Delete, Move and Copy act on the parent only and the subtask goes with
it. Deleting both separately would stop the subtask from coming back with its parent.

### Notifications

One Inbox row and at most one push per person: "Asha moved 6 tasks to Done". Tapping it opens a list of those tasks.
Someone with only one task in the change gets today's ordinary notification. Each person's notification settings apply
as today. Actions that notify nobody today still notify nobody.

## 4. Design

### How a bulk change runs

```mermaid
flowchart TD
  A[User picks an action] --> B[App checks each task with today's rights functions]
  B --> C[One batch per project: tasks with bulkId, plus one bulk change record]
  C --> D[onTaskWrite, once per task: History, subtasks, repeats, rules as today]
  D --> E[Notifications for this task are stored, not sent]
  E --> F{All tasks in?}
  F -- yes --> G[One Inbox row and push per person]
  F -- no, 15 minutes later --> G
```

### Data

- **`bulkId`** on a task (optional string): the last bulk change that wrote it. It is bookkeeping, so it makes no
  History entry. Move and Copy do not carry it over.
- **`people/{pid}/bulkChanges/{bulkId}`** (new): the action, how many tasks to expect (1 to 100) and the time. Written
  in the first batch of the change.
- **`…/bulkChanges/{bulkId}/parts/{taskId}`** (new, server only): the notifications planned for one task.
- **Move jobs** (new, server only to write): the task list, progress and result, in the same shape as import jobs.
- No migration. Old tasks and old app versions work without these fields. Records are deleted after 7 days.

### Security rules

- `ownerRestore()` becomes `editorRestore()`: `hasRole(projectId, ['owner'])` changes to `canEdit(projectId)`. This is
  the only change of rights. `projectPermissions` in `packages/shared` gives Members `restoreTasks` to match.
- `bulkId` joins the allowed keys for Editors, assignees, "Unassign me", Linked tasks and restore, as a short string.
- A person can create their own bulk change records, with checked fields. Nobody else can read them, and `parts` is
  closed to all clients.

Checked in the local emulator against today's rules, with only the restore line changed:

| One batch | Result |
|---|---|
| 100 Status changes, by a Member or by an assignee with task-only access | accepted |
| 100 archives, 100 restores by a Member, 100 pins | accepted |
| 100 edits of full repeating tasks (20 checklist items, custom fields, a parent) | accepted |
| Edit or restore by a Viewer | refused, as wanted |
| New copies or new Linked tasks | 8 accepted, 9 refused (limit of 1,000 rule expressions) |
| A copy and its subtask together | refused |

So edits use one batch per project. Copies and Linked tasks go in batches of 5, parents first and subtasks after.
`bulkId` and the bulk change record were **not** part of this check; slice 1 repeats it with them and keeps it as a
rules test.

### Functions

- **`onTaskWrite`** treats a write as bulk only when `bulkId` changed in that write and the record belongs to the person
  who wrote it. It then stores the planned notifications as a part instead of sending them. The part is keyed by task,
  so a retry does no harm.
- **Sending:** when all parts are in, one function claims the change in a transaction and sends one row per person.
  The existing 15-minute schedule sends whatever arrived if a part is missing. The usual case is a few seconds; the
  worst case is a delay of about 15 minutes.
- **Inbox types** follow KD-49's `nudged_tasks`: one "many tasks" type beside each single type that can occur, in the
  same push category.
- **Rules (J1)** run per task, after the change, as today. Notifications caused by a rule run join the same merge.
  Today a rule pauses at its 100th run in an hour, so one change of 100 tasks would pause it. A bulk change will count
  once (question 2).
- **Nudge** uses KD-49's `nudgeTasks()` (branch `kd49/nudge-everyone`, not merged). It works on one project at a time,
  so a selection across projects calls it per project and merges the rows. It must also pass its own event key: the
  default is one per project, person and day, so a second nudge that day would be dropped without a message.
- **Move** becomes a server job that runs today's move for each task and reports progress. A task that fails stays
  where it is and is named in the result.
- **Export** accepts a list of task ids and checks that the caller can see each one.

### App

- A `selection` store per screen (ids, start, tick, select all, leave), and a `BulkBar` in the place of
  `SearchFilterBar`.
- List and Table move the bar out of the scrolling header while selecting.
- `packages/shared` gets one function that takes the selected tasks and an action and returns "will change" and
  "skipped, with reason". The bar, sheets and functions all use it.
- Existing pickers (Status, People, date, Priority, Tags, project) are reused.
- Archived tasks shows Restore to Viewers today, and the rules then refuse it. Slice 2 hides it.
- Texts in all four languages, screen reader labels, and one tour step for Select.

### Corrections to the groundwork document

| It says | The code does |
|---|---|
| Copies are made on the server | The app writes copies itself, so they work offline. The server only adds the Clones relation |
| Move lets you map Statuses once | There is no mapping screen. Statuses are matched by type, and the move screen shows the result |
| The bar goes at the bottom; web shows a checkbox on hover | Replaced by the owner's design above |

## 5. Options considered

| Option | Why not |
|---|---|
| Action bar at the bottom, in place of the tabs | The owner wants it in the search row, where filters already are |
| Run every bulk change on the server | Loses offline use and the instant response that single edits have |
| Merge notifications by waiting a few seconds after each write | Slow functions would split one change into several pushes, and every ordinary notification would be delayed |
| One "changed 20 tasks" History entry | Each task must keep its own full History |
| Allow more than 100 tasks | 100 is tested in one batch; more would need several batches that can partly fail |

## 6. Open questions

1. On web, should Shift-click tick every row between the last ticked row and this one? It is a mouse gesture, not a
   keyboard shortcut. **Default: yes**, in List, Table, My Tasks and Search.
2. Should one bulk change count as one run towards the limit that pauses a rule at 100 runs an hour? **Default: yes.**
   Otherwise a single change of 100 tasks pauses the rule.
3. Can Viewers select tasks too, to Pin, Export or nudge and move the tasks assigned to them? **Default: yes**, with
   only the actions they are allowed.

## 7. Slices

In order of value. Every slice is also checked in light, dark and at 200% text, on the Pixel and in a browser, and has
its texts in all four languages.

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | Select, Change Status, Complete / Reopen (1, 2) | Selecting works on all six screens and the filter stays visible; a row tap never opens or completes a task; 100 tasks change in one go, also offline; each person gets one notification; a rule is not paused by one change (rules, function and app tests) | none | L |
| 2 | Archive, Delete, Restore (9, 10, 11) | A Member restores one and many deleted tasks and a Viewer cannot; subtasks come back with their parent (rules tests) | 1 | M |
| 3 | Assign, Unassign, Unassign me (3, 4) | A person given 6 tasks gets one notification; an assignee who cannot edit can leave their tasks | 1 | M |
| 4 | Due date, Priority, Tags, Pin (5, 6, 7, 8) | Moving by days keeps each task's own time; Tags is hidden for a mixed selection | 1 | M |
| 5 | Nudge (12) | One row per person across projects; a second selection the same day still sends for tasks not yet nudged | 1, KD-49 merged | S |
| 6 | Make a copy, Show in another project (14, 15) | 100 tasks with subtasks copy fully, also offline; the privacy alert shows once | 1 | M |
| 7 | Move to another project (13) | 100 tasks move with progress shown; closing the app does not stop it; a failed task stays put and is named | 1 | L |
| 8 | Export (16) | The file holds exactly the selected tasks; a task the caller cannot see is refused | 1 | S |

Release order inside a slice: rules and functions first, then the app, so older apps keep working.

## 8. Decisions

Settled by the owner before this RFC. They go to features/decisions-log.md on approval:

- Build all 16 actions.
- One change covers at most 100 tasks.
- Anyone who can edit can use bulk actions, including Restore. Owners and Members can restore deleted tasks, one or
  many. Rights that are wider today (Change Status by assignees, Pin, Unassign me) stay.
- The bar takes the place of the search, filter and sort row, and filters stay on. No checkbox on hover.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1–8 | Created on approval | To do | | |

## Changelog

- 2026-12-24 · Draft opened and sent for review.
