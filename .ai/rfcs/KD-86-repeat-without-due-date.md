# KD-86 · Repeating tasks have no due date

**Task:** KD-86 · **Status:** Released · **Started:** 2026-12-26 · **PR:** [#77](https://github.com/karanshah229/karyavali/pull/77) (first draft) · **Approved:** 2026-12-30

**A task that repeats has no due date.** Choosing a repeat never sets one, and takes off the one there is. When you finish
the task, the next one appears on its next day, not at once. It is never overdue. The dates of the tasks that repeat today
are removed when this goes live; the old dates are kept, so they can be put back.

## 1. Problem

The owner on KD-86: a repeating task should not get an automatic due date; the repeat should not be in the Due date row but
in a row of its own; "Due date and repeate are separate concepts". And on 2026-12-30: "I don't think due date as concept
itself should exist on repeatable tasks it makes no sense".

When this was written, the app tied the two together in three places:

- **Choosing a repeat sets the due date to today** when the task has none.
- **Removing the due date stops the repeat.**
- **The repeat is shown and changed inside Due date.** Slice 1 gave it a row of its own.

So a small daily habit that was missed once shows "Yesterday · Overdue" in red.

## 2. Goals and non-goals

Goals:

- A task has a due date or a repeat, never both.
- A repeating task comes back on the right day and never piles up.
- The days stay: what was due on a Friday and repeats every week still comes on Fridays.

Non-goals:

- A reminder or a time of day for a repeat.
- Counting repeating tasks in the daily summary.
- Showing future repeats in the Calendar.
- Repeat while writing a new task (it is offered once the task exists, as today), in templates or in import and export.
- Changing the repeat of several tasks at once.

Inventory row touched: E6 (repeating tasks).

## 3. What the user sees

![Mockups: task page and My Tasks, light and dark](KD-86-repeat-without-due-date/mockup.png)

**The picture is older than the decision.** What differs now: while a task repeats there is **no Due date row**, so it is
gone from the second and the fourth picture, and the third one ("both, each on its own row") doesn't exist.

### On the task page

- **Repeat** is a row of its own: "Every day", or "Never". People who can't edit the task see it only when the task repeats.
- **Due date** is hidden while the task repeats. Set Repeat to "Never" and the row is back, empty.
- Choosing a repeat on a task with a due date takes the date off. The schedule counts from that day.
- "Sets the due date to today." and "Removing the date stops the repeat." are gone.

### An example, day by day

"Water the plants", every day:

| Day | What you do | What you see |
|---|---|---|
| Monday | Set Repeat to "Every day" | The task is there. No date, nothing red |
| Monday evening | Finish it | It is done. Its Repeat row says "Next one appears tomorrow" |
| Tuesday | Nothing | A new one is there in the morning |
| Wednesday | Nothing | The same one is still there. No second one, nothing red |
| Thursday | Finish it | Done. The next one appears on Friday |

### Before and after

| | Before, with a due date | Now |
|---|---|---|
| Next one is made | At once when you finish this one, with its next date | On its next day, shortly after midnight |
| You didn't finish the last one | It stays, overdue; no second one | It stays, not overdue; no second one |
| You finish it late | Missed days are skipped | Missed days are skipped |
| You finish it early | The next one is for the day after that date | The same: the day you were early for doesn't come again |
| Overdue | Yes, after its date | Never |
| My Tasks | Overdue, Today or Upcoming | "No due date", with the repeat icon and "Every day" |
| Reminder and daily summary | Yes | No, both go by the due date |
| Calendar | On its date | In the "No due date" list |
| Filter "Due date" | By its date | "No date" |

**Why not at once?** Without a date, today's and tomorrow's task look the same. Finish "Water the plants" at 8:00, and it
would be back at 8:00, as if you hadn't done it.

### Other cases

- **Every two weeks on Monday:** the schedule counts from the day the task was due, else from the day you set the repeat.
  "Count from" stays, with "Fixed schedule" in place of "Due date".
- **You reopen a finished task before the next one appears:** that next one is called off. Finishing it again plans it
  again, so there are never two.
- **You reopen it after the next one appeared:** the next one stays, and finishing it again makes no other, as before.
- **You delete the finished task before the next one appears:** the repeat ends; restoring it plans the next one again.
  The question before deleting says so, as today. Archiving it doesn't end the repeat.
- **You want to stop while waiting:** set Repeat to "Never" on the finished task.
- **You change the repeat while waiting:** the next day is worked out again, from the day you finished it.
- **Ends "On a date" or "After a number of times":** work as today.
- **Subtasks:** the open ones come along when the next one appears, unchecked and without dates, as today. What you change
  on the finished task or its subtasks until then comes along too. A subtask of a repeating task can have a due date.
- **Start date:** stays, and moves by as many days as the schedule, as today.
- **Archived project:** no next one appears. After "Unarchive" it comes on the next day of the schedule.
- **Linked tasks:** show the finished task until the next one appears, then follow the new one.
- **Rules:** a next task doesn't start rules, as today. A rule that sets a due date has no effect on a repeating task.
- **Make a copy and Move to project:** the repeat comes along, also while it waits.
- **Due date for several tasks:** skips repeating ones and says so.

### Your repeating tasks today

Their due dates are removed once, when the app with slice 3 is live. Open and archived ones lose the date and keep their
days. Finished ones keep the date they had: they are over. The old dates are saved on the tasks and can be put back.

## 4. Design

**Data**

| Where | What | For |
|---|---|---|
| `recurrence.anchor.on` | The schedule day this task stands for (`YYYY-MM-DD`) | Counting on without a due date. When a due date is taken off, it takes that day |
| `nextRepeatAt` on a finished task, server only | When the next one is to be made: the start of that day in the repeat's time zone | Finding what is due |
| `nextRepeatFrom`, server only | When the task was finished | Working it out again when the repeat changes |
| `dueBeforeRepeat`, server only | The due date the one-off job took off | Its undo |
| `_settings/repeats` `{noDueDate}`, server only | The dates have been removed in this Firebase project | From when on the server takes a due date off a repeating task |

`nextRepeatAt` stands beside `recurrence`, not in it: the security rules list the fields allowed inside `recurrence`, and
apps already installed write it back whole.

**Security rules:** no change. `anchor` may hold the new field, a repeat is already allowed without a date, and a field that
isn't on the client's list can't be written by it.

**Functions**

- `planTaskFixes` no longer clears the repeat of a task without a due date.
- `planRepeatFixes` (`functions/src/tasks/repeat-plan.ts`), on every write of a repeating task: keeps `anchor.on` (only the
  write that set the repeat falls back to its own day; events may come in any order); sets
  `nextRepeatAt` when the task is finished and clears it when it is reopened, deleted or stopped; and, once `noDueDate` is
  on, takes a due date off.
- The next day is the first one on the schedule **after both** `anchor.on` and the day it was finished (`nextRepeatDay`,
  shared). "Completion date" counts from the day it was finished.
- `makeDueRepeats` (`tasks/recurrence.ts`) runs in the 15-minute job of the daily summary and makes what is due, with the
  code and the fixed IDs of today (`{series}_r{n}`), so running twice makes one task. It makes it only if the task is still
  the version it read, and clears `nextRepeatAt` last, so a run that stops halfway is finished by the next one.
- History compares the schedule without `anchor.on`. "Next one created" is recorded without a date.
- One new index, on `nextRepeatAt` across projects. An empty check costs one read, so about 100 a day.

**Until the dates are removed nothing changes:** a repeating task that has a due date gets its next one at once, with the next
date. That is why slice 2 can go out alone.

**Older app versions** (up to 0.7.0)

| On an older version | Before the dates are removed | After |
|---|---|---|
| Choosing or changing a repeat, which sets the due date to today | As always | The server takes the date off a moment later and counts from that day. The repeat stays |
| Setting a due date on a repeating task | As always | The same: taken off, and the schedule counts from that day |
| Finishing a task with a date, also offline | The next one at once | The date goes and the next one comes on its day. Both ways use the same ID, so there is never a second one |
| "No date" on a repeating task | Stops the repeat, as that version says it will | The same; it offers this only where it still sees a date |
| Opening a repeating task without a date | Works: Due date says "Add" | The same |
| History of the next one | "Next one created: HOME-13, due 8 Dec" | "Next one created: HOME-13, due", with nothing after it |

A date the server takes off is in History ("removed the due date"), with the person whose change it was. It starts no rules.
A finished task that still has its date is left alone, unless this very change finishes it or sets its repeat: an old task
must not suddenly bring a next one.

**The one-off job** (`functions/src/tasks/repeat-dates.ts`, `npm run repeat:dates`)

- A dry run by default; it prints counts only.
- Takes the date off every repeating task that is not finished, sets `anchor.on` from it and keeps it in `dueBeforeRepeat`.
  Turns `noDueDate` on, then goes through the tasks once more for what was written meanwhile.
- Leaves finished tasks alone, whether their next one exists or not.
- No History, notifications or rules: it is one decision for all tasks, and nobody edited each of them.
- `--undo` turns `noDueDate` off first and puts the dates back on tasks that are still open and still repeat. Tasks finished
  or made since go on without one.
- **After the job, don't go back to functions from before slice 2:** they stop the repeat of every task without a due date.
  Undo the job, or repair forward.

**Order of release:** index, functions (both now; nothing changes), then the app of slice 3, then the job.

## 5. Options considered

| Option | Why not |
|---|---|
| Repeat with or without a due date, as you like (the first draft) | The owner: a due date makes no sense on a repeating task |
| Make the next one at once, without a date | The task is back the moment you finish it |
| Make it at once, but hide it until its day | Older versions would show it at once, and every list, count and search would need to know about hidden tasks |
| Make a new one every day, finished or not | Missed days pile up |
| Keep a hidden due date | It would still turn up as overdue, in reminders and in filters |
| The server takes dates off from the first day of slice 2 | Dates would vanish in the app of today, which still says it sets them; and the undo would be undone |

## 6. Open questions

None. Answered on 2026-12-30:

1. The next one appears on its next day, not at once: "Yes".
2. Where it is in My Tasks: "No due date section if due does not exist. [...] in this case the task should be in no due date
   section".
3. Should current repeating tasks keep their due dates until removed by hand: "Remove dates".

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size | Touches |
|---|---|---|---|---|---|
| 1 | Repeat as its own row on the task page | The Due date row shows only the date; Repeat opens its choices directly. Everything else is as before | none | S | App only |
| 2 | Server: repeats without a due date, and the job that removes the dates | Tests for daily, every two weeks, month end, both kinds of "Count from", finishing late and early, reopening, deleting, archived project, both ends, clock changes, running twice, older apps, the job and its undo. Nothing changes on screen | Question 1 | M | Shared code, Functions, one index |
| 3 | App: a repeating task has no due date; then the job | See below | 1; 2 released | M | App, and the shared bulk code that the server's bulk jobs also use |

Slices 1 and 3 are also checked in light, dark and at 200% text, with a screen reader, on the Pixel and in the browser, in
all four languages, and get tour pictures.

### What slice 3 changes

Paths are under `apps/mobile/src/` unless they say otherwise. "Repeats" means `stillRepeats(task.recurrence)`
(shared): a finished or reopened task whose next one exists doesn't repeat any more, and keeps its Due date row.

| What | Where |
|---|---|
| Choosing a repeat writes `recurrence`, with `buildRecurrence({..., withoutDue: true})`, and `dueAt: null`, `dueHasTime: false`, `dueDate: null` in **one** write. `due` is the task's date, else its `anchor.on`, else today | `features/tasks/domain/repeat.ts` (`recurrenceFor`), `features/tasks/components/repeat-sheet.tsx` (`onSetDue` goes), `features/tasks/data/task-actions.ts`, `data/repeat.ts`, `packages/shared/src/recurrence.ts` (`setRepeat`) |
| Labels and the checked option ("Every week on Friday") come from `anchor.on` when there is no date: `presetOf` calls it "Custom" today | `features/tasks/components/repeat-pages.tsx`, `packages/shared/src/recurrence.ts` (`presetOf`) |
| "Count from": "Fixed schedule" for "Due date"; "Sets the due date to today." goes | `features/tasks/components/repeat-pages.tsx`, `features/tasks/m3-strings.ts` and `.hi`, `.fr`, `.de` |
| No Due date row while the task repeats, also not under "Add details". On a finished one that waits, the Repeat row stays, can be set to "Never" and says "Next one appears tomorrow" (`nextRepeatAt`). Offline: "Next one is planned when you're online." | `features/tasks/screens/task-detail-screen.tsx` (`showRepeatRow`, `NextOccurrenceLine`), the same strings |
| `repeats`, `keepDate` and the footnotes of the date sheet go, with `repeating` in `editTask` | `features/tasks/components/date-sheet.tsx`, `data/mutations.ts`, `packages/shared/src/contracts.ts`, `features/board/components/use-task-pickers.tsx`, `features/bulk/hooks/use-bulk-fields.tsx`, `features/my-tasks/components/my-tasks-calendar.tsx` |
| Repeat icon, with "Every day", where there is no date | `features/tasks/components/task-row.tsx`, `features/board/components/task-card.tsx` and `features/board/domain/card.ts`, the Table's Due cell (`features/board/components/table-parts.tsx`), `features/board/components/calendar-view.tsx` |
| A repeating task can't be dragged to a day, and has no "Change due date" in menus | `features/board/components/calendar-view.tsx`, `features/my-tasks/components/my-tasks-calendar.tsx`, `features/board/components/use-task-pickers.tsx` |
| Due date for several tasks skips repeating ones (`repeats` for everyone, new text); `stopsRepeat` goes. The server's bulk jobs use this code, so **Functions are deployed again** | `packages/shared/src/bulk.ts`, `features/bulk/hooks/use-bulk-run.tsx`, `features/bulk/strings.ts` and `.hi`, `.fr`, `.de` |
| History "Next one created: HOME-13" without "due" when there is no date | `features/history/domain/history-sentences.ts`, `packages/shared/src/history.ts`, `features/history/strings.ts` and `.hi`, `.fr`, `.de` |
| Docs and flows | `.ai/design/ux-spec.md` 12A.14, 12.4.9 and T5; `apps/mobile/maestro/flows/m3-time-repeat.yaml`, `kd60-bulk-fields.yaml`, tour step 252 and a new one for a waiting task |

After its release: `npm run repeat:dates`, dry run, then `--write`.

## 8. Decisions

By the owner on 2026-12-30. Also in features/decisions-log.md.

1. The next task appears on its next day, not at once.
2. A repeating task has no due date. It is in "No due date"; no reminder, no overdue, not in the daily summary.
3. The due dates of current repeating tasks are removed.

Calls made while building slice 2:

1. The days of a repeat stay: the schedule counts from the day the task was due.
2. Nothing changes until the job runs; it turns the new behaviour on, and its undo turns it off.
3. A due date from an older app is taken off, not refused: refusing would lose the whole change, with the repeat in it.
4. The job leaves finished tasks alone and writes no History.
5. Subtasks keep due dates of their own; start dates stay and move with the schedule.

Calls made while building slice 3:

1. A repeating task that still has a date (before the job, or from an older app) shows it in a read-only Due date row, so
   nothing is hidden or lost. Choosing a repeat again takes it off.
2. `keepDate` stays in the date sheet for one case that the rules refuse: an assignee who is no Member, on a task whose next
   one exists. The text no longer speaks of the repeat.
3. A new repeat gets a series ID of its own. With the task's ID, a task that repeated before would find its old next one and
   never make a new one.
4. Changing "Count from", or tapping the option that is set, keeps the days ("the 31st" stays the 31st in February).
5. No undo message after choosing a repeat: the app has no such pattern.
6. The functions are not deployed again: section 7 expected it for `bulk.ts`, but the server uses only its constants.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | Repeat row | Released 2026-12-26 | commit fd3e0150 | |
| 2 | Server | Released 2026-12-31 | commit 2575b45a | |
| 3 | App | Released 2026-12-31 | commit 08d707fd | No functions to deploy: their bundle is the same with and without this slice. The job ran on prod after it: 4 dates removed, kept for the undo |

## Changelog

- 2026-12-26 · Draft opened and sent for review.
- 2026-12-30 · Approved with changes: a repeating task has no due date at all, and the dates of current ones are removed.
  Rewritten for that; "with a due date" is only what older apps and not yet converted tasks do.
- 2026-12-30 · Slice 2 built. New against the draft: `nextRepeatFrom`, `dueBeforeRepeat`, the switch `_settings/repeats`,
  and the one-off job with its undo.
- 2026-12-31 · Slice 3 built. Differences from section 7 are in section 8.
- 2026-12-31 · Released, and the dates of the current repeating tasks removed.
