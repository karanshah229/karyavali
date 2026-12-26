# KD-77 · What an assignee can see and edit

**Task:** KD-77, and KD-79 (Projects list) · **Status:** In progress · **Started:** 2026-12-25 · **PR:** #42 · **Approved:** 2026-12-25
(slices 1 and 3), 2026-12-26 (slice 2, see section 8)

## 1. Problem

Someone who is assigned a task but is not in the project sees that one task and nothing around it.

- KD-77: "I was recently assigned a [task] with 5 subtasks. The user only assigned the main task and hence I can't see
  any of the 5 subtasks. We need to put some defaults - if user is assigned a task they can edit that task and all its
  subtasks."
- KD-79: "Once I have been assigned a task by someone in their project I thought I would be auto added to that project
  and can see all tasks visible to me."

Today they read "5 subtasks you can't see", can change Status, tick the checklist and comment, but not fix a title or a
date. The project never shows in Projects.

## 2. Goals and non-goals

Goals:

- Being assigned a task gives access to all its subtasks, at every level, including ones added later.
- An assignee can edit the task and its subtasks.
- A project where I have tasks shows in my Projects list and opens with only the tasks I can see.
- Everything else in the project stays private.

Non-goals:

- Making an assignee a Member automatically. "Also add to project" stays as it is.
- New roles, guest links or public projects (G7 stays OUT).
- Showing subtasks in My Tasks when only the parent is assigned to me. My Tasks stays "assigned to me".

Decisions this changes: 2026-11-29 #5 revised (task-only access was status, own completion, comments, checklist) and
ux-spec 12.1, 12.4.9 ("Never in the Projects tab"). Inventory rows touched: none new.

## 3. What the user sees

Pictures: [mockups](KD-77-assignee-access/mockup.png).

**Task (T3), assigned to me, not a Member**

- No line says why I can see the task (KD-80), also not on a subtask I see through its parent.
- SUBTASKS lists all of them. The line "5 subtasks you can't see" goes away.
- Title, Notes, dates, Priority, Tags and checklist items can be edited, and "Add subtask" shows.

**Projects list**

- The project shows with the others, with a person icon and "Shared tasks" in place of the member count. The open count
  covers only the tasks I can see.
- It leaves the list when I have no task left there.

**Project opened this way**

- List view only, with the tasks assigned to me and their subtasks.
- No Members, History, settings, "Add task" or Board. A Board with most cards missing would look wrong.

### Who can do what

"Assignee" is anyone assigned to the task or to a task above it, also a Viewer. **Bold** is new.

| Action | Assignee, today | Assignee, new |
|---|---|---|
| See the task's subtasks | Only ones assigned to them | **All** |
| Change Status, tick checklist, comment, attach in a comment | Yes | Yes, **on subtasks too** |
| Edit title, notes, dates, priority, tags, checklist items | No | **Yes** |
| Add subtasks | No | **Yes** |
| Change who is assigned, seeing the names of the project's people | No, only "Unassign me" | **Yes** |
| Archive, unarchive and delete, also the task they were given | No | **Yes** |
| Restore a deleted task | No | No, Owners and Members |
| Move to another project, relations, repeat, custom fields, cover | No | No |
| Anyone / Everyone completes, create tags, log time on a task assigned to someone else | No | No |

"Unassign me" shows only on the task that is really assigned to me. The due date of a repeating task can be changed but
not removed, because removing it stops the repeat.

### What stays private

Other tasks, the member list (roles, who was invited, phone numbers), the project's History, project settings and Deleted
tasks. A related task they cannot open
still reads "A task you can't see". Seeing a subtask through its parent sends no notifications; they come only for tasks
assigned to me or where I am mentioned.

## 4. Design

**Data.** Each subtask gets `inheritedIds`: the people assigned to any task above it. At most three levels are used in the
app, so this is at most 100 ids.

- `onTaskWrite` rewrites it on every task below when a task's assignees change, and when a subtask moves to another
  parent. It already does the same walk for `ancestorIds`.
- The app writes it when it creates a subtask, so a new subtask shows at once and offline. Rules check that it equals the
  parent's `assigneeIds` plus the parent's `inheritedIds`. After that only the server changes it.
- New query `subtasksSharedWithMe`: `parentId ==`, `inheritedIds array-contains me`, `deletedAt == null`, by `order`. It
  needs one new index.

**Security rules.** `canReadTaskDoc` also accepts `inheritedIds`, on the same document, so no extra read per task. A new
`assigneeEdit()` allows the fields in the table above and nothing else, and `assigneeCreates()` a plain subtask below a task
they are assigned to. `responsibleIds` must follow the assignees, so nobody gets access without being assigned. Comments
and attachments in them use the same check; `storage.rules` already do for reading.

**Choosing people.** No new data and no new right to read. `projectCards.memberIds`, which an assignee can already read,
says who is in the project, and `peoplePublic` has their names. The picker loads them when it opens, shows no roles, and
leaves out people who have no name yet, because only a masked number is known of them. Someone assigned this way sees that
task and its subtasks, nothing else.

**Functions.** Nudge decides who may nudge from `assigneeIds`; it follows the new check. Exports, the Inbox and the
project card (`projectCards.accessIds`) are checked in slice 1 so that inherited access adds nothing there by accident.

**Projects list.** No new data. `projectCards` already holds the name, colour and Statuses of every project where I have a
task, readable by me. The list adds the cards of projects I am not a Member of.

**Existing tasks.** A script fills `inheritedIds` once: dry run first, then dev, then prod. It only adds access and can be
run again safely. Until it has run, people see what they see today.

**Older app versions** keep working. They ask only for subtasks assigned to the person, so they show the old line until
the app updates.

**Delay.** When someone is assigned or unassigned, the parent changes at once and the subtasks follow when the Function has
run. Someone who was just unassigned can still open a subtask during that short time.

## 5. Options considered

| Option | Why not |
|---|---|
| Rules look up the parent task on each read | A list query cannot be proven safe that way, so the subtask list would be refused; it also costs an extra read per task |
| Copy the parent's assignees into each subtask's assignees | Every subtask would land in My Tasks, send notifications and count as assigned |
| Add an assignee to the project as a Member | They would see every task and the member list. This was dropped on 2026-11-29 for privacy |
| Add an assignee as a Viewer | Same privacy problem, and Viewers cannot edit |

## 6. Open questions

All answered, see section 8.

1. Can an assignee change who is assigned to the task or its subtasks? **[yes]**
2. Can an assignee delete or archive? **[yes, also the task they were given]**
3. In Projects, should these projects sit in the same list or in their own section, "Shared with me"? **[the same list,
   with a person icon]**

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | See all subtasks (KD-77) | An assignee sees all subtasks at every level, also new and moved ones; unassigning takes them away; someone else still sees nothing (rules and function tests for every role); the backfill dry run matches a hand count on dev | none | M |
| 2 | Edit the task and its subtasks (KD-77) | Every row of the table in section 3 has a rules test, allowed and refused; edits work offline; checked on the Pixel and in a browser | 1 | M |
| 3 | Projects list (KD-79) | A project with one shared task shows, opens with only the visible tasks, and leaves the list after "Unassign me" | 1 | M |

Every slice is also checked in light, dark and at 200% text, with texts in all four languages.

**With bulk actions (KD-48):** KD-58 (merged) changed the restore rule and KD-59 changes "Unassign me" in the same part of
`firestore.rules`, so slice 1 starts after KD-59. One write may use at most 1,000 rule expressions, and KD-59 came close to
that: test `assigneeEdit()` with a full task and a batch of bulk changes.

## 8. Decisions

The owner answered the three questions on KD-77 on 2026-12-25.

- **Questions 1 and 2** (change who is assigned; delete or archive): "If they have edit permission, then yes."
  Read as: an assignee may edit the task and its subtasks, so they may also do both, on the task they were given too.
- **Confirmed on 2026-12-26.** Asked whether an assignee, who can edit the task, may therefore also change who is assigned
  and delete or archive it, including the task they were given: "If they have edit permission on task yes". Section 3 has
  the result. Restoring a deleted task stays with Owners and Members (KD-58).
- **Question 3:** the same Projects list, with an icon.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | KD-77 | On main | | Seeing the subtasks, `inheritedIds` |
| 2 | KD-77 | In progress | | Branch `kd77/assignee-edit` |
| 3 | KD-79 | On main | | |

## Changelog

- 2026-12-25 · Draft opened and sent for review.
- 2026-12-25 · Owner's answers recorded in section 8; slices 1 and 3 approved.
- 2026-12-25 · Notes explaining why a task or project is visible left out, after the owner's KD-80.
- 2026-12-26 · The owner confirmed that an assignee may change who is assigned, archive and delete. Sections 3, 4, 6 and 8
  say so, and how the names of the project's people are shown.
