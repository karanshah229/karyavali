# Bulk actions on tasks (KD-48)

Status: **Superseded** by [rfcs/KD-48-bulk-actions.md](../rfcs/KD-48-bulk-actions.md), approved 2026-12-24. Kept as the groundwork; where they differ (limits, the bar, hover, who restores), the RFC holds.

Owner's ask on KD-48: "Come up with a list of bulk actions that can be performed on tickets. Eg: Delete, archive, move, nudge, etc."

## 0. The scope clash to settle first

- **J8 Bulk edit is OUT** (inventory J8; decisions-log 2026-11-28 "… bulk edit … OUT · Revisit post-v1"). Every action below needs that line reversed: J8 → IN, logged with the actions picked.
- **K9 Undo is OUT** (decisions-log 2026-11-29 #13 and UX challenge C2 "Undo toast: rejected"). So no "Undo" snackbar after a bulk change. Recovery stays what it is today: Archived tasks (J9), Deleted tasks (J10, Owner restores), and doing the opposite change.
- Size: it adds new screens, a selection state on four views, and notification changes, so by the RFC process it is an RFC (`.ai/rfcs/README.md`), built in slices.

## 1. What exists today

| Where | What | Notes |
|---|---|---|
| Board, a Done status's column ⋯ | "Archive all done tasks" | Asks first ("Archive {n} done tasks?"); `archiveTasks()` in `apps/mobile/src/data/mutations.ts` writes one batch, one History entry per task. Owner and Members |
| Project ⋯ "Add a task from another project" | Tick several tasks, each becomes a Linked task here | Each tick adds at once; tap again removes while the sheet is open (A67) |
| T3 ⋯ "Show in another project" (T15) | Tick several projects for one task | Same pattern, one task to many projects |
| Inbox ⋯ | "Mark all as read" | Inbox rows only, not tasks |
| Export (P12) | Whole project, or everything | Not a selection; 10 exports a day |
| Automation rules (J1) | "Archive the task" and others, per task | Runaway guard pauses a rule at 100 runs in an hour (decisions-log 2026-12-05 M4) |

There is **no select mode anywhere** (List, Board, Table, Swimlanes, Calendar, My Tasks, Search; phone or web). Every other task action (status, assign, dates, archive, delete, move, copy, nudge, pin) works on one task at a time from T3, the card/row long-press menu, or a swipe.

## 2. Selection model

### Entering and leaving

| | Phone | Web |
|---|---|---|
| Enter | Long-press menu of a card or row gets **"Select"** (first item after "Open"); the task starts ticked. Also "Select tasks" in the project ⋯ and the My Tasks ⋯ | Same menu items (right-click is long-press on web). Plus: hovering a List or Table row shows a checkbox in the leading column; ticking it enters select mode |
| Pick more | Tap a card or row to tick or untick it. Long-press does nothing else while selecting (no drag, no menu) | Click to tick. **Shift-click** ticks every row between the last one ticked and this one, in the order shown (List, Table, My Tasks; not Board) |
| A whole group | Group header (List section, My Tasks section) and Board / Swimlanes column header get **"Select all · n"** / "Clear" | Same, plus a header checkbox on Table view |
| Leave | "×" in the header, Back, or after an action finishes | "×" or click outside the list |

Rules:
- **Ticking replaces completing.** In select mode the completion circle becomes a check mark, so a tap never completes by accident. Square checkboxes stay for Checklist only (ux-spec rule 12).
- **Header** shows "{n} selected"; an **action bar** replaces the tab bar and the floating "+": the three most-used actions as buttons, the rest in "More". Hidden actions follow the 12.1 rule: an action nobody in the selection allows is hidden, not greyed.
- **Views:** List, Board, Table, Swimlanes, My Tasks and Search results. Not Calendar (long-press there is the date drag) and not Archived / Deleted tasks, which get their own "Select" for Restore (action 10).
- **Cap: 100 tasks.** One Firestore batch holds 500 writes and the rules' runaway guard pauses at 100 runs an hour; at 100, further ticks show "You can change up to 100 tasks at once."
- **Across projects** (My Tasks, Search): allowed. Actions that need one project's Statuses or Tags (Change Status, Tags, Move) show only when every selected task is in the same project; the "More" footnote says why.
- **No keyboard shortcuts** (K5 OUT): no Ctrl/Cmd+A, no Esc. Shift-click is a pointer gesture, so it stays; owner to confirm.

### When you can't change some of the selected tasks

Selection is open to any task you can see; rights are checked per task, per action, with the same functions as today (`taskAccess` / `taskPermissions` in `packages/shared/src/members.ts`, mirrored by `firestore.rules` `editorUpdate`, `assigneeUpdate`, `mirrorUpdate`, `ownerRestore`).

1. The action shows if **at least one** selected task allows it.
2. Before writing, the sheet says how many will change: "Change 4 of 6 tasks? 2 are skipped: you can only view them." Reasons, one line each: you can only view it, it's archived, it's a Linked task, it's done, it's in an archived project, already nudged today.
3. Afterwards a toast: "Changed 4 tasks · 2 skipped". No silent partial failures: if the write fails, nothing changed (one batch per project) and the toast says so.
4. Offline: writes queue as single edits do today. Actions that go through the server (Move, Copy, Nudge, Export) say "Connect to the internet to …" and do nothing.

### History and notifications (applies to every action)

- **History: one entry per task**, the same sentence a single change writes ("You changed Priority from Low to High"). F6 says every task keeps its full trail, so no "bulk" entry replaces them.
- **Notifications: one Inbox row and one push per person per bulk change**, not one per task. Today `onTaskWrite` fans out per task (`functions/src/notify/plan.ts`), so 20 tasks would mean 20 pushes. Proposal: each task in a bulk write carries the same `bulkId`; the notify step merges by recipient + `bulkId`: "Amit moved 6 tasks to Done" / "Amit assigned you 6 tasks", opening a filtered list of those tasks (or the task when only one is yours). The strongest-reason dedup (ux-spec 16.3) and the recipient set (decision #7) don't change. This is shared plumbing (**M**, rules + functions) that the first batch needs.
- **Rules (J1)** still run per task. Open point: should runs started by one bulk change count once against the 100-an-hour guard?

## 3. Candidate actions

Who may: "Editors" = Owner and Members of the task's project (`editTasks`); "Status people" = editors plus anyone assigned to the task, Viewers and people outside the project included (`changeStatus`, the KD-39 rule). Sizes are for the action on top of the selection model and the notification merge.

1. **Change Status** — pick one Status of the project; every selected task moves there (to the end of the column). Who: Status people. For an assignee who is not an editor on an Everyone-completes task, moving into a done Status marks only their part, as today (`onlyOwnCompletion`). History "moved from A to B" per task; one merged notification per person. Repeating tasks make their next one as usual. Undo: move them back. **S**.
2. **Complete / Reopen (Mark my part done)** — the circle action for many tasks. Shared completion: done for all; Everyone completes: marks *your* part. Who: Status people. History and notifications as 1. **S**.
3. **Assign / Unassign people** — People picker (T10) in "Add" or "Remove" mode; Add keeps existing assignees. Who: Editors. Not-on-Karyavali people are assigned as today (L1); one invite offer for them, not one per task. One merged "assigned you {n} tasks" per person (removed people get the Inbox-only "unassigned" row, merged the same way). **M**.
4. **Unassign me** — leave all selected tasks you are assigned to. Who: the assignee (E16 `unassignSelf`). History "unassigned themselves" per task; each task's creator is told today, so the merge gives one "{name} unassigned themselves from {n} tasks" per creator. Task-only tasks then leave your lists. **S**.
5. **Due date** — set a date, clear it, or move every due date by +/− n days (each keeps its own time). Who: Editors. Repeating tasks: this occurrence only. Notifications only where the single-task change notifies today. **S**.
6. **Priority** — set one of the four levels or none. Who: Editors. **S**.
7. **Tags: add / remove** — tags are per project, so only when the selection is in one project. Who: Editors. **S**.
8. **Pin / Unpin** — your own pins (`people/{pid}/pins`). Who: anyone who can see the task. No History, no notifications. **S**.
9. **Archive / Unarchive** — generalises "Archive all done tasks" to any selection (A10: any task can be archived). Asks first (D15): "Archive {n} tasks?" / "They move to Archived tasks. You can restore them anytime." Who: Editors; Linked tasks too (their holder's Owner/Members). History per task; no notifications (as today). Undo: Restore in Archived tasks. **S** (the batch exists).
10. **Restore in Archived tasks / Deleted tasks** — "Select" on J9 and J10 with "Restore". Who: J9 Editors; J10 Owner only (`restoreTasks`). Subtasks deleted with a task come back with it. **S**.
11. **Delete** — soft delete, as today. Asks first: "Delete {n} tasks?" / "They will be removed for everyone. The owner can restore them from Deleted tasks." plus "and their {m} subtasks". Who: Editors. History per task; no notifications. **No Undo** (K9 OUT, C2 rejected): recovery is the Owner's Restore (10), which this list should ship with. Risk: a Member can delete many tasks that only the Owner can bring back. **S**.
12. **Nudge** — remind the assignees of every selected open task. Must be the same rule as KD-39 and KD-49 ("Nudge everyone"): eligibility per task from `nudgeBlocker` / `canNudge` (`packages/shared/src/nudge.ts`), **once per task per day per nudger** (`people/{nudger}/nudges/{taskId}`), the nudger never nudges themselves, done / archived / Linked tasks skipped. Proposal: KD-49's server path takes a list of task ids, and KD-48's Nudge and KD-49's "Nudge everyone" both call it (KD-49 = "all open tasks of the project"). Each assignee gets **one** Inbox row and push for the whole set ("Amit nudged you about 4 tasks"), each task then counts as nudged today, and single-task Nudge on those tasks is dimmed until tomorrow. Assignees not on Karyavali: one WhatsApp offer per person (T11), not per task. No History (as KD-39). **S** once KD-49's path exists, **M** if built first.
13. **Move to another project** — the C11 move for many: pick the project, then map Statuses once (T19) for the whole selection. Who: Editors in the source, Owner or Member in the destination. Subtasks move with their parent; History "moved" in both projects. Needs a connection (server move per task, `functions/src/tasks/move.ts`). Selection from one project only. **L**.
14. **Copy to a project** — C12 copy for many; each copy gets a Clones relation (C5). Who: Owner or Member of the destination. Server copy per task (`functions/src/tasks/copy.ts`). **M**.
15. **Show in another project (Linked task)** — T15 for many: each selected task becomes a Linked task in the chosen project. Who: Owner or Member of that project; T18 privacy alert once as today; Linked tasks themselves can't be linked again. **M**.
16. **Export selected** — J7 Export limited to the selected tasks (CSV or JSON), counted in the 10 a day. Who: anyone who can see them. **M**.

Considered and left out: one WhatsApp message listing many tasks (Share is per task; needs a new template), bulk Relations or "make subtasks of" (easy to get wrong in a batch), custom field values and completion mode (rarely needed in bulk), an Undo toast (K9 OUT).

## 4. Recommended first batch

Selection model + notification merge (`bulkId`), then:

| # | Action | Size | Why first |
|---|---|---|---|
| 1 | Change Status | S | Most common tidy-up; tests the "some can't be changed" path for assignees |
| 2 | Complete / Reopen (my part) | S | Same rights and path as 1 |
| 9 | Archive / Unarchive | S | Owner asked; the batch write already exists |
| 11 + 10 | Delete, with Restore in Deleted tasks | S | Owner asked; Restore is the recovery K9 leaves us |
| 12 | Nudge | S after KD-49 | Owner asked; one server path with KD-49 keeps the once-a-day rule in one place |
| 3 | Assign / Unassign | M | Second most common edit; proves the merged "assigned you {n} tasks" |

Next: Due date, Priority, Tags, Pin, Unassign me (all S). Then Move (L, owner asked), Copy, Show in another project, Export.

## 5. Questions for the owner

1. Reverse J8 (Bulk edit) to IN for the actions you pick?
2. Shift-click on web: allowed, though keyboard shortcuts are OUT (K5)?
3. Cap at 100 tasks per bulk change?
4. One merged Inbox row and push per person per bulk change: agreed?
5. Should a bulk change count once, not per task, against a rule's 100-runs-an-hour guard?
6. Members may bulk-delete, but only the Owner can restore: keep, or make bulk Delete Owner-only?
