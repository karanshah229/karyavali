# KD-86 · Repeating tasks without a due date

**Task:** KD-86 · **Status:** In review · **Started:** 2026-12-26 · **PR:** [#77](https://github.com/karanshah229/karyavali/pull/77) · **Approved:** (date)

**Yes, a task can repeat without a due date.** Repeat gets its own row under Due date, and choosing a repeat no longer
sets a date. When you finish such a task, the next one appears on its next day, not at once. Without a due date it is
never overdue. Your repeating tasks keep the dates they have until you remove them.

## 1. Problem

The owner on KD-86: a repeating task should not get an automatic due date; the repeat should not be in the Due date row but
in a row of its own; "Due date and repeate are separate concepts".

Today the app ties the two together in three places:

- **Choosing a repeat sets the due date to today** when the task has none.
- **Removing the due date stops the repeat.**
- **The repeat is shown and changed inside Due date:** an icon in the row, a small line under it, and "Repeat" in the due
  date sheet.

So a small daily habit that was missed once shows "Yesterday · Overdue" in red.

## 2. Goals and non-goals

Goals:

- Repeat and Due date can each be set, changed and removed without touching the other.
- A repeating task without a due date comes back on the right day and never piles up.
- Tasks that repeat **with** a due date work exactly as today.

Non-goals:

- A reminder for tasks without a due date, or a time of day for a repeat.
- Counting them in the daily summary.
- Showing future repeats in the Calendar.
- Repeat while writing a new task (it is offered once the task exists, as today), in templates or in import and export.
- Changing the repeat of several tasks at once.

Inventory row touched: E6 (repeating tasks).

## 3. What the user sees

![Mockups: task page and My Tasks, light and dark](KD-86-repeat-without-due-date/mockup.png)

### On the task page

- **Due date** shows only the date.
- **Repeat** is the next row: "Every day", or "Never". Tapping it opens the repeat choices directly. People who can't edit
  the task see the row only when the task repeats.
- Repeat leaves the due date sheet and the "Add details" menu, as it now has a place of its own.
- "Sets the due date to today." and "Removing the date stops the repeat." are gone, because neither happens any more.

### An example, day by day

"Water the plants", every day, no due date:

| Day | What you do | What you see |
|---|---|---|
| Monday | Set Repeat to "Every day" | The task is there. No date, nothing red |
| Monday evening | Finish it | It is done. Its Repeat row says "Next one appears tomorrow" |
| Tuesday | Nothing | A new one is there in the morning |
| Wednesday | Nothing | The same one is still there. No second one, nothing red |
| Thursday | Finish it | Done. The next one appears on Friday |

### With and without a due date

| | With a due date (as today) | Without a due date (new) |
|---|---|---|
| Next one is made | At once when you finish this one, with its next date | On its next day, shortly after midnight |
| You didn't finish the last one | It stays, overdue; no second one | It stays, not overdue; no second one |
| You finish it late | Missed days are skipped | Missed days are skipped |
| Overdue | Yes, after its date | Never |
| My Tasks | Overdue, Today or Upcoming | "No due date", with the repeat icon and "Every day" |
| Reminder and daily summary | Yes | No, both go by the due date |
| Calendar | On its date | In the "No due date" list |
| Filter "Due date" | By its date | "No date" |

**Why not at once?** Without a date, today's and tomorrow's task look the same. Finish "Water the plants" at 8:00, and it
would be back at 8:00, as if you hadn't done it.

### Other cases

- **You add a due date later:** from then on it works as "with a due date".
- **You remove the due date:** it goes on repeating. The day it was due stays the day the schedule counts from.
- **Every two weeks on Monday:** the schedule counts from the day you set it. "Count from" stays, with "Fixed schedule" in
  place of "Due date" while the task has none.
- **You reopen a finished task before the next one appears:** that next one is called off. Finishing it again plans it
  again, so there are never two.
- **You delete the finished task before the next one appears:** the repeat ends. The question before deleting says so, as
  today. Archiving it doesn't end the repeat.
- **You want to stop while waiting:** set Repeat to "Never" on the finished task.
- **Ends "On a date" or "After a number of times":** work as today.
- **Linked tasks:** show the finished task until the next one appears, then follow the new one.
- **Rules:** a next task doesn't start rules, as today.
- **Make a copy and Move to project:** the repeat comes along, with or without a date.
- **"No date" for several tasks:** no longer warns that some stop repeating, because they don't.

### Your repeating tasks today

Nothing changes by itself. Some of their dates were set by the app and some by people, and nothing stored tells them apart
for certain. To take a date off: Due date, "No date". For many: select them, "Due date", "No date". The repeat stays.

## 4. Design

**Data.** No existing task is changed. Two additions:

| Where | What | For |
|---|---|---|
| `recurrence.anchor.on` | The schedule day this task stands for (`YYYY-MM-DD`) | Counting on when there is no due date. When a due date is removed, it takes that date |
| `nextRepeatAt` on a finished task, written by the server only | When the next one is to be made: the start of that day in the repeat's time zone | Finding what is due |

`nextRepeatAt` stands beside `recurrence`, not in it: the security rules list the fields allowed inside `recurrence`, and
apps already installed write it back whole.

**Security rules:** no change. `anchor` may hold the new field, a repeat is already allowed without a date, and a field that
isn't on the client's list can't be written by it.

**Functions**

- `planTaskFixes` clears the repeat of a task without a due date. That line goes; it sets `anchor.on` instead when missing.
  History compares the schedule without `anchor.on`, or it would say someone changed the repeat.
- On finishing a task without a date, `onTaskWrite` sets `nextRepeatAt` in place of making the next task. The day is the
  first schedule day **after** the day it was finished. Reopening, deleting or stopping clears it; changing the repeat works
  it out again.
- The job that runs every 15 minutes for the daily summary also makes the tasks whose time has come. It uses the code of
  today, with the same fixed ID per series and number, so running twice makes one task. It checks again that the task is
  still finished and still repeats. In an archived project it skips to the next day on the schedule.
- One new index, on `nextRepeatAt` across projects. An empty check costs one read, so about 100 a day.

**App:** `task-detail-screen`, `date-sheet` and `repeat-pages` (own sheet for Repeat); `task-row`, `task-card`, Table and
Calendar rows (icon without a date); the bulk Due date text; History "Next one created: HOME-13" without "due"; four
languages; ux-spec 12A.14.

**Older app versions**

| On an older version | What happens |
|---|---|
| Opening a repeating task without a date | Works: Due date says "Add", with "Repeats every day" under it |
| Finishing it | Works: the server does the rest |
| Changing its repeat | Sets the due date to today, as that version always did |
| "No date" on a repeating task | Stops the repeat, as that version says it will |

The Functions therefore go out before the app: the other way round, the server would remove the repeat again.

## 5. Options considered

| Option | Why not |
|---|---|
| Make the next one at once, without a date | The task is back the moment you finish it |
| Make it at once, but hide it until its day | Older versions would show it at once, and every list, count and search would need to know about hidden tasks |
| Make a new one every day, finished or not | Missed days pile up |
| Keep a hidden due date | It would still turn up as overdue, in reminders and in filters |
| Take the date off all repeating tasks now | It would also remove dates people chose, such as rent on the 1st |

## 6. Open questions

1. After you finish a repeating task without a due date, should the next one appear on its next day, not at once? **[yes]**
2. In My Tasks, should it stay in "No due date"? The other choice is under "Today" from the day it appears: harder to miss,
   but it then looks as if it were due today. **[yes, "No due date"]**
3. Should your current repeating tasks keep their due dates until you remove them yourself? **[yes]**

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size | Touches |
|---|---|---|---|---|---|
| 1 | Repeat as its own row on the task page | The Due date row shows only the date; Repeat opens its choices directly. Everything else is as before, so choosing a repeat still sets today's date and says so | none | S | App only |
| 2 | Server: repeats without a due date | Tests for daily, every two weeks, month end, both kinds of "Count from", finishing late, reopening, deleting, archived project, both ends, clock changes, running twice. Nothing changes on screen | Question 1 | M | Shared code, Functions, one index |
| 3 | App: repeat without setting a date | No automatic date; "No date" keeps the repeat; "Next one appears ..."; icon in lists without a date; bulk text | 1; 2 released; questions 2 and 3 | M | App, and the shared date code that the server's bulk jobs also use |

**Slice 1 is safe whatever the answers are** and can be built at once. Slices 1 and 3 are also checked in light, dark and at
200% text, with a screen reader, on the Pixel and in the browser, in all four languages, and get tour pictures.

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
