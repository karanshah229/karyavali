# KD-104 · A new Inbox

**Task:** KD-104 · **Status:** In progress · **Started:** 2027-01-01 · **PR:** #140 · **Approved:** 2027-01-01

Status values: Draft, In review, Approved, In progress, Done, Dropped.

## 1. Problem

The owner: "Inbox looks like it hasn't been designed by a proper designer. I want you to overhaul its design and
incorporate other changes we have already made in other pages."

The Inbox is a log of events in time order. It does not answer the question people open it with: **what needs me?**
It also missed the changes that My Tasks and Projects received. This was checked in the code and in the web app
with three test people ([pictures](KD-104-inbox/before-real.png)):

| What is wrong | What we saw |
|---|---|
| **Nothing stands out** | An approval, a nudge, an assignment and "unassigned you" look the same. All unread text is bold, so bold means nothing |
| **The task is hard to find** | The task name sits inside a sentence, at a different place in every row |
| **One task, many rows** | Only comments, Status changes, completions and unassignments are merged. An assignment, a nudge and a mention about one task are three rows |
| **Repetition** | "nudged you about 2 tasks in Home move", and below it "Home move" again. Three daily summaries in a row list the same two overdue tasks |
| **It looks like another app** | Rows lie flat on the grey background. Other pages use white groups with thin lines, 16 px titles and counted headers |
| **Poor use of space** | On a phone the filter and the "Notifications are off" card fill the top third. In a wide window the filter is over 1,000 px wide and the rows use the left third |
| **Long names have no limit** | A 500-character task name fills most of a phone screen |
| **It can say something untrue** | When the first load fails or is slow, it can say "You're all caught up". The screen never reads the error (other pages were fixed in KD-66) |
| **Wrong picture** | Rows from an automation or an import show the initial of "Someone" instead of an icon |

## 2. Goals and non-goals

Goals:
- What waits for you is on top, and is the first thing you see.
- One row per task, with the task name first.
- The same groups, headers, buttons, loading and error states as My Tasks and Projects.
- It works at 200% text, in four languages, with a screen reader, and from a phone to a wide window.
- No new data. Every slice but the optional last one is an app change only.

Non-goals (the scope fence: not built under this RFC):
- Deleting, snoozing or archiving notifications, and undo (K9 is OUT).
- New kinds of notification, email (I2 is OUT), or changes to what is pushed to the phone.
- Keyboard shortcuts (K5 is OUT). Tab, Enter and the menu key work as everywhere.
- The task beside the list in a wide window (K4 is OUT; see question 2).

Inventory rows touched: I4 (In-app inbox).

## 3. What the user sees

Pictures, all with invented people and tasks:
[phone, before and new](KD-104-inbox/phone.png) ·
[wide window, before and new](KD-104-inbox/wide.png) ·
[wide window, dark](KD-104-inbox/wide-dark.png) ·
[200% text, long names, German and Hindi](KD-104-inbox/large-text.png) ·
[empty, loading, error, offline, menu](KD-104-inbox/states.png) ·
[the alternative: task beside the list](KD-104-inbox/wide-with-task.png) ·
[source](KD-104-inbox/mockup.html)

![Phone, before and new, light and dark](KD-104-inbox/phone.png)

### 3.1 The page

1. **Title and ⋯.** The ⋯ menu is always there: "Mark all as read" (dimmed when nothing is unread) and "Notification
   settings". From 600 px, "Mark all as read" is also a button with words, like "Select" on other pages.
2. **All · Unread · Mentions.** In a wide window the filter is 420 px wide, not the full width.
3. **For you · n.** What waits for you, newest first. The section is left out when it is empty.
4. **Today, Yesterday, earlier days.** Everything else: news.

Example: Ravi finishes "Clean the van" and you are the approver. Today that is one of many bold lines. In the new
Inbox it is the first row, with "Approve" and "Send back" on it.

### 3.2 "For you"

- A row is here while it is **unread**. After you open it, it stays in place until you next come to the Inbox. Then it
  moves to its day. My Tasks is still the place for everything you have to do.
- **Approvals are the exception:** they stay until the task no longer waits for you, read or not.
- **Due reminders** are here only on the day they arrive. Overdue tasks are already in My Tasks.
- The first 5 rows show, then "Show 12 more", so news is never far away.
- If more tasks wait for approval than the Inbox has rows for, a last line says "3 more wait for your approval". It
  opens My Tasks with the filter "Waiting for my approval".

### 3.3 The row

| Part | Phone | Wide window (from 768 px) |
|---|---|---|
| Left | Avatar with a small icon for the kind. An icon tile when no person did it | Same |
| Line 1 | **Task name**, 16 px, at most 2 lines; semibold when unread | At most 1 line |
| Line 2 | What happened: "Asha Nair mentioned you". Then the comment, at most 2 lines | One line together |
| Line 3 | Project name | Own column |
| Right | Time and the unread dot | Own column |
| Buttons | "Approve" and "Send back" below, on approvals only | In the row |

- **Several things about one task are one row per section.** It shows the newest two, then "and 2 more". The same person
  nudging again reads "nudged you · 3 times". If something in "For you" and news about the same task are both unread,
  they share the row in "For you".
- **A row about several tasks** has the sentence as its title: "Amit Roy assigned you 4 tasks". It opens the list of
  those tasks, as now.
- **Only the newest daily summary is full.** Older ones are one grey line and no longer count as unread.
- **Opening a row** marks everything in it as read and goes where it goes today: the task, comment, project or list.
- The unread dot moves from the page edge into the row. The state is shown by dot and weight, never by colour alone.
- People are shown with the name the app uses everywhere. The task key (HOME-12) is not in the row, because
  notifications do not store it.

### 3.4 Every kind of notification that exists

| Where | Kinds (36 in all) | Icon |
|---|---|---|
| For you, with buttons | `approval_asked`, and `nudged` when it asks to approve | clock, bell |
| For you | `approval_asked_tasks`, `nudged`, `nudged_tasks`, `mentioned`, `replied`, `assigned`, `assigned_tasks`, `import_assigned`, `sent_back`, `approver_changed` | clock, bell, at, reply, person, undo |
| For you, something stopped working | `rule_paused`, `import_stopped`, `number_changed` | tile: zap, file, phone |
| For you on the day it arrives, then news | `due_reminder` | tile: bell |
| News about tasks | `commented`, `status_moved`, `status_moved_tasks`, `completed`, `completed_tasks`, `unassigned`, `unassigned_tasks`, `unassigned_self`, `unassigned_self_tasks`, `moved_project`, `moved_tasks`, `mirror_frozen` | comment, arrow, check, person, folder, Linked task |
| News about projects and people | `added_to_project`, `role_changed`, `removed_from_project`, `member_left`, `owner_transferred`, `person_joined` | person |
| News from the app | `daily_summary`, `import_done`, `bulk_job_done` | tile: sun, file, check |
| A kind this version does not know | News, with the task or project name | tile: bell |

The buttons show whenever a row is about **one** task that waits for your approval right now, so `approver_changed` about
one task gets them too.

### 3.5 What comes over from the other pages

| Part | My Tasks / Projects | Inbox today | New Inbox |
|---|---|---|---|
| White groups with thin lines | Yes | No | **Yes** |
| Section headers with a count | Yes | Plain day headers | **Yes**, count on "For you" only; a count of old news helps nobody |
| Folding sections | Yes | No | No. "For you" is short, and days scroll away |
| 16 px titles, grey details | Yes | 14 px sentences | **Yes** |
| ⋯ always in the header | Yes | Only with unread rows | **Yes** |
| Buttons with words from 600 px | Yes | No | **Yes**, "Mark all as read" |
| Filter | Filter sheet | All / Mentions | **Adds Unread**. Project filter in slice 5 |
| Search box | Yes | No | No. Only the newest 50 rows are loaded, so it would miss things. The Search tab finds tasks |
| Sort | Yes | No | No. An Inbox is in time order |
| Select several | My Tasks | No | No. The only action would be read or unread, which "Mark all as read" covers |
| Swipe | Complete, Pin, Delete | Read / unread | Keep read / unread |
| Hold or right-click menu | Yes | Yes | Keep: Mark as read or unread, Open project |
| Wide layout with columns | Yes | No | **Yes** |
| Table, board, calendar | My Tasks | No | No. These are events, not tasks |
| + button | Yes | No | No. Nobody creates a notification |
| Skeleton in groups | Yes | Flat | **Yes** |
| Pull to refresh | Yes | Yes | Keep |
| Time style setting (KD-98) | Yes | Yes | Keep |
| Filter remembered | Yes | Yes | Keep |
| "Can't load" instead of "empty" | Yes | No | **Yes** |

### 3.6 Mark all as read

It marks every unread row as read, in every filter. There is no question first, and no undo. Tasks that wait for
your approval stay in "For you". Nothing is deleted.

### 3.7 States

| State | What shows |
|---|---|
| First load | Grey rows in a group; "Still loading…" after 10 seconds, as now |
| Could not load | "Can't load your Inbox yet" and "Try again". Never "all caught up" |
| Offline | The line "Offline · Changes are saved on this phone" and the saved rows. Marking as read is sent later |
| Nothing ever | "Nothing here yet" and what will show up here |
| Unread, all read | "You're all caught up" and "Show all" |
| Mentions, none | "No mentions yet" |
| New rows while you read further down | The "New updates" button, as now. Rows never jump |
| Notifications are off | The card stays, in one compact line with "Turn on" and a close button |

### 3.8 Large text, languages, screen reader, keyboard

- **200% text:** the time moves down to the project line, the buttons stack at full width, and the filter wraps.
- **Languages:** nothing has a fixed width. Short sentences without the task name are new text in English, Hindi,
  French and German (about 35 per language).
- **Screen reader:** a row is one item: "Unread. Book the moving van. Asha Nair mentioned you. Home move. 12 minutes
  ago." Its actions are Mark as read, Open project, Approve and Send back. Section titles are headings.
- **Keyboard:** Tab reaches each row and its buttons. Enter opens. The menu key opens the row's menu.
- **Contrast:** the app's own colours. An automatic check (WCAG AA) found no failures in the mockup.

## 4. Design

- **Data:** none for slices 1 to 4. Slice 5 needs one Firestore index on `inbox` (`projectId`, then `createdAt`, newest
  first). It is deployed before the app update. No migration.
- **Security rules:** none. People can already change only `readAt` on their own rows.
- **Functions:** none for slices 1 to 5. See "Badge" for the optional slice 6.
- **App:** only `features/inbox`, its texts, and the badge.
  - `domain/inbox-view.ts`: a pure function turns rows into sections: kind → section, rows about one task → one row,
    old summaries → one line. It gets most of the tests.
  - "For you" is built from `useUnreadInbox()`, which already runs for the badge. So it does not depend on how far you
    scrolled. That query stops at 500 unread rows; beyond that, older ones only show in their day.
  - Approvals use `useTasksWaitingForMe()`, as My Tasks does, plus `waitingApprover()` for each task. This adds one
    live query while the Inbox is open. It costs one read per waiting task.
  - "Approve" and "Send back" reuse the task page's code, with its checks for a required photo and for who may approve.
  - `GroupHeader`, `GroupItem`, `Callout`, `EmptyState` and `SegmentedControl` are reused. No new shared component.
- **Badge:** the tab badge is counted on the device, so slice 3 can change it alone. The number on the **iPhone app
  icon** and the one sent with Android notifications are counted by the server, from all unread rows. Until slice 6 they
  can be higher than the badge in the app. Slice 6 counts only unread "For you" kinds there and recounts each person
  once. It counts notifications, not merged rows, so it can still differ a little from the app.

## 5. Options considered

| Option | Why not |
|---|---|
| Only restyle the rows | Looks better, but approvals still hide between news. It is slice 1, not the end |
| Two tabs, "For you" and "Updates" | News would be forgotten behind a tab, and it needs one more tap. Sections show both |
| Group by project | The project is rarely the question. Slice 5 adds a filter for it |
| The task beside the list ([picture](KD-104-inbox/wide-with-task.png)) | Good for going through many rows, but large: the task is a full page today, and no page has two panes. See question 2 |
| Merge on the server | Needs new data and a migration. Merging in the app also works for old rows |

## 6. Open questions (answered 2027-01-01: "Ok", so the defaults)

Defaults in **[brackets]** are what gets built without another answer.

1. **Should the red number count only "For you"?** Today it counts everything unread, including "Meera moved a task".
   Counting only what waits for you makes the number worth looking at. News still has its dot in the list. The number on
   the iPhone app icon follows later (slice 6). **[Yes]**
2. **Should a task open beside the Inbox in a wide window?** It saves going back and forth. It is as much work as the
   rest of this RFC together, and would be the first page that works this way, so My Tasks should get it too. It is
   better as its own task later. **[Not now]**
3. **May you approve straight from the Inbox, without opening the task?** It is the fastest way, but you would not see
   the photos or comments first. Tapping the row still opens the task. **[Yes]**

## 7. Slices

Each slice is one subtask and can be released on its own, in this order.

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **The look of the other pages:** groups, headers, ⋯ always there, right icons, name limits, old summaries as one line, wide columns, compact card, correct loading and error states | Matches My Tasks side by side. A failed load never says "all caught up" (test) | none | S |
| 2 | **Task first, one row per task:** new row, short sentences in four languages, merging | All 36 kinds and an unknown one have a test. Opening a merged row marks all of it as read | 1 | M |
| 3 | **"For you", Unread and the badge** | Tests for what goes where, when a row leaves, over 50 unread rows, and the badge | 2, question 1 | M |
| 4 | **Approve and Send back in the row** | Two test people on the dev project: approve, send back with a reason, photo required, offline, and already approved by someone else | 3, question 3 | S |
| 5 | **Filter by project** | The filter sheet of My Tasks; index live before the update; "Clear filters" when nothing matches | 1, index | S |
| 6 | **A matching number on the app icon** (only if 1 is "yes") | Functions tests; one recount on the dev project, then live | 3 | S |

**Over the air:** slices 1 to 5 change no native code, so they can go out without a new app build. An update reaches
only people who have the matching app version. Slice 5 needs its index first. Slice 6 is a server deploy, not an app
update.

**Every app slice is checked with:** the project's gates; light, dark and 200% text; phone and wide; all four languages;
a screen reader; and tour pictures with a **filled** Inbox. Until now the tour only had an empty one, which is why nobody
reviewed it.

## 8. Decisions

Approved by the owner on 2027-01-01 with the defaults of section 6.

- Order: "For you", then news by day. No second tab.
- The task name is the title. The sentence says only what happened.
- One row per task per section, merged in the app.
- "For you" holds unread rows. Approvals stay until they are decided. Due reminders are there for one day.
- Only the newest daily summary is full and counts as unread.
- Buttons only on approvals. Everything else opens.
- "Mark all as read" asks nothing and leaves approvals in place.
- No search, sort, selecting several, folding, + button or other views in the Inbox.
- No task key in the row. It would need a server change for little gain.
- The project colour dot goes, as in My Tasks. It was easily confused with the blue unread dot.

## 9. Progress

| Slice | Task | Status | Released |
|---|---|---|---|
| 1 | | Done (PR 143) | 2027-01-01 |
| 2 | | Done (PR 147) | 2027-01-01 |
| 3 | | Done (PR 148) | 2027-01-02 |
| 4 | | Built (branch `feat/kd-104-approve-in-row`, PR pending) | Not yet |
| 5 | | Not started | |
| 6 | | Not started | |

## Changelog

- 2027-01-01 · Draft opened.
- 2027-01-01 · Approved with the defaults.
- 2027-01-01 · Slice 1 built; the calls made are in the decisions log.
- 2027-01-01 · Slice 1 released (PR 143).
- 2027-01-01 · Slice 2 built; the calls made are in the decisions log.
- 2027-01-01 · Slice 2 merged (PR 147), not released yet.
- 2027-01-01 · Slice 3 built; the calls made are in the decisions log.
- 2027-01-02 · Slice 4 built; the calls made are in the decisions log.
