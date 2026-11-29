# Information architecture and flows — orchestrator proposal (to be validated)

Bar: something Apple would ship as a default iPhone app (think Reminders, Notes, Calendar). Simple on the surface, powerful underneath. Android must feel equally native (Material conventions where they differ: back gesture, system bars, share sheet).

## Navigation

Three tabs plus profile in the header.

| Tab | Purpose | Contents |
|---|---|---|
| **My Tasks** (default) | What needs me | Sections: Overdue, Today, Upcoming, No date; filter chips: Assigned to me (default), Created by me, Blocked. Cross-project. |
| **Projects** | Where work lives | Pinned projects first, then others, archived at the bottom. Tap opens a project. |
| **Inbox** | What changed | Assignments, @mentions, comments on my tasks, status changes, reminders, digest. Unread badge. |

- Profile and settings: avatar button top-right of every tab root.
- Search: a search field at the top of each tab root (scoped to that tab), pull down to reveal, like iOS.
- Create: a bottom-right **New task** button in My Tasks and inside a project (Reminders-style bottom toolbar on iOS, FAB-like placement on Android). In Projects tab root the action is **New project**.

## Project screen

- Header: project name, avatar/colour, members facepile (tap → members sheet).
- View switcher: segmented control **Board · List** (M1), later Table, Calendar, Swimlanes behind a "More views" menu so the default stays two options.
- Board view: horizontally paged columns (one column per screen width on phone, peek of the next), drag a card between columns, long-press for quick actions.
- Quick filters row (chips): Mine, Due soon, tags.

## Task detail

Opens as a full-height sheet (iOS page sheet / Android full screen).

1. Title (editable inline), status pill (tap → status picker), short ID.
2. One row each: Assignees (facepile; completion mode shown only when 2+ assignees), Due, Priority, Tags. Empty rows collapse into an "Add details" row.
3. Description.
4. Checklist, Subtasks, Relations — each collapsed with count when non-empty, hidden when empty (added via "Add details").
5. Segmented **Comments · History**, composer pinned at the bottom.
6. Overflow menu: Share via WhatsApp, Copy, Move, Archive, Delete.

## Quick add

Bottom sheet: title field focused; a row of chips under it for Due, Assignee, Priority, Project (when outside a project). Return creates and keeps the sheet open for the next task.

## Onboarding (M0)

Phone number (country picker, India default) → OTP (auto-read on Android, autofill on iOS) → Name → Avatar (skippable) → Welcome with one action: "Create your first project". Contacts and notification permission are asked in context later (first time you assign / first time you are assigned), never during onboarding.

## People

- Picker title "People": search field, then project members, then contacts on Karyavali, then contacts not on Karyavali yet (label "Not on Karyavali yet"), then "Add by phone number".
- Assigning someone not on Karyavali offers "Invite on WhatsApp" right after.

## Key flows to validate

1. First launch to first task (onboarding, create project, add task).
2. Assign a task to a contact who is not on the app.
3. Move a card across columns; mark done with an open blocker (warn and override).
4. Open a task, comment with @mention, read History.
5. Share a task via WhatsApp to two assignees.
6. Receive an assignment (push → Inbox → task).
7. Contacts permission denied path.
8. Offline: create and edit, then sync.

## Open questions for the validator

- Is three tabs right, or should Inbox be a bell in the header (two tabs)?
- Board on a phone: one column per screen vs compact multi-column?
- Where does "Linked task" (M3) entry point live without cluttering M1?
- Empty states for a brand-new user with no contacts on the app.
