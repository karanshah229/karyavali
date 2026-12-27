# KD-91 and KD-94 · An approver for tasks, and a photo to finish

**Tasks:** KD-91, KD-94 · **Status:** Approved · **Started:** 2026-12-26 · **PR:** [#94](https://github.com/karanshah229/karyavali/pull/94) · **Approved:** 2026-12-27

You choose an **approver**: for every project you own, for one project, or for one task. The people doing the work say they
are finished, and only the approver can move the task to Done. Separately, a task can ask for a **new photo** to finish it.
Both are off unless someone turns them on, and every other task works exactly as today.

## 1. Problem

Two requests, one need: someone gives work to family, staff or helpers and wants to check it before it counts as done.

| Ticket | The request | Answered by |
|---|---|---|
| KD-91 | "completion only on approval or photo based" | Approver (slices 1 and 2) and photo (slice 3) |
| KD-94 | "Global, project level and task level setting to add an approver for a task. Only the approver can move the task to the last stage" | Approver (slices 1 and 2) |

Today anyone who can change a task's Status can finish it, and the person who gave the work finds out afterwards.

**This is new scope.** Two earlier decisions are close to it:

| Decision | How this fits |
|---|---|
| "Anyone completes" and "Everyone completes" are the only two completion modes (2026-12-05) | They stay the only two. They say when the work is **finished**; the approver says when it is **done** |
| No rules about moving between Statuses, no required fields (E2 and E4, OUT) | Both stay OUT in general. This is one exception, only for entering Done, only where an approver or a photo is set |

**What KD-94 replaces in the first version of this RFC**

| First version | Now |
|---|---|
| The task's creator and the project's Owner approve | The one person who is named as approver, and nobody else |
| A switch "Needs approval" on the task | Naming an approver is the switch |
| Nobody but the Owner approves their own work | The approver may finish their own tasks. They are the one who decides |
| A project default for new tasks, in the last slice | A project setting that covers all its open tasks at once, in slice 1; an account setting in slice 2 |
| A named approver was a non-goal | It is the design |

## 2. Goals and non-goals

Goals:

- One named person decides when a task is done. Set it once for everything, or for one project or task.
- No way around it by accident: board, bulk, rules, repeats, offline changes and older app versions all follow it.
- Nobody is stuck: there is always someone who can approve.

Non-goals:

- Several approvers for one task, or approval in steps.
- An approver who can't see the project (question 1).
- Approving by itself after some days.
- Approval for any Status other than those that count as done.
- For the photo: camera only, checking what is in it, proof of where and when it was taken, a photo for each checklist item,
  video or files as proof.
- Showing either in templates, CSV or JSON files. They name people, as the Default assignee does.

Inventory: new rows F13 "Approver" and F14 "Needs a photo"; touches B7, F12 and L3.

## 3. The approver: what the user sees

![Mockups: account setting, project setting, waiting, approving, sent back, and the separate photo sheet; light and dark](KD-91-approval-or-photo/mockup.png)

The names and the task are made up.

"The last stage" of KD-94 is every Status that **counts as done**, because a project can have more than one. Moving a task
between two of those is free, since it is done already.

### Where it is set, and which level wins

**The nearest level that says something wins:** task, then project, then the project Owner's account.

```mermaid
flowchart TD
  T{Task says something?} -->|A person, or No approver| R[That counts]
  T -->|Same as the project| P{Project says something?}
  P -->|A person, or No approver| R
  P -->|Same as my account| A{Project Owner's account names someone?}
  A -->|Yes| R2[That person]
  A -->|No| N[No approver: works as today]
```

| Level | Where | Choices | Who can change it |
|---|---|---|---|
| Everything you own | Settings › General › **Approver** | No approver (at the start), You, a person | You. Only for projects you own, the Personal project too |
| Project | Project settings › People › **Approver**. On Personal: only a task or your account | **Same as my account** (at the start), No approver, You, an Owner or Member | The Owner |
| Task | Add details › **Approver**, then a row on the task | **Same as the project** (at the start), No approver, You, an Owner or Member | See below |

**"No approver here"** is a choice of its own at the project and the task. It is different from "Same as …": it switches the
approver off there, whatever the level above says, now and later.

The row always shows the result and where it comes from, for example "Ravi · from the project". Everyone who sees the task
sees it, so nobody is surprised at the end.

**Who can change it on a task**

| Who | The task has no approver from above | The project or account names one |
|---|---|---|
| Project Owner | Yes | Yes |
| The task's creator, while Owner or Member and not assigned to it | Yes: add, change and remove their own choice | No (question 2). Otherwise a Member could switch it off on every task they make |
| Everyone else, assignees included | No | No |

**A change counts at once for every open task**, not only new ones. Tasks that are done stay done.

| Change | Tasks already waiting |
|---|---|
| Another approver | Wait for the new one, who gets one Inbox row for all of them |
| No approver any more | Become done. Asked first: "3 tasks are waiting for approval. They will be marked done." |

### When the approver can't approve

The rule in every case: **if the named person can't approve, the project's Owner does, until they can.** The setting is never
cleared silently, because then everyone could finish. (The Default assignee does clear itself; there it is harmless.)

| Situation | What happens |
|---|---|
| Leaves the project, is removed, or becomes a Viewer | The Owner approves. They get one Inbox row, and the setting shows "Ravi can't approve here. You do." |
| Not on Karyavali yet | They can be chosen, as for assigning. The Owner approves until they sign up; then the waiting tasks go to them |
| Can't see the task: your account names someone who isn't in one of your projects | The Owner approves there. Nobody gets to see a project because of this setting. After choosing, the app says: "Ravi isn't in Garden and Shop. You approve there until you add them." |
| Deletes their account | The Owner takes their place in the setting |
| Does not answer | It stays waiting. The Owner, or whoever chose the approver on that task, can choose someone else |
| The project gets another Owner | A choice made in the project stays. "Same as my account" now means the new Owner's account, and the transfer screen says so |

**The Owner is not an extra approver.** When someone else is named and can approve, the Owner can't finish the task either, as
KD-94 asks. They can change the approver, and History shows it.

### Asking, approving, sending back

```mermaid
flowchart LR
  A[Open] -->|Assignee finishes| B{Who is it?}
  B -->|The approver| D[Done]
  B -->|Anyone else| C[Waiting for approval]
  C -->|Approve| D
  C -->|Send back, with a reason| A
```

1. **The assignee asks by finishing.** There is no extra step: they tap the circle. It shows a clock and "Waiting for approval ·
   Ravi has been asked". The task keeps its Status and its place on the board. In their My Tasks it moves to "Waiting on others",
   which exists today, and its reminders stop. Tapping again takes it back.
2. **The approver finds out** by an Inbox row and a push: "Asha finished Clean the kitchen. Approve?" Several tasks at once give
   one row. Slice 4 adds a filter "Waiting for approval" and a line in the daily summary.
3. **The approver decides** at the top of the task: **Approve** or **Send back**. Tapping the circle, or moving the task to a
   Status that counts as done, approves too. The assignees hear "Ravi approved Clean the kitchen".
4. **Send back** asks "What still needs doing?" (optional, up to 500 characters). The task is open again and everyone's part is
   cleared. Those who had finished get an Inbox row and a push, and the reason stays at the top until they finish again.

An approver who finishes a task themselves is done in one tap; there is nobody to ask.

### Every way into Done

"Others" are all people who are not this task's approver, the Owner included.

| Way | Others | The approver |
|---|---|---|
| Circle, or "Mark done" | Their part is finished. When the completion mode is satisfied, the approver is asked | Done, as today |
| Status menu, "Move to", board drag | Same as the circle; the card goes back to its place and a message says "Ravi has been asked to approve" | Approves |
| Complete, or Change Status, for ticked tasks | Each is sent for approval. The question before it says how many | Approves them all |
| "Anyone completes" | Asked when the first person finishes | |
| "Everyone completes" | Asked when the last person finishes. "Complete for everyone" is not offered | "Complete for everyone" as today |
| Taking off the last person who hasn't finished, or switching to "Anyone completes" | Waits for approval instead of completing | The same, then Approve |
| Subtasks | Each follows the project's or account's approver like any task (question 3). A choice made on one task counts for that task only | |
| All subtasks done | Changes nothing by itself, as today | |
| Repeating task | The next one appears when this one is **approved** (question 4). It has the same choice; days missed meanwhile are skipped, as today | |
| A rule that moves it to Done | The rule skips that step and its run says why, whoever started it | The same |
| Creating a task straight in Done | It starts in the first Status | As today |
| Offline | Finishing is saved on the phone and always accepted. The approver is asked once it is sent | Checked again when it is sent. Refused if someone else is the approver by then: the task stays open and shows "Not saved" |
| Move to another project | Refused, except for the Owner: they could move it to a project of their own and finish it there | Allowed. The other project's approver counts there |
| Make a copy | The copy starts open and keeps the task's own choice | |
| Linked task in another project | Can't be finished there, as today; it follows the original | |
| Someone outside the project who is assigned | Same as any assignee | |
| An older app version | Refused by the rules (section 5) | Works |

**Two ways stay open, both only for the Owner,** who could change the approver anyway: a Status switched to "Counts as done" or
deleted takes its tasks along, and an import keeps tasks that were done in the file.

**What it does not stop.** Assignees can still archive or delete a task they were given (KD-77). It then isn't done, History
says who did it, and it can be restored. A Member can add a new task, but that one has the project's approver too.

### Words

New in the glossary: **Approver**, **No approver**, **Waiting for approval**, **Approve**, **Send back**, **Sent back**.
With the photo slice: **Needs a photo**, **Waiting for the photo**.

## 4. The photo: separate, and later

A task gets a switch **Needs a photo**, by itself or together with an approver. It is a task setting only. The creator (Owner or
Member) or the project's Owner turns it on; the same people turn it off, but not a creator who is assigned to the task.

Finishing opens "Add a photo to finish": **Take photo** or **Choose photo**.

| Question | Answer |
|---|---|
| What counts? | A **new** picture added while finishing, by the person who finishes. Files and older pictures don't count |
| Camera only? | No, gallery too. The browser has no dependable camera, and we remove a photo's time and place before upload, so "camera only" would promise more than it can keep |
| Several assignees? | "Anyone completes": one photo, from whoever finishes. "Everyone completes": one from each person, with their part |
| Moving to a Done Status, or bulk? | Moving opens the photo sheet. In bulk, tasks that need a photo are skipped: "needs a photo". Rules skip them too |
| Offline, or a slow upload? | Saved on the phone and sent later. Until the picture has arrived, the task says "Waiting for the photo" and is not done. If the upload fails, the tile offers "Try again" as today |
| With an approver? | The approver is asked once the picture has arrived, and sees it beside Approve |
| The photo is deleted? | Before the task is done: that person's part is open again. Afterwards: the task stays done and History keeps who removed it. People must be able to remove a picture of their home |
| No photo is possible? | The approver, or without one the creator or Owner, can finish after "No photo yet. Complete anyway?" |

## 5. Design

**Data.** No migration. Nothing is copied onto tasks, so changing a setting never rewrites them.

| Slice | Where | Field | Meaning |
|---|---|---|---|
| 1 | Task | `approver` | A personId, `'none'`, or missing = same as the project |
| 1 | Task | `approverBy` | Who chose it: a creator may change only their own choice |
| 1 | Project | `approver` | A personId, `'none'`, or missing = same as the Owner's account |
| 1 | Project | `cannotApprove` | Written by the server: people of the project who can't approve now |
| 1 | Task | `sentBack: { by, at, reason }` | The last time it was sent back. The server clears it when the task is done |
| 2 | `people/{pid}/prefs/main` | `approver` | The account setting. Private to that person |
| 2 | Project | `ownerApprover` | Written by the server: the Owner's account setting, where members and rules can read it |
| 3 | Task | `needsPhoto`, `completion.photos: { personId: attachmentId }` | The switch, and the photo each person finished with |
| 3 | Attachment | `uploadedAt` | Set by the uploader's app after the upload. Today nothing is written then |

Assignees outside the project can't read it, so `projectCards` carries the two project fields and who can approve now.

**"Waiting" is not stored.** `completion.doneBy` already says who has finished. A task is waiting when its completion mode is
satisfied, it has an approver and its Status isn't done. So no second state can disagree, and no new kind of Status is needed.
Slice 4 adds `waitingFor` on the task, only to find what waits for one person with one query; readers check the task itself.
Reminders, blocked tasks, repeats, rules and counts all look at "done", so they are right without a change; the exceptions are
listed under Functions.

**Shared code** (`packages/shared`), used by the app, bulk and Functions: `approverOf(task, project)` gives the person and the
level it comes from, `canApprove(person, task, project, members)` adds the Owner's turn, and `finishState(task, project)` says
open, waiting or done.

**Security rules.** They follow the same three levels with one lookup on the task and one on the project, which the task rules
already read. They use the task and project **as they were before the write**, so nobody removes the approver and finishes in one
save.

- Entering a done `statusCategory`, also when creating a task, is only for the approver, while they are an active Owner or
  Member. The Owner passes only when the named person is not; that costs one more read, and only for the Owner.
- `approver` on a task follows the table in section 3. On a project only the Owner writes it; `ownerApprover` only the server.
- `sentBack` is written by the approver only.
- With a photo (slice 3): a person changes only their own entry in `doneBy` and `photos`, and names a live image on this task,
  uploaded by them and different from the one before. The photo and the task are saved together, so this works offline too. An
  assignee who isn't an editor may attach that image; today they can only attach through a comment.

**Functions**

- `planCompletionResolution` already moves a task to Done once everyone it needs has finished. It becomes the one gate: not
  while there is an approver, and not while a photo is missing.
- **A backstop in `onTaskWrite`.** Rules can't look up whether a Status counts as done; they only see what the app says. If
  someone who isn't the approver puts a task in a Done Status under a false label, the server puts it back instead of
  correcting the label, which is what it does today.
- `moveTask` and the bulk job refuse people as in the table above. Rule actions skip with a new reason.
- `onPrefsWrite` copies the account setting to the projects that person owns; `transferOwnership` and new projects set it too.
- When the approver in force changes, one job reads the project's open tasks and asks the new approver, or completes the
  waiting ones when there is none. The same job runs when the named person joins, leaves or changes role.
- `people/reassign.ts` and account deletion also cover the three `approver` fields.
- Repeats and copies carry `approver`. Reminders, the daily summary and Nudge leave out waiting tasks.
- When a task leaves Done, all parts are cleared, so it can't go straight back to waiting.
- Photo: `onAttachmentWrite` checks, when `uploadedAt` appears, that the file really is in Storage, then runs the same gate.

**Inbox and push:** new types `approval_asked` and `approver_changed` (Assignments switch) and `sent_back` (Status switch).
Approval uses today's "completed" type with its own sentence.

**History.** Task: approver set, changed or removed · finished, waiting for approval · approved · sent back, with the reason.
Project: approver set, changed or removed, also when it follows from the Owner's account.

**Older app versions**

| On an older version | What happens |
|---|---|
| Finishing a task that has another approver (circle or Done Status) | The rules refuse it, the task stays open and shows "Not saved" |
| "Mark done" for your part, while others are still open | Works |
| Bulk complete with such a task among others | Only that task is refused; the app already retries smaller groups |
| A new task | Has the project's approver without knowing it |
| Inbox row of a new type | Shows the task's name and opens it |

So someone on an older version can't ask for approval until they update. Nobody can name an approver before the new app is out,
and the update that brings it is marked critical (KD-67), so open apps ask to restart. The order is rules and Functions first,
then the app.

**The main risk:** one write may use 1,000 rule expressions, and the fullest task leaves an assignee about 150, creating a task
about 90, a copy about 60 and one from a template about 45 (data-model.md). Slice 1 starts by measuring the new checks in the
emulator. If they don't fit, the checks on creating move to the server; the check on entering Done stays in the rules.

**Cost:** nothing for a normal change. Changing an approver reads the open tasks of the projects it covers, once.

## 6. Options considered

| Option | Why not |
|---|---|
| Copy the approver onto every task | Changing a project's setting would rewrite all its tasks, and an offline phone would bring the old one back |
| The Owner can always approve as well | KD-94 says only the approver. The Owner still has a way: choose someone else |
| Clear the setting when the approver leaves | Everyone could then finish, and nobody would notice |
| Let an account's approver into all your projects | One setting would quietly open every project, the Personal one too, to that person |
| Apply a project's approver to new tasks only | "Why does this one not need approval?" for as long as old tasks are open |
| A special Status "To approve" on the board | Every project would need one, old projects would have to change, and people rename and delete Statuses |
| A separate button "Ask for approval" | One more thing to learn; people would tap the circle anyway |
| Approve by itself after some days | Then waiting long enough is the way around it |
| Finish and approve only through the server | Would not work offline |
| Send back as a comment | Two notifications for one action, and the reason gets lost in the thread |

## 7. Questions, answered

The owner on KD-94, 2026-12-27: "1. Yes 2. Yes 3. Yes 4. Yes 5. Yes".

1. Must the approver be an Owner or Member of the project, with the Owner approving wherever they are not? **Yes.**
2. When the project or your account names an approver, may only the project's Owner change or remove it on a single task? **Yes.**
3. When a project has an approver, do its subtasks need approval too? **Yes.**
4. When a repeating task needs approval, should the next one appear only once this one is approved? **Yes.**
5. Is the photo still wanted after the approver, from the camera or the gallery? **Yes: both, as slice 3.**

## 8. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **Approver on a project and a task.** Both settings, waiting, Approve, Send back, the Owner's turn, Inbox and push, History, and every way into Done in section 3 | Rules tests for each role, level and way in, with 100 tasks in one save and the fullest task; function tests for the gate, backstop, repeat, rules, move, bulk and an approver who leaves, joins or changes; two people in the browser: finish, send back, finish, approve; offline finish; an older app version against the new rules | Questions 1 to 4 | L |
| 2 | **Approver for everything you own.** The account setting, the copy to your projects, the list of projects where that person can't approve | Function tests for the copy, a new project, a new Owner and "No approver" below it; the three levels together in the browser | 1 | M |
| 3 | **Needs a photo.** The switch, the photo sheet, waiting for the upload, one photo per person, attaching by assignees from outside the project | Rules tests for a wrong, old, deleted or someone else's picture; offline and interrupted upload on the Pixel; a deleted photo before and after done; with and without an approver | 1, question 5 | M |
| 4 | **Less to remember.** A filter "Waiting for approval", a line in the daily summary for approvers, and Nudge reaching the approver | The summary counts only what you can approve | 1 | M |

Slices 1 and 2 together are KD-94. Every slice is also checked in light, dark and at 200% text, with a screen reader, on the
Pixel and in the browser, in all four languages, and gets tour steps. The clock on the circle always comes with words, never
colour alone.

## 9. Decisions

Approved by the owner on 2026-12-27. Also in features/decisions-log.md.

1. A named approver can be set on the account, a project or a task. The nearest level that says something wins, and "No
   approver" is a choice of its own.
2. Only the approver moves a task into a Status that counts as done, the project's Owner included.
3. The approver is an Owner or Member of the project. Wherever the named person can't approve, the project's Owner does.
4. When the project or account names an approver, only the project's Owner changes or removes it on a single task.
5. Subtasks follow the project's or account's approver like any task.
6. The next task of a repeat appears once this one is approved.
7. The photo is a separate part, from the camera or the gallery, built as slice 3.

## 10. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | KD-94, approver on a project and a task | Merged ([#109](https://github.com/karanshah229/karyavali/pull/109)) | | |
| 2 | KD-94, approver for everything you own | Merged ([#113](https://github.com/karanshah229/karyavali/pull/113)) | | The three levels together in the browser and the look on screens are still to check |
| 3 | KD-91, needs a photo | Merged ([#114](https://github.com/karanshah229/karyavali/pull/114)) | | An upload that is offline or interrupted, the camera and the look on screens are still to check on a phone |
| 4 | KD-91, less to remember | In review | | The look on screens, a screen reader and two people in the browser are still to check |

## Changelog

- 2026-12-26 · Draft opened and sent for review.
- 2026-12-26 · KD-94 added: a named approver on the account, project or task replaces "the creator or the Owner approves". The
  photo is its own part. New questions replace the first five.
- 2026-12-27 · Approved by the owner with all five defaults.
- 2026-12-27 · Slice 1 built. The rule checks fit in the 1,000 expressions, so creating stays checked by the
  rules too. An approver of one task is chosen right after creating it, not while creating. A task's
  own choice does not go along to another project.
- 2026-12-27 · Slice 2 built. The account names someone from the projects you own. That person gets one Inbox row for all of
  them, not one for each project.
- 2026-12-27 · Slice 3 built. The server marks a part done once the photo is there, so the approver, reminders and
  History needed no second state. A creator who is assigned can't go without a photo either. Only who may go without one
  moves the task to another project.
- 2026-12-27 · Slice 4 built. To find what one person can approve without a query per project, the server notes on a waiting task
  who it waits for (`waitingFor`). It is only for finding: `completion.doneBy` still decides. My Tasks gets "Waiting for my
  approval" besides the filter in a project, because an approver of many projects would have to open each one.
