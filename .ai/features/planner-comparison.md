# Microsoft Planner vs Karyavali (KD-46)

Status: **PROPOSALS, not decisions** (2026-12-24). Nothing here is in scope until the owner picks it and it is logged in `decisions-log.md` and `jira-inventory.md`.

Owner's question on KD-46: "our app is inspired by JIRA. However, I do like Microsoft Planner as well, both from a UI POV and its concepts and features. What can we learn from it and improve in our app?"

Method: Planner's public docs and the Planner blog (sources at the end), checked against the inventory, the decisions log and the UX spec. Left out on purpose: anything that only makes sense in a large company (Teams and Outlook integration, licences, admin reports, Copilot agents, Power Automate).

## 1. Planner in one paragraph

A **plan** holds tasks. Tasks sit in **buckets** (free-form groups such as "Groceries" or "Phase 1"), and separately each task has a **progress** (Not started, In progress, Completed), so a board can be grouped by bucket, progress, due date, priority, label or assignee. Tasks have up to 25 colour **labels**, four **priorities** (Urgent, Important, Medium, Low), a **checklist**, notes, attachments and one **card preview** (a picture, the checklist or the notes shown on the card). Views: Grid, Board, Schedule (calendar), Charts; premium plans add Timeline (Gantt), People, Goals and Sprints. **My Tasks** gathers your tasks from every plan and **My Day** is a list of what you chose to do today that clears every night. 2026 brought a cleaner design, task chat, Goals in basic plans, bucket colours, task history, custom fields and a task side pane.

## 2. Feature table

Legend: **Has** · **Partly** · **Missing** · **OUT** (deliberately excluded; reference given).

| # | Planner feature | Karyavali today | Ref |
|---|---|---|---|
| 1 | Plans | **Has**: Projects, plus the Personal project for private tasks | A1, D7 |
| 2 | Buckets (free groups, separate from progress) | **Partly**: Statuses are the columns; Tags plus "Group by Tag" (List) and Swimlanes by tag cover grouping. No board with tag columns | D10, D7 inventory |
| 3 | Progress (3 states, half-filled circle) | **Has**: Statuses that count as done or not; circle empty / half / filled | E1, D5, ux 9.2 |
| 4 | Board "Group by" any field (bucket, progress, due date, priority, labels, assigned to); drag changes that field | **Partly**: Board columns are always Statuses; Swimlanes split by person, priority or tag; List groups by priority, due date or tag | ux J3, J4, 12A.12 |
| 5 | Labels (25 colours) | **Has**: coloured Tags per project | B9 |
| 6 | Priority (Urgent, Important, Medium, Low; default Medium) | **Has**: Urgent, High, Medium, Low, or none | B5 |
| 7 | Checklist | **Has** (square boxes, "2 of 5" on the card) | B19 |
| 8 | Card preview: picture, checklist or notes shown on the card ("Show on card") | **Partly**: cover image only; checklist shows as a count | B20, ux 9.1; card layout D12 OUT |
| 9 | Bucket colours (2026) | **Missing**: Statuses have no colour since D5 | D5 (owner feedback 2026-12-12) |
| 10 | Grid view: hide, reorder, sort columns | **Has**: Table view with Columns sheet, in a project and in My Tasks (KD-68) | D3, ux 12A.10 |
| 11 | Grid conditional colouring (premium, 2026) | **Missing**; low value for small projects | — |
| 12 | Schedule view: month/week, drag to reschedule, unscheduled list | **Partly**: Calendar view (month, drag, "No due date" list), in a project and in My Tasks (KD-68); no week view on normal text sizes, start dates not drawn | D4, A60 |
| 13 | Charts view: by progress, priority, bucket, member; tap to filter | **OUT**: dashboards and reports are excluded; nothing similar | J4, J5 |
| 14 | Timeline (Gantt), critical path, milestones | **OUT** | D5 |
| 15 | Sprints and backlog | **OUT** | D6 |
| 16 | Goals (link tasks to an objective with status and end date) | **Partly**: a parent task with subtasks and "1 of 3" progress; no Epic | A3 OUT, A4 |
| 17 | People / Capacity view (workload per person) | **Partly**: Swimlanes by person; My Tasks per person | D7 |
| 18 | Dependencies (premium) | **Has**: Relations (blocked by, blocks) with Blocked badge and warning | C2, C10 |
| 19 | Summary and subtasks (premium) | **Has**: subtasks, 3 levels | A4, C1 |
| 20 | Custom fields (up to 10) | **Has**: up to 10, 5 types | B17 |
| 21 | Task chat (@mentions, reactions) | **Has**: Comments with threads, reactions, @mentions | F1–F5 |
| 22 | Task history (basic plans got it Dec 2026) | **Has**: complete, append-only History since M1 | F6 |
| 23 | Rich text notes | **Has**: markdown notes with a formatting bar | B2, KD-11 |
| 24 | Repeating tasks | **Has** | E6 |
| 25 | Templates (custom plan templates 2026) | **Has**: project templates, built-in and saved | A6 |
| 26 | My Tasks (all your tasks across plans) | **Has**: My Tasks | D13 |
| 27 | My Tasks / My Day as a Board (default since 2025) | **Have it** since KD-68 (2026-12-29): a column per project, and also a Table and a Calendar; List stays the default | D14 IN for My Tasks only |
| 28 | My Day: tasks you pick for today; due-today tasks appear by themselves; clears every night | **Partly**: My Tasks "Today" section (due today only) and Pinned; no "pick for today" | K8; L8 OUT (private organising) |
| 29 | Flagged emails become tasks | **Missing** analogue: no way to turn a message from another app into a task | — |
| 30 | Keyword filter across title, notes, checklist, fields, attachment names (Dec 2026) | **Partly**: search covers title, notes, tags, ID, project name | ux X1 |
| 31 | Task details side pane next to Board/Grid (Aug 2026) | **Missing**: task opens as its own screen, also on wide web | K3 web, K4 OUT (native tablet) |
| 32 | Card footer counts (comments, attachments, checklist) | **Partly**: subtask and checklist counts only | ux 9.1 |
| 33 | Cleaner 2026 design (less clutter, better spacing) | **Has**: KD-10 surfaces work (inset groups, spacing, tokens) | KD-10 |
| 34 | Notify only people @mentioned in chat | **Different on purpose**: assignees, creator, commenters and @mentioned get pushes | #7 |
| 35 | Teams, Outlook, Copilot agent, MCP, admin reports, licences | **Not considered** (enterprise) | J2, J3 |

## 3. Shortlist (ranked)

Ranked by value for a small personal or family-and-friends tracker, then by size. **S** = a day or two, **M** = about a week, **L** = more than a week. Numbers are one ranking across both groups.

### Concept and feature ideas

**1. My Day: "Plan my day" list.** Long-press or swipe a task → "Add to My Day". My Tasks gets a "My Day" section on top (tasks due today join it by themselves); it empties every night, and leftover tasks stay where they were. Nothing changes the task's due date.
- Why: due dates are promises to others; "today" is your own plan. Today people fake it with due dates or pins.
- Size: **M** (per-person list like pins, nightly clear, daily summary mention).
- Screens: T1 My Tasks, row swipe and long-press menu (9.2), T3 ⋯ menu, Daily summary (12A.15).
- Clash: soft with **L8 OUT** ("private organisation of assigned tasks"). Pins (K8) are already private per person, so this follows that precedent; the owner should say L8 does not forbid it.

**2. Board by another field.** In Board view, Sort → "Columns": Status (default), Due date (Overdue, Today, Tomorrow, This week, Later, No date), Priority, Person, Tag. Dragging a card between columns changes that field, and History records it as usual.
- Why: the most-loved part of Planner's board. "What is due this week" or "who has what" becomes a drag-and-drop board without new data.
- Size: **M**.
- Screens: J3 Board view, J4 Sort sheet, card drag (14.1).
- Clash: none. Swimlanes (D7) and List "Group by" are IN; this extends them to Board.

**3. Project progress at a glance.** A thin progress bar and "7 of 12 done · 2 overdue" on each project row and at the top of the project screen.
- Why: in Planner you see how a plan is doing without opening it. Karyavali's project row says "{n} open" only.
- Size: **S**.
- Screens: J1 Projects row, J3 header.
- Clash: none as long as it stays one line. It is not a dashboard (J4 OUT).

**4. Search inside everything.** Search also finds words in checklist items, comments, custom text fields and attachment names, with the match shown in the row.
- Why: "which task had the plumber's number?" usually lives in a comment or checklist.
- Size: **S** (search is on-device already; add fields to the index).
- Screens: X1 Search, project and My Tasks search boxes.
- Clash: none (search stays on the phone, open question 2).

**5. Charts view.** A fifth view: tasks by Done / Not done / Overdue, by priority, by person and by tag, as simple bars; tapping a bar filters the list under it.
- Why: Planner's Charts answer "are we on track, who is overloaded" at a glance; useful for a trip or a house move shared by several people.
- Size: **M**.
- Screens: J3 ⋯ View group, new view.
- Clash: **J4 Dashboards OUT** and **J5 Reports OUT**. Needs the owner to carve out "one Charts view per project".

**6. Calendar: week view and start-to-due bars.** A Week/Month switch in Calendar view; tasks with a start date show as a bar from start to due date.
- Why: Planner's Schedule view shows multi-day work; a week view fits a phone better than a month grid.
- Size: **M**.
- Screens: J15 Calendar view.
- Clash: **A60** (spec assumption "Calendar plots due dates only"), not an OUT decision. Timeline (D5 OUT) stays out: no dependencies drawn.

**7. "Add to Karyavali" from other apps.** Pick Karyavali in Android's share menu (a WhatsApp message, a link, a photo) → a new task opens with that text as the title or notes and the photo as an attachment.
- Why: Planner turns flagged emails into tasks; on a phone, chats are where tasks come from.
- Size: **M** (Android share target; web not needed).
- Screens: T2 New task, Android app config.
- Clash: none. Wording: the word **Share** means WhatsApp out (glossary); this is "Add to Karyavali", never "Share".

### UI and look ideas

**8. Checklist on the card.** In a task's Checklist ⋯ menu, "Show on card": the Board card lists the open items and you can tick them without opening the task. One task at a time chooses it.
- Why: Planner's best card trick for shopping and packing lists.
- Size: **M**.
- Screens: card (9.1), T3 Checklist ⋯.
- Clash: soft with **D12 OUT** (card layout customisation). This is a per-task switch, not a layout setting; owner to confirm.

**9. Status colours.** Optional colour per Status (like Planner's 2026 bucket colours): tints the column header, the status pill and the List section header.
- Why: boards read faster; "Waiting" in amber stands out.
- Size: **S**.
- Screens: J7 Edit status, Board columns, status pill (9.3), List headers.
- Clash: soft with **D5** (2026-12-12), which removed the status *type* colour. This would be a colour the person picks, off by default.

**10. Task side panel on wide screens (web).** On a wide browser window, a task opens in a panel on the right while the Board, List or Table stays visible.
- Why: Planner's 2026 side pane makes going through many tasks much quicker; the owner works through tickets on the web.
- Size: **M–L**.
- Screens: web layout, J3, T3.
- Clash: none for the web (K3 IN). **K4 tablet layout OUT** still applies to the phone app.

**11. Comment and attachment counts on cards.** Small speech-bubble and paper-clip counts in the card and row meta line, when not zero.
- Why: shows where the conversation is without opening each task.
- Size: **S**.
- Screens: card (9.1), row (9.2).
- Clash: none.

**12. My Tasks as a Board.** A Board option in My Tasks with columns Overdue, Today, Tomorrow, This week, Later, No date; dragging changes the due date. (Planner made this the default in 2025.)
- Size: **M**.
- Screens: T1 My Tasks.
- Clash: **D14 OUT** (cross-project combined board). Rank last for that reason. *Settled 2026-12-29: D14 is IN for My Tasks only, see KD-68.*

### Looked at, not recommended

- Timeline / Gantt, sprints: D5 and D6 OUT, and heavy for personal use.
- Goals: a parent task with subtasks already shows "1 of 3"; a new Goal object would bring back the Epic (A3 OUT).
- People / Capacity view: Swimlanes by person covers a small group.
- Conditional colouring in Table: low value at this size.
- Inline quick add on board columns: D7/D8 replaced quick add with the new-task screen.
- Priority default "Medium": Karyavali's "no priority" default is better for personal lists.

## 4. Where Karyavali is already ahead

- **Complete History from day one**: every change, who and when, append-only. Planner basic plans only got task history in December 2026; premium shows recent edits.
- **Relations and the Blocked warning for everyone**: Planner keeps dependencies, subtasks and custom fields for premium plans.
- **People from your phone, offline**: assign contacts who are "Not on Karyavali yet", work offline, Nudge, WhatsApp share and Linked tasks across projects. Planner needs a Microsoft 365 account for every person.

## Sources

- What's new in Microsoft Planner (monthly entries to Dec 2026): https://support.microsoft.com/en-us/planner/whats-new-in-microsoft-planner
- Refreshed design, task chat and Goals view (Feb 2026): https://techcommunity.microsoft.com/blog/plannerblog/introducing-a-refreshed-design-task-chat-and-more-in-microsoft-planner/4495440
- My Tasks and My Day (My Day clears every night): https://support.microsoft.com/en-US/Planner/training/manage-your-tasks-with-my-tasks-and-my-day
- Board view in My Tasks and My Day: https://techcommunity.microsoft.com/blog/plannerblog/new-and-improved-board-view-in-my-tasks-and-my-day/4372396
- Board made the default in My Day / My Tasks (Jul 2025): https://techcommunity.microsoft.com/blog/plannerblog/what%e2%80%99s-new-in-microsoft-planner-%e2%80%93-july-2025/4438390
- Card preview ("Show on card"): https://support.microsoft.com/en-us/planner/set-a-preview-picture-for-a-task
- Priorities: https://support.microsoft.com/en-us/planner/create-task-priorities-using-planner
- Charts view: https://support.microsoft.com/en-us/planner/view-charts-of-your-plan-s-progress
- Schedule view: https://support.microsoft.com/en-US/Planner/training/use-schedule-view-in-microsoft-planner
- Group by options: https://support.microsoft.com/en-US/accessibility/planner/use-a-screen-reader-to-group-and-filter-tasks-on-a-board-in-microsoft-planner
- Goals view: https://support.microsoft.com/planner/use-goals-view-microsoft-planner
- Premium plan capabilities: https://support.microsoft.com/en-us/office/6cdba2aa-da06-4e08-be4c-baaa4fda17ba
- Capacity view: https://support.microsoft.com/planner/use-capacity-view-microsoft-planner
