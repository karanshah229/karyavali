# KD-48 · Bulk actions on tasks

**Task:** KD-48 · **Status:** Approved · **Started:** 2026-12-24 · **PR:** [#30](https://github.com/karanshah229/karyavali/pull/30) · **Approved:** 2026-12-24

Select many tasks, then change them all at once. The selection bar takes the place of the search, filter and sort
row; filters stay on. All 16 actions from [features/bulk-actions.md](../features/bulk-actions.md) are covered, in
9 slices.

## 1. Problem

Every task action works on one task at a time. Moving 20 tasks to Done, or giving 10 tasks to someone else, means
opening or long-pressing each one. The only exceptions are "Archive all done tasks" on a Done column and "Mark all
as read" in the Inbox. The people assigned would also get one notification per task.

The owner's brief on KD-48: "Come up with a list of bulk actions that can be performed on tickets. Eg: Delete,
archive, move, nudge, etc." The owner has since chosen all 16 actions, no limits on how many tasks or rule runs, and
equal rights for everyone who can edit.

## 2. Goals and non-goals

Goals:
- Select any number of tasks in List, Board, Table, Swimlanes, My Tasks and Search, on phone and web.
- Run any of the 16 actions on the selection.
- Send each person one notification for the whole change, not one per task.
- Keep one History entry per task, as today.
- Let automation rules run as often as needed: the pause at 100 runs an hour goes away.
- Let Owners **and Members** restore deleted tasks, one at a time or many.

Non-goals (not built under this RFC):
- Undo after a bulk change (K9 is OUT; a wrong change is fixed with the opposite action or Restore) and keyboard
  shortcuts (K5 is OUT).
- A checkbox on hover on web. The owner dropped it.
- Selecting in Calendar, where a long-press already drags the date.
- Bulk changes to Relations, subtasks, custom fields or who completes a task; one WhatsApp message for many
  tasks (built later after all, KD-89: see the Changelog).

Inventory rows touched: J8 Bulk edit (OUT → IN) and J1 Automation rules (stays IN, no pause for running often). Who can
restore deleted tasks has no inventory row; it is in the decisions log and changes the Deleted tasks screen (J10 in the
ux-spec).

## 3. What the user sees

Mockups: [mockups.html](KD-48-bulk-actions/mockups.html) (open it in a browser). Names and tasks are made up.

![Phone, light: normal, holding a task, selecting, More](KD-48-bulk-actions/phone-light.png)
![Phone, dark: List and Board](KD-48-bulk-actions/phone-dark.png)
![Narrow phone and 200% text](KD-48-bulk-actions/phone-tight.png)
![Web, light: List](KD-48-bulk-actions/web-light.png)
![Web, dark: Table](KD-48-bulk-actions/web-dark.png)

### Starting and stopping

| Way in | Where | What happens |
|---|---|---|
| **Hold a task** (long-press) | Touch, on every screen size | Selecting starts with that task ticked |
| **Select** button in the search, filter and sort row | Wide layouts only: windows 600 or wider (desktop, tablet, a phone browser in landscape) | Selecting starts with nothing ticked |
| **Select** in the right-click menu, after "Open" | Mouse, or the keyboard's menu key | Selecting starts with that task ticked |
| **Select** as a screen reader action on each task | TalkBack, VoiceOver | Selecting starts with that task ticked |

Phones have no Select button. The phone app is locked to portrait today, so on phones landscape only happens in a browser.
Large text changes nothing here: holding a task works the same at 200%.

**What happens to the task menu.** Holding a task on a List row opens a menu today. On touch, the selection bar replaces
that menu. Nothing in it is lost: with **one** task ticked, More also has Open, Move up and Move down, and for a Linked task
Open original and "Remove from {project}". Archive, Pin and Delete take one more tap than today. With a mouse, right-click
still opens the full menu. This holds from the first release: until an action works on many tasks, it is in More when
one task is ticked and does what it does today.

**What happens to dragging.** On the Board, holding a card lifts it. Moving it drags, as today. Letting go without
moving opens the menu today; it will start selecting instead. Once selecting, dragging is off until you stop.

| Screen | Holding a task today | After this |
|---|---|---|
| List | Menu | Selects |
| Board, Swimlanes | Move: drag. Let go: menu | Move: drag. Let go: selects |
| Table, My Tasks, Search | Nothing | Selects. Right-click gets the same menu as List |
| Calendar | Move: sets the date. Let go: menu | No change |

Selecting stops with **×**, with Back, or when an action has been started. Closing a sheet or a confirmation without
going ahead keeps the selection.

### While selecting

- A tap or click **anywhere on a row or card** ticks or unticks it. It never opens the task, and in Table it never
  opens a cell's picker.
- The completion circle becomes a round tick mark, so a task cannot be completed by accident. Phone Board cards,
  which have no circle, show the tick mark at the top right. Square boxes stay for Checklist only.
- Dragging and swiping are off. Holding a task just ticks it. The "+" button is hidden. "Add task" rows
  stay in place, dimmed, so nothing jumps when selecting starts.
- Each group, Board column and Swimlanes cell offers **Select all**. "Select all {n}" for everything shown is in
  the bar on wide web and at the top of More on phone.
- Only tasks the filter shows can be selected. A selected task that stops matching, because someone else changed it,
  leaves the selection and the count goes down.
- Selecting a task does not select its subtasks. My Tasks and Search list subtasks, so there they can be ticked.
- There is no limit. Select all ticks everything the filter shows, including tasks further down the list.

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
| Archived tasks, Deleted tasks | Selecting starts the same way; the bar has one action, Restore |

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
| 14 | Make a copy | Editors of the target | yes | no | Copying one task from its own screen still works offline |
| 15 | Show in another project | Editors of the target | the existing privacy alert, once | no | Linked tasks cannot be linked again |
| 16 | Export | Anyone who sees the task | no | no | CSV or JSON; counts as one of the 10 exports a day |

Actions that need a connection say "Connect to the internet to move tasks." and change nothing.

### Large selections

There is no limit on size. Large selections work like this:

| | Edits (actions 1 to 11) | Move, Make a copy, Show in another project |
|---|---|---|
| Who does the work | The app, in groups of 100 tasks | The server, as a job |
| What you see | All tasks change on screen at once. Above 100 tasks a line says "Saving 300 of 1,240 tasks" | "Moving 40 of 250 tasks", then an Inbox row when it is done |
| Offline | Works; saved when you are back online | Needs a connection to start |
| App closed half way | The rest is saved the next time the app is open and online | The job carries on |
| Part of it fails | Finished groups stay changed. The app checks a refused group again and retries what is still allowed | Finished tasks stay done. The failed ones are named in the result |
| Message | "Changed 1,140 tasks. 100 couldn't be changed." with "Try again", which selects just those | "Moved 247 tasks. 3 couldn't be moved." |

A bulk change is therefore not all-or-nothing above 100 tasks, and there is no Undo. If the app is closed before a refused
group is reported, those tasks simply show their old values when it opens again.

### When some tasks cannot be changed

1. An action is shown when **at least one** selected task allows it. Otherwise it is hidden, not greyed.
2. If some will be skipped, the user is told before anything changes, even for actions that do not normally ask:
   "Change 4 of 6 tasks? 2 are skipped: you can only view them."
3. Reasons, one line each: you can only view it, it is archived, it is a Linked task, it is in an archived project, only
   other people have to complete it, it was nudged today. Tasks that are already as asked "need no change".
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

One Inbox row and at most one push per person: "Asha moved 6 tasks to Done". Tapping it opens a list of those tasks,
however many there are. Someone with only one task in the change gets today's ordinary notification. Each person's
notification settings apply as today, and actions that notify nobody today still notify nobody.

If the app loses its connection in the middle of a very large change, a person can get two: one for the first part and
one for the rest.

## 4. Design

### How a bulk change runs

```mermaid
flowchart TD
  A[User picks an action] --> B[App checks each task with today's rights functions]
  B --> C{Which action?}
  C -- edits --> D[App writes groups of 100, plus one bulk change record]
  C -- move, copy, linked tasks --> E[Server job works through the list]
  D --> F[onTaskWrite, once per task: History, subtasks, repeats, rules as today]
  E --> F
  F --> G[Notifications for this task are stored, not sent]
  G --> H{All tasks in?}
  H -- yes --> I[One Inbox row and push per person]
  H -- nothing new for 15 minutes --> I
```

### Data

- **`bulkId`** on a task (optional string): the last bulk change that wrote it. It is bookkeeping, so it makes no
  History entry. Move and Copy do not carry it over.
- **`people/{pid}/bulkChanges/{bulkId}`** (new): the action, how many tasks to expect (no upper limit) and the time. It is
  written just before the first group, as a write of its own, with the total for all groups. If a group is refused for
  good, the app lowers the number (to 0 if everything was refused).
- **`…/bulkChanges/{bulkId}/parts/{projectId}~{taskId}`** (new, server only): the notifications planned for one task.
- **`people/{pid}/bulkJobs/{jobId}`** (new): action, target, progress and result of a server job. The task ids sit in
  pages under it, because one Firestore document holds at most 1 MiB. The Inbox list of tasks is stored in pages for the
  same reason.
- No migration for tasks. Old tasks and old app versions work without these fields. Records are deleted after 7 days.

### Security rules

- `ownerRestore()` becomes `editorRestore()`: `hasRole(projectId, ['owner'])` changes to `canEdit(projectId)`. This is
  the only change of rights. `projectPermissions` in `packages/shared` gives Members `restoreTasks` to match.
- `bulkId` joins the allowed keys for Editors, assignees, "Unassign me", Linked tasks and restore, as a short string.
- A person can create their own bulk change records and jobs, with checked fields and a count of at least 1. They can
  lower the expected count, nothing else. Nobody else can read them, and `parts` is closed to all clients.

Checked in the local emulator against today's rules, with only the restore line changed:

| One batch | Result |
|---|---|
| 100 Status changes, by a Member or by an assignee with task-only access | accepted |
| 100 archives, 100 restores by a Member, 100 pins | accepted |
| 100 edits of full repeating tasks (20 checklist items, custom fields, a parent) | accepted |
| Edit or restore by a Viewer | refused, as wanted |
| New copies or new Linked tasks | 8 accepted, 9 refused (limit of 1,000 rule expressions) |
| A copy and its subtask together | refused |

So edits go in groups (batches) of 100 per project. That is the largest size tested, not a limit for the user. New copies
and Linked tasks hit the limit at 9, which is one reason they become server jobs; the server is not bound by these rules
and checks the rights itself. `bulkId` and the bulk change record were not part of this check; slice 2 repeated it with
them: 100 per group is accepted (`functions/test/rules/firestore.bulk.rules.test.ts`).

### Functions

- **`onTaskWrite`** treats a write as bulk only when `bulkId` changed in that write and the record belongs to the person
  who wrote it. It then stores the planned notifications as a part instead of sending them. The part is keyed by task,
  so a retry does no harm.
- **Sending:** when all parts are in, one function claims the change in a transaction and sends one row per person. The
  existing 15-minute schedule sends what has arrived when nothing new came in for 15 minutes. The usual case is a few
  seconds after the last group; the worst case is a delay of up to about 30 minutes.
- **Inbox types** follow KD-49's `nudged_tasks`: one "many tasks" type beside each single type that can occur, in the
  same push category.
- **Jobs** for Move, Make a copy and Show in another project share one runner. It works through one page of tasks per
  function call and then starts the next, so a long list cannot run out of time. Finished tasks are recorded, so a retry
  does not do them twice. Move reuses today's `moveTask`; copies reuse the shared `buildTaskCopy`, parents first.
- **Nudge** uses `nudgeSelectedTasks()`, which is on `main` since KD-49. Two changes: `NUDGE_TASKS_MAX` (100 ids per call)
  is removed and the call gets a longer time limit; and because it handles one project per call, the rows of a selection
  across projects are merged into one per person. One nudge per task per day stays, as it protects the people nudged.
- **Export** accepts a list of task ids and checks that the caller can see each one.

### Rules can run as often as needed

The pause at 100 runs an hour is removed, not just counted differently:

- **Removed:** `RULE_LIMITS.runawayRuns` and `runawayWindowMs`, `nextRunWindow`, `runWindow`, the pause step in
  `automation/service.ts`, and their tests. The ux-spec, data model and cost notes are updated.
- **Also removed: the write to the rule itself on every run** (`lastRunAt`; the app does not show it). Firestore advises
  about one write a second to a single document. With hundreds of runs at once these writes would get in each other's
  way, and a run that fails is not tried again.
- **Rules paused with `too_often` today** are switched back on by a script run once at release, like the KD-42 backfill.
  Rules the Owner had turned off stay off. The text "it ran too often" stays only so old History and Inbox rows can
  still be read.

**Can a rule loop without the pause?** From reading the code: no. Rules start only on a person's change, and a rule's own write
carries a stamp that marks it as a rule's. Bulk edits are a person's changes, so each task starts its rules once. A
repeated delivery of the same event finds its recent-run record and stops. Three small gaps should be closed in the same
slice, each with a test:

| Gap | Effect today | Fix |
|---|---|---|
| When a rule assigns someone to a task that was moved back out of Done with its done marks kept, the server completes it again. That follow-up write has no stamp and counts as a person's | Can start rules one more time. It ends by itself, because it needs a newly added person each round | Stamp the follow-up as the server's when a rule caused it |
| Two deliveries of one event at the same moment can both pass the recent-run check | The rule's change is written twice | Create the run record only if it does not exist, so the second one fails |
| Only the newest `RULE_LIMITS.keptRuns` run records are kept, and older ones are deleted right after each run. In a change of hundreds of tasks, the record that stops a repeated delivery can already be gone | The rule can run a second time on that task. It cannot loop, but it could overwrite a change made in between | Delete run records only once they are a day old, and keep the newest 50 of those, so the screen still shows them. Look for old ones at most once per rule in 10 minutes per server instance |

### What very large selections cost

Estimates from the prices and per-write counts in [costs.md](../architecture/costs.md), not measured. An edit is about 5 reads
and 5 writes per task; a matching rule adds about 11 more operations.

| Tasks in one change | Cost, no rules | Cost, one matching rule |
|---|---|---|
| 100 | under $0.01 | under $0.01 |
| 1,000 | about $0.01 | about $0.02 |
| 10,000 | about $0.10 | about $0.20 |

- **Money is not the problem; time is.** Every task still gets its own History entry and server run, so a change of
  thousands takes minutes to settle, and other people's changes can be slower meanwhile.
- **The phone** has to redraw and store every changed task at once. Slice 2 measures 1,000 tasks on the Pixel and records
  the time here.
- **Mistakes are bigger too.** The confirmation always shows the exact number, and Delete can be reversed with Restore.

### App

- A `selection` store per screen (ids, start, tick, select all, leave), and a `BulkBar` in the place of
  `SearchFilterBar`.
- List and Table move the bar out of the scrolling header while selecting.
- `packages/shared` gets one function that takes the selected tasks and an action and returns "will change" and
  "skipped, with reason". The bar, sheets and functions all use it.
- Touch and mouse are told apart by the pointer that caused the event, because `lib/web/aria.ts` treats a right-click as a
  long-press today.
- The existing phone tests that open a card's menu by holding it change with slice 2.
- Existing pickers (Status, People, date, Priority, Tags, project) are reused.
- Archived tasks shows Restore to Viewers today, and the rules then refuse it. Slice 3 hides it.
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
| Holding a task opens the menu, with Select at the top | One more tap every time, and not what people expect from other apps. The owner chose selecting straight away |
| A Select button on phones too | The owner does not want it there |
| A limit of 100 tasks | The owner wants no limit. The price is that a large change can partly fail |
| Edits as server jobs too | They would no longer work offline or show at once |
| Count a bulk change as one rule run | The owner wants no limit on runs at all |

## 6. Open questions

None left.

Answered:

- On phones, should holding a task start selecting straight away, with its menu moved into the bar and More? **Yes**
  ("Straight away. Other things look fine"). The price: Archive, Pin and Delete for a single task take one more tap.
- Limits on selected tasks and rule runs: **none** ("Remove all limits - any number of selections and runs is fine.").
- Can Viewers select? **Yes**, with only the actions they have access to.
- Shift-click on web ticks every row between the last ticked row and this one, in List, Table, My Tasks and Search. The
  owner raised no objection, so the default (yes) stands.

## 7. Slices

Slice 1 comes first because bulk changes would otherwise pause rules; the rest are in order of value. Every slice is
also checked in light, dark and at 200% text, on the Pixel and in a browser, and has its texts in all four languages.

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | No limit on rule runs | A rule runs 300 times in an hour and stays on; rules paused with "too often" are on again; all three gaps have a test (shared and function tests) | none | S |
| 2 | Select, Change Status, Complete / Reopen (1, 2) | Holding a task selects on every screen, and dragging on the Board still works; everything in today's task menu can still be reached on a phone; the Select button shows only on wide layouts; TalkBack can start selecting; the filter stays visible; 1,000 tasks change, also offline and after closing the app half way; a refused group is reported and can be tried again; each person gets one notification (rules, function and app tests) | 1 | L |
| 3 | Archive, Delete, Restore (9, 10, 11) | A Member restores one and many deleted tasks and a Viewer cannot; subtasks come back with their parent (rules tests) | 2 | M |
| 4 | Assign, Unassign, Unassign me (3, 4) | A person given 6 tasks gets one notification; an assignee who cannot edit can leave their tasks | 2 | M |
| 5 | Due date, Priority, Tags, Pin (5, 6, 7, 8) | Moving by days keeps each task's own time; Tags is hidden for a mixed selection | 2 | M |
| 6 | Nudge (12) | One row per person across projects; 250 tasks in one go; a second selection the same day still sends for tasks not yet nudged | 2 | S |
| 7 | Server jobs, Move to another project (13) | 250 tasks move with progress shown; closing the app does not stop it; a failed task stays put and is named | 2 | L |
| 8 | Make a copy, Show in another project (14, 15) | 250 tasks with subtasks copy fully; a retry makes no duplicates; the privacy alert shows once | 7 | M |
| 9 | Export (16) | The file holds exactly the selected tasks; a task the caller cannot see is refused | 2 | S |

Release order inside a slice: rules and functions first, then the app, so older apps keep working.

## 8. Decisions

Settled by the owner and logged in [features/decisions-log.md](../features/decisions-log.md):

- Build all 16 actions.
- No limit on how many tasks one change covers, or on how often a rule runs. The pause at 100 runs an hour is removed.
- On touch, holding a task starts selecting straight away; its menu moves into the bar and More. On the Board, hold and
  move still drags.
- No Select button on phones; it shows on wide layouts. Viewers can select, with the actions they have access to.
- Anyone who can edit can use bulk actions, including Restore. Owners and Members can restore deleted tasks, one or
  many. Rights that are wider today (Change Status by assignees, Pin, Unassign me) stay.
- The bar takes the place of the search, filter and sort row, and filters stay on. No checkbox on hover.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | KD-56 · No limit on rule runs | Released | 25 Dec 2026, server only | `rules-resume.mjs` found no paused rules on prod |
| 2 | KD-57 · Select, Change Status, Complete / Reopen (1, 2) | In review | | 1,000 tasks on the Pixel still to be measured |
| 3 | KD-58 · Archive, Delete, Restore (9, 10, 11) | Merged | | PR [#59](https://github.com/karanshah229/karyavali/pull/59). Not run on a phone yet |
| 4 | KD-59 · Assign, Unassign, Unassign me (3, 4) | Merged | | PR [#61](https://github.com/karanshah229/karyavali/pull/61). Needs its rules and Functions first. Not run on a phone yet |
| 5 | KD-60 · Due date, Priority, Tags, Pin (5, 6, 7, 8) | Merged | | PR [#62](https://github.com/karanshah229/karyavali/pull/62). Needs its rules first; no change to Functions. Not run on a phone yet |
| 6 | KD-61 · Nudge (12) | Merged | | PR [#66](https://github.com/karanshah229/karyavali/pull/66). Needs its Functions first (`nudgeTasks`); no change to rules or indexes. Not run on a phone yet |
| 7 | KD-62 · Server jobs, Move to another project (13) | Merged | | PR [#67](https://github.com/karanshah229/karyavali/pull/67). Needs its rules and Functions first (`startBulkJob`, `onBulkJobRun`, `moveTask`); no index. Not run on a phone yet |
| 8 | KD-63 · Make a copy, Show in another project (14, 15) | Merged | | PR [#70](https://github.com/karanshah229/karyavali/pull/70). Needs its Functions first (`startBulkJob`, `onBulkJobRun`, `onTaskWrite`); no change to rules or indexes. Not run on a phone yet |
| 9 | KD-64 · Export (16) | In review | | PR [#73](https://github.com/karanshah229/karyavali/pull/73). Needs its Function first (`exportData`); no change to rules or indexes. Not run on a phone yet |

## Changelog

- 2026-12-24 · Draft opened and sent for review.
- 2026-12-24 · Revised after the owner's review: no Select button on phones (holding a task selects), no limit on selected
  tasks, the rule pause removed in its own slice, copies and Linked tasks as server jobs, KD-49's nudge now on `main`.
  Phone mockups redrawn.
- 2026-12-24 · Approved by the owner. Question 1 answered: holding a task selects straight away. Decisions logged,
  inventory updated, one Progress row per slice.
- 2026-12-24 · Slice 1 built (KD-56). The three rule gaps were confirmed with failing tests. The first happens on tasks moved
  back out of Done, with either way of completing, not only when everyone has to complete. Old run records are looked for
  at most once per rule in 10 minutes, because doing it on every run costs up to 100 reads. Subtask keys added.
- 2026-12-25 · Slice 2 built (KD-57). Corrections from the code: the bulk change record is a write of its own before the first
  group, so a refused group cannot take it along; parts are keyed by project and task; the Inbox list of tasks is in pages
  of 300 under the Inbox row; one more skip reason (only other people have to complete it); a change into Done asks once
  when tasks are Blocked or wait for others. One ticked task uses the ordinary single-task path. Today's task menu has no
  Assign, Due date, Priority, Tags or Nudge, so More gets those with their own slices. In Search the bar always says "Filtered".
  Measured in Chrome on a laptop against the emulators, 1,000 tasks: all changed on screen after 3.2 s (offline 2.7 s) and
  saved after about 17 s. The Pixel is still to be measured.
- 2026-12-25 · Slice 3 built (KD-58). Filled in where this RFC says nothing: bulk Delete includes Linked tasks (for them it is
  "Remove from {project}"; a line in the question says the originals stay); subtasks selected with their parent are counted in
  the text, not in the number; Archive becomes Unarchive when every selected task is archived (Search); Unarchive and Restore
  ask only when some tasks are skipped. Until Assign and Nudge exist, a bar of 800 or wider has Complete, Change Status and
  Archive, and every narrower bar has two actions: in German a third one with words cut the count off at 690.
- 2026-12-25 · Slice 4 built (KD-59). Filled in where this RFC says nothing: Assign and Unassign write only who is added or
  taken off, so someone assigned meanwhile stays; Unassign is a list of the people on the ticked tasks ("On 4 of 6 tasks");
  one ticked task opens its ordinary picker with its people ticked and has no separate Unassign; "Also add to project" is not
  offered for several tasks (KD-79 is open); with tasks of several projects the picker has no "In this project" section; people
  not on Karyavali yet are added as a second change and get one invite offer, in the message. The bar has three actions from
  340 (icons) and from 800 (words), a fourth (Archive) from 960. Nudge is still to come.
- 2026-12-25 · Slice 5 built (KD-60). Filled in where this RFC says nothing: a new day without a time also keeps each task's own
  time, not only moving by days; removing the date of repeating tasks asks first, because it stops them repeating and there is
  no Undo; tasks without a date are skipped when moving by days; Tags is one list with a dash for a tag on some of the tasks,
  so adding and removing are one step; pins need no bulk change record.
- 2026-12-25 · Slice 6 built (KD-61). One call, `nudgeTasks`, takes the tasks of all projects, instead of one call per project
  whose rows are merged afterwards: `nudgeProject` is only "Nudge everyone" again. Filled in where this RFC says nothing: the
  tasks stay ticked until the nudge is sent, because the WhatsApp list may follow; two more skip reasons (done, nobody else
  has to finish it); when all were nudged today the button stays and says so. The wide bar has a fifth place from 1120.
- 2026-12-25 · Slice 7 built (KD-62). Filled in or changed: the app starts a job with a call (`startBulkJob`) instead of writing
  the job itself, so clients need no write access; tasks move one after the other, because two related tasks moved at once
  could leave their relation half moved; the single move now writes its tombstones in one transaction, which is the point where
  a task changes projects, so a stopped move can go on or be taken back; a task is tried 3 times; the result is also an Inbox
  row for the person who moved; tasks of one project at a time. KD-63 adds its own `check`, `run` and `undo` to the runner.
- 2026-12-25 · Slice 8 built (KD-63). Filled in: both take tasks of several projects; the copies get their numbers in the job, as
  a move does, so many at once don't wait for `onTaskWrite`; with Subtasks off a ticked subtask is copied by itself; Show in
  another project goes to one project per selection (one ticked task keeps the list where several can be ticked); a task seen
  only through one above it can be copied but not shown elsewhere; the result is an Inbox row, as for a move.
- 2026-12-25 · Slice 9 built (KD-64). Filled in: tasks of several projects as for "Export everything" (a zip of CSVs, or one JSON);
  no subtasks that are not ticked, no rules, Linked tasks left out; one task that can't be seen refuses the whole file, so a file
  never misses a task without saying so; the tasks stay ticked until a file was made.
- 2026-12-26 · Non-goal dropped (KD-89): one WhatsApp message for many tasks is built, as "Share on WhatsApp" in More, for any number
  of projects and everyone who can see the tasks. Each person gets one message with their tasks. App only: no change to rules,
  indexes or Functions. See the ux-spec (9.9a) and [features/whatsapp-share.md](../features/whatsapp-share.md).
