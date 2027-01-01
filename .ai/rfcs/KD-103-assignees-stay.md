# KD-103 · Assignees stay in the project

**Task:** KD-103 · **Status:** In review (with the code) · **Started:** 2027-01-01 · **PR:** pending · **Approved:** the two questions below; the rest is reviewed with the code

## 1. Problem

The owner: "Once a task in a project is assigned, that assignee becomes a member of the project until someone removes
them. They should be able to see the project in their projects list until someone removes them even if no task is assigned
to them. It's okay if they see an empty project once they complete all their tasks."

Since KD-79 a project is in the assignee's list only while a live task there is assigned to them. It disappears with the
last task, and nobody in the project can see or end that access in one place.

Asked and answered by the owner:

1. What do they see? **Only their own tasks and the subtasks of those.** Everything else stays private, as today.
2. Add people who have a task in a project now as well? **Yes**, everyone who has one on the day this goes live.

## 2. Goals and non-goals

Goals:
- Whoever is assigned a task is in the project, with "Own tasks only", until the Owner removes them or they leave.
- It works for every way to assign, also from older apps and automations.
- Nobody reads anything in Firestore or Storage that they could not read before, except the project card for longer.

Non-goals: a new role (Owner, Member, Viewer stay the three roles), "Viewer of everything", choosing the access per person.

Inventory rows touched: none new. Changes KD-79 call 1 ("leaves the list with the last task").

## 3. What the user sees

| Who | Where | What |
|---|---|---|
| The assignee | Projects (J1) | The project, "Shared tasks · {n} open", also with 0 open. Long press: Pin, **Leave project** |
| The assignee | The project (12.4.9a) | Their tasks and the subtasks. Without any: "No tasks for you right now" |
| Owner, Members, Viewers | Members (J12) | Section "Own tasks only · {n}", with the number of tasks or "No tasks right now" |
| Owner | Row menu there | Make a Member, Make a Viewer, Show their tasks, **Remove from project** (asks whether to unassign too) |
| Owner and Members | People picker, Assign | These people are in "In this project", with "Own tasks only" |
| Owner | People picker, Assign | "Also add to project" is now "Add as a Member": on = sees all tasks, off = only their own |
| Everyone in the project | Member history | "{actor} assigned {name} a task, so they're in the project now" |

## 4. Design

### Data

**`projects/{projectId}/taskPeople/{personId}`**, written and read by Functions only (the truth):

| Field | Meaning |
|---|---|
| `personId` | The same as the id, so that account deletion and number change can find them in all projects |
| `state` | `in`, or `out` (removed, or left) |
| `at` | When: the commit time of the assignment (`in`) or of the removal (`out`) |
| `by`, `taskId` | Who assigned them, and the task |
| `via` | `assignment`, `number_change`, or `backfill` (what the undo takes away) |

**`projectCards/{projectId}.taskPeopleIds`** (new): the `in` people who are not in `memberIds`. `accessIds`, which the rule of the
card reads, is now `memberIds` + `taskAccessIds` + `taskPeopleIds`. `taskAccessIds` means what it did.

They are **never** in `memberIds` and have **no member document**. So every rule, query and Function that asks for
membership refuses them without being changed.

### Security rules

No change. `taskPeople` has no rule, so it is closed to every client. New tests hold this.

### Functions

- **Adding:** `onTaskWrite`, for each person who is in `assigneeIds` after the write and was not before. In one transaction:
  skip if they have a member document, are deleted, or are `in` already; else write `in`, the card and one History line.
- **Repeated or late events:** an assignment counts only if it is **newer than the removal**. Both are Firestore commit
  times, so they can be compared. An event from before the removal never brings someone back.
- **Removing:** `removeMember` and `leaveProject` also take these people. Both write `out` in the same transaction as the card,
  and also for full Members, so that a late event does not bring a removed Member back with "Own tasks only".
- **Card:** always rebuilt from `taskPeople`, never from the card itself.

### Every place that reads membership

"Own" = someone with own tasks only. "No" = refused or left out, as an outsider today.

| Place | Reads | What "own" gets | Change |
|---|---|---|---|
| Rules: project, members, project History, rules and runs | `memberIds`, member doc | No | none |
| Rules: tasks, comments, attachments, relations, time, task History | `memberIds`, else `assigneeIds`, `responsibleIds`, `inheritedIds` | Own tasks and their subtasks | none |
| Rules: create tasks, relations, Linked tasks, restore, settings, tags | member doc | No (subtasks of own tasks, KD-77) | none |
| Rules: default assignee, approver | `memberIds` | Can't be chosen | none |
| Rules: `inheritedIds` of a new subtask | `memberIds` | Not accepted as "a member" | none |
| Rules: project card | `accessIds` | **Yes, also without a task** | data only |
| Storage rules | `memberIds`, else the task | Files of own tasks | none |
| Presence lists | `memberIds` + `assigneeIds` | Own tasks | none |
| Notifications, mentions, comments | `canSeeTask(memberIds)` | Own tasks only. No "added to project" | none |
| Nudge, several, everyone | `memberIds`, member doc | Nudges own tasks; not "everyone" | none |
| Daily summary, reminders | `responsibleIds` on tasks | Own tasks | none |
| Exports, save as template | `memberIds` | No | none |
| Import "Add these people" | `memberIds` | Made full Members, as chosen | none |
| Automation rules: assign, conditions | `memberIds` | Can't be named in a rule | none |
| Jobs: move, copy | member doc | Can't add to the project | none |
| Linked tasks: may the adder see it | `memberIds` + the task | Own tasks | none |
| `recordShare` | `memberIds` + the task | Own tasks | none |
| Approver: who can approve | member doc | No | none |
| Transfer ownership | member doc | Can't be chosen | none |
| Leave, remove | member doc | **Yes** | changed |
| Account deletion | `memberIds` | **Taken out everywhere; never the next Owner** | changed |
| Number change | `memberIds` | **Moves to the new number** in projects the caller owns | changed |
| Sign-up of someone invited | `memberIds`, member doc | Nothing to do: the person id stays | none |
| Project card writer | `memberIds`, `taskAccessIds` | In `accessIds` | changed |
| App: Projects, the opened project | cards, own tasks | Listed while in `taskPeopleIds` | changed |
| App: Members, people picker | member docs, card | Shown to people in the project | changed |
| App: Search, My Tasks, relations, number changed | cards, own tasks | As before: own tasks | none |
| App: new task, default project, move and copy targets, bulk, export | `useAllProjects` (`memberIds`) | Not offered | none |
| App: faces, member counts, "Only me" filter, mentions, approver | `memberIds` | Not counted | none |

### Who sees what of whom

- **Owner, Members, Viewers** see them in Members, as they saw "Assigned to tasks only" before.
- **They** see the names of the people on their own tasks and, when assigning, of the project's Owner, Members and Viewers
  (KD-77). They are not shown the other people with own tasks only, nor Members or Member history.
- The card they can read holds person **ids** (`memberIds`, `taskAccessIds`), as since M2, and now `taskPeopleIds`. It also has the
  project's Statuses, tags and custom field names. New is only that this lasts while they have no task.

### Every way to assign

| Way | Result |
|---|---|
| One task, several tasks, a new task, a subtask, a rule, an import, a default assignee, a copy | Added |
| Assigned by an assignee who isn't a Member | Added too: they may assign (KD-77) |
| A task moved to another project | Added there; they stay in the old one |
| A repeat makes the next task | Added, but someone **removed** stays removed: nobody assigned them again |
| A deleted task is restored; a parent's assignee gets the subtasks (`inheritedIds`) | Not an assignment: no change |
| A Member is assigned | Nothing to add. Removed as a Member later: out, as today |
| Someone not on Karyavali yet | Added at once; they find the project when they sign up (the id stays) |
| Number changed | The new number is in. The old one is out unless it still has tasks there |
| Account deleted | Out of all projects, and the documents are deleted |
| Only the creator of a task, never assigned | Not added |
| The Personal project | Never: today's behaviour, listed while a task is assigned |

### Removed, or left, while still assigned

Without "Remove and unassign" they keep their tasks in My Tasks, and the project leaves their list until they are assigned
again. Members shows them as "No longer in the project · {n} tasks", because they can still open those. The project name on such a task still opens
those tasks only.

### Older app versions

They ask for the same cards and then list a project only with a live task of theirs, so nothing changes for them: no empty
project, nothing more shown. In Members they show people with tasks, without "Remove". The new History type is unknown to
them, and unknown types are skipped. What they assign counts, because the server adds.

### Existing tasks

`functions/scripts/task-people-backfill.mjs`: a dry run by default, `--write`, `--undo`, `--verbose` for the list. It skips who is a
Member, who has a `taskPeople` document in any state (so nobody removed comes back) and Personal projects. Archived and
done tasks count; deleted ones don't. No History, no notification. What it adds is marked `via: backfill`: that is the undo list.

**Order:** index, functions, backfill, app. The app goes last: it lists by `taskPeopleIds`, and before the backfill a person with
older tasks is not in it. On a card without the field the app does what it did before.

## 5. Options considered

| Option | Why not |
|---|---|
| In `memberIds` with a new role | `memberIds` alone opens every task, comment and file in the rules, and in older apps |
| A member document with a new role, not in `memberIds` | `memberIds` is rebuilt from those documents, and older apps read an unknown role as "Member" |
| Only a list on the project | Nowhere to keep who was removed, so a late event or the backfill would bring them back; older rules also refuse settings changes on a project with an unknown field |
| Only the app adds them | Older apps, rules and imports would not |

## 6. Open questions

For the owner; the **default** is built.

1. Assigned by mistake and taken off at once: do they stay in the project? **Yes, as the owner's words say; the Owner removes them.**
2. May an assignee who isn't a Member bring someone into the project by assigning them? **Yes, they may assign since KD-77; that person sees only that task.**
3. Should the Owner hear about someone with own tasks only who leaves? **Yes, as for Members.**

## 7. Slices

One slice: the server and the app make no sense apart. Released in the order above.

## 8. Decisions

See decisions-log 2027-01-01 · KD-103.

## Changelog

- 2027-01-01 · Written before the code.
