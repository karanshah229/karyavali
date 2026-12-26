# KD-91 · Finish a task only with approval, or with a photo

**Task:** KD-91 · **Status:** In review · **Started:** 2026-12-26 · **PR:** [#94](https://github.com/karanshah229/karyavali/pull/94) · **Approved:** (date)

A task gets two switches: **Needs approval** and **Needs a photo**. With approval on, the people doing the work say they are
finished, and the task counts as done only when its creator or the project's Owner approves. With a photo on, a new photo is
part of finishing. Both are off unless someone turns them on, and every other task works exactly as today.

## 1. Problem

A user of the app asked for "completion only on approval or photo based". Someone gives work to family, staff or helpers and
wants to check it, or see proof, before it counts as done. Today anyone who can change a task's Status can finish it, and the
person who gave the work finds out afterwards. The only answer is to reopen the task, which gives no reason.

**This is new scope.** Two earlier decisions are close to it, so the owner has to approve it:

| Decision | How this fits |
|---|---|
| "Anyone completes" and "Everyone completes" are the only two completion modes (2026-12-05) | They stay the only two. They say **who** has to finish; the new switches say **what else** is needed |
| No rules about moving between Statuses, no required fields (E2 and E4, OUT) | Both stay OUT in general. This is one exception, only for entering Done, only on tasks where it is on |

## 2. Goals and non-goals

Goals:

- The person who gave the work decides when it is done, or gets a photo of it.
- No way around it by accident: board, bulk, rules, repeats and older app versions all follow it.
- Nobody is stuck: there is always someone who can approve.

Non-goals:

- Choosing a named approver, several approvers, or approval in steps.
- Approving by itself after some days.
- Camera only, checking what is in the photo, or proof of where and when it was taken.
- A photo for each checklist item; video or files as proof.
- Forcing it on a whole project. Slice 3 adds a default for new tasks, which can be turned off per task.
- Showing it in templates, CSV or JSON files.

Inventory: new row F13 "Needs approval / needs a photo"; touches B7, F12 and L3.

## 3. What the user sees

![Mockups: setting it, waiting, approving, sent back, adding the photo; light and dark](KD-91-approval-or-photo/mockup.png)

The names and the task are made up.

```mermaid
flowchart LR
  A[Open] -->|Assignee finishes, with a photo if needed| B{Needs approval?}
  B -->|No| D[Done]
  B -->|Yes| C[Waiting for approval]
  C -->|Approve| D
  C -->|Send back, with a reason| A
```

### Turning it on

"Add details" gets **To finish**, which opens a sheet with the two switches. Once one is on, the task shows a row
"To finish · Photo and approval". Both can be on together. Everyone sees the row, so nobody is surprised at the end.

| Who | Turn it on | Turn it off |
|---|---|---|
| Project Owner | Yes | Yes |
| The task's creator, Owner or Member of the project | Yes | Yes, unless assigned to the task |
| Everyone else, assignees included | No | No |

### Approval

**Who approves:** the task's creator, and the project's Owner. The creator approves only while they are an Owner or Member and
are not assigned to the task or to a task above it. The Owner always can.

| Question | Answer |
|---|---|
| Can I approve my own work? | No, except the Owner, who has nobody above them. If the creator is also an assignee, the Owner approves |
| What if an approver does the work themselves? | They tap the circle and it is done. No second step |
| Who gets asked? | The creator, in the Inbox and by push. The Owner instead when the creator can't approve |
| The creator leaves, or deletes their account? | The Owner approves. A project always has one Owner |
| Nobody answers? | It stays waiting. The Owner can step in. Slice 3 adds a line in the daily summary and lets assignees nudge the approver |

**Step by step:**

1. The assignee taps the circle. It shows a clock, and the task says "Waiting for approval". It keeps its Status and place on
   the board. In their My Tasks it moves to "Waiting on others", which exists today, and reminders for it stop. Tapping again
   takes it back.
2. The approver sees "Asha has finished this" at the top of the task, with **Approve** and **Send back**. Tapping the circle,
   or moving the task to a Done Status, approves too.
3. **Approve:** the task moves to the first Done Status. The assignees hear "Ravi approved: Clean the kitchen".
4. **Send back:** asks "What still needs doing?" (optional, up to 500 characters). The task is open again and everyone's part
   is cleared. Those who had finished get an Inbox row and a push, and the reason stays at the top until they finish again.

**With several assignees** the modes decide when it is sent: "Anyone completes" when the first one finishes, "Everyone
completes" when the last one does.

### Photo

Tapping the circle opens "Add a photo to finish": **Take photo** or **Choose photo**.

| Question | Answer |
|---|---|
| What counts? | A **new** picture added while finishing, by the person who finishes. Files and older pictures don't count |
| Camera only? | No, gallery too. The browser has no dependable camera, and we remove a photo's time and place before upload, so "camera only" would promise more than it can keep |
| Several assignees? | "Anyone completes": one photo, from whoever finishes. "Everyone completes": one from each person, with their part |
| Offline, or a slow upload? | It is saved on the phone and sent later. Until the picture has arrived, the task says "Waiting for the photo" and is not done. If the upload fails, the tile offers "Try again" as today |
| Photo and approval? | The approver is asked once the picture has arrived, and sees it beside Approve |
| The photo is deleted before the task is done? | That person's part is open again |
| It is deleted afterwards? | The task stays done. History keeps who removed it and when. People must be able to remove a picture of their home |
| No photo is possible? | The creator or Owner can finish it without one, after "No photo yet. Complete anyway?" |

### Every other way to finish a task

"Others" are people who can't approve this task.

| Way | What happens for others | For an approver |
|---|---|---|
| Move to a Done Status (drag, pill, "Move to") | Approval: same as tapping the circle, and the card goes back to its place. Photo: opens the photo sheet | Done |
| Complete, or Change Status, for ticked tasks | Approval: each is sent for approval. Tasks that need a photo are skipped: "needs a photo" | Approves them all. Asks once if photos are missing |
| "Complete for everyone" by a non-assignee | Not offered | As today |
| Taking off the last person who hasn't finished, or switching to "Anyone completes" | Waits for approval instead of completing | The same, then Approve |
| A rule that moves it to a Done Status | The rule skips that step and its run says why, whoever started it | The same |
| All subtasks done | Changes nothing by itself, as today. A subtask has its own switches | |
| Linked task in another project | Can't be finished there, as today; it follows the original | |
| Move to another project | Refused: they could move it to a project they own and approve it there | Allowed. The Owner there can then approve |
| Import | Imported tasks have it off | |
| Someone outside the project who is assigned | Same as any assignee. They may add the photo, which needs a rule change (section 4) | |
| Repeats | The next task has the same switches. It appears when this one is **approved**; days missed meanwhile are skipped, as today | |
| Make a copy | The copy has the same switches. Whoever copies is its creator, so they approve the copy, not the original | |
| Owner makes a Status count as done, or deletes one | | Tasks in it become done, as today. It is the Owner's choice |

**What it does not stop.** Assignees can still archive or delete a task they were given (KD-77). It then isn't done, History
says who did it, and it can be restored. A Member can also make a new task without the switches. This is for people who work
together, not a lock against someone who wants to cheat.

### Words

New in the glossary: **To finish**, **Needs approval**, **Needs a photo**, **Waiting for approval**, **Waiting for the
photo**, **Approve**, **Send back**, **Sent back**.

## 4. Design

**Data.** No migration. A task without the new fields works as today.

| Where | Field | Meaning |
|---|---|---|
| Task | `needs: { approval, photo }` | The switches. Missing means both off |
| Task | `completion.photos: { personId: attachmentId }` | The photo each person finished with |
| Task | `sentBack: { by, at, reason }` | The last time it was sent back. The server clears it when the task is done |
| Attachment | `uploadedAt` | Set by the uploader's app after the upload. Today nothing is written then |
| Project (slice 3) | `defaultNeeds` | The start value for new tasks |

**"Waiting" is not stored.** `completion.doneBy` already says who has finished. A task is waiting for approval when its
completion mode is satisfied, `needs.approval` is on and its Status isn't done. So there is no second state that can
disagree, and no new kind of Status. Reminders, blocked tasks, repeats, rules and counts all look at "done", so they are
right without a change; the exceptions are listed under Functions.

**Shared code** (`packages/shared`): `canApprove(task, person, role)`, `finishState(task)` and what a tap means. The app,
bulk plan and functions use the same three.

**Security rules.** For a task with `needs`, a write by someone who can't approve must:

- not enter a done `statusCategory`;
- not change `needs` or `sentBack`;
- change only their own entry in `doneBy` and `photos`. Today a Member can write anyone's;
- when a photo is needed, name a live image on this task, uploaded by them, different from the one they used before. The photo
  and the task are saved together, so this also works offline.

Also: turning `needs` on follows the table in section 3; a task can't be created with `needs` and already done; and an assignee
who isn't an editor may attach an image to a task that needs one. Today they can only attach through a comment.

**Functions**

- `planCompletionResolution` already moves a task to Done once everyone it needs has finished. It becomes the one gate: not
  while approval is needed, and not while a photo is missing.
- `onAttachmentWrite`: when `uploadedAt` appears, checks that the file really is in Storage, then runs the same gate. When a
  photo in use is deleted before the task is done, it clears that person's part.
- **A backstop in `onTaskWrite`.** Rules can't look up whether a Status counts as done; they only see what the app says. If
  someone who can't approve puts such a task in a Done Status under a false label, the server puts it back instead of
  correcting the label, which is what it does today.
- `moveTask` and the bulk job refuse people who can't approve. Rule actions skip with a new reason.
- Repeats, copies and moves carry `needs`. Reminders, the daily summary and Nudge leave out tasks waiting for approval.
- When a task with `needs` leaves Done, all parts and photos are cleared, so it can't go straight back to waiting.

**Inbox and push:** two new types, `approval_asked` (Assignments switch) and `sent_back` (Status switch). Approval uses today's
"completed" type with its own sentence. Bulk approval sends one row per person, as other bulk changes do.

**History:** turned the switches on or off · finished, waiting for approval · approved · sent back, with the reason ·
finished with photo.jpg · completed without a photo.

**Older app versions**

| On an older version | What happens |
|---|---|
| Finishing such a task (circle or Done Status) | The rules refuse it, the task stays open and shows "Not saved" |
| "Mark done" for your part, when others are still open | Works, unless a photo is needed |
| Bulk complete with such a task among others | Only that task is refused; the app already retries smaller groups |
| Inbox row of a new type | Shows the task's name and opens it |
| Creating, editing, all other tasks | As today |

Nobody can turn the switches on before the new app is out, and the update that brings them is marked critical (KD-67), so
open apps ask to restart. The order is rules and functions first, then the app.

**The main risk:** one write may use 1,000 rule expressions, and the fullest task leaves an assignee about 150, creating a task
about 90 and a copy about 60 (data-model.md). Slice 1 starts by measuring the new checks in the emulator. If they don't fit,
the checks on creating move to the server; the check on entering Done stays in the rules.

**Cost:** one extra read per finish with a photo, and one or two function runs. Nothing for other tasks.

## 5. Options considered

| Option | Why not |
|---|---|
| Two more completion modes, "On approval" and "With photo" | Neither could be combined with "Everyone completes", nor with each other |
| A special Status "To approve" on the board | Every project would need one, old projects would have to change, and people rename and delete Statuses |
| Let it be done at once, and let the creator reopen it | That is today. Repeats, rules and blocked tasks would already have moved on |
| Any Member can approve | Two helpers could approve each other's work |
| A named approver per task | One more person to choose on every task, and one who can leave. Can be added later |
| Approve by itself after some days | Then waiting long enough is the way around it |
| Finish and approve only through the server | Would not work offline |
| Send back as a comment | Two notifications for one action, and the reason gets lost in the thread |

## 6. Open questions

1. Is this in scope as described: two switches beside the two completion modes, off unless turned on? **[yes]**
2. Do the task's creator and the project's Owner approve, with nobody but the Owner approving their own work? **[yes]**
3. May the photo come from the gallery as well as the camera? **[yes, both]**
4. When a repeating task needs approval, should the next one appear only once this one is approved? **[yes]**
5. Approval first, then the photo? **[yes, approval is slice 1]**

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **Needs approval.** The switch, waiting, Approve, Send back, Inbox and push, History, and every way to finish in section 3 | Rules tests for each role and each way in, with 100 tasks in one save and the fullest task; function tests for the gate, backstop, repeat, rules, move and bulk; two people in the browser: finish, send back, finish, approve; offline finish; an older app version against the new rules | Questions 1, 2, 4, 5 | L |
| 2 | **Needs a photo.** The switch, the photo sheet, waiting for the upload, one photo per person, attaching by assignees from outside the project | Rules tests for a wrong, old, deleted or someone else's picture; offline and interrupted upload on the Pixel; a deleted photo before and after done; both switches together | 1, question 3 | M |
| 3 | **Less to remember.** Project default for new tasks (Owner only), a filter "Waiting for approval", a line in the daily summary for approvers, and Nudge reaching the approver | New tasks and subtasks start with the default; the summary counts only what you can approve | 1 (2 for the photo default) | M |

Slice 1 is useful by itself: helpers can already add pictures in a comment, and the approver looks before approving. Every slice
is also checked in light, dark and at 200% text, with a screen reader, on the Pixel and in the browser, in all four languages,
and gets tour steps. The clock on the circle always comes with words, never colour alone.

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | To do | | |
| 2 | | To do | | |
| 3 | | To do | | |

## Changelog

- 2026-12-26 · Draft opened and sent for review.
