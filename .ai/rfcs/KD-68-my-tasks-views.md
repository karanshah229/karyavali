# KD-68 · More views in My Tasks

**Task:** KD-68 · **Status:** Released · **Started:** 2026-12-25 · **PR:** [#60](https://github.com/karanshah229/karyavali/pull/60) · **Approved:** 2026-12-29

My Tasks gets Board, Table and Calendar next to List. Board has one column per project. Swimlanes is left out.

## 1. Problem

A project has five views; My Tasks has only a list. To see my work by project or on a calendar, I have to open each
project in turn.

The owner on KD-68: "Curently my tasks only has list view - add all other views supported by projects". On what the
Board's columns should be: "Let's remove board view. It'll get too confusing. Instead lets show grouped tickets by
project in board view". Read as: no Board by Status; the Board shows my tasks with one column per project.

## 2. Goals and non-goals

Goals:

- Choose Board, List, Table or Calendar in My Tasks, on phone and web. List stays the default.
- Every view shows the same tasks as the List: mine, across projects, with the same search and filters.
- No extra reading of tasks: opening a view starts no new task listener.

Non-goals:

- A general board across projects, or other people's tasks in My Tasks.
- A Board by Status, and dragging a task into another project.
- New filters, custom fields in the My Tasks Table, and syncing the chosen view between devices.

**Decision this changes:** inventory D14 (cross-project combined board) is OUT since 2026-11-28. The owner reverses it
**for My Tasks only**: my own tasks, grouped by project. D14 stays OUT everywhere else.

## 3. What the user sees

![Mockups: phone and wide web, light, dark and 200% text](KD-68-my-tasks-views/mockup.png)

### Which views

| View in a project | In My Tasks | Why |
|---|---|---|
| List | Stays, and stays the default | |
| Board | **Yes, columns are projects** | Statuses differ from project to project, so they can't be shared columns |
| Table | **Yes, with a Project column** | The other built-in columns mean the same in every project |
| Calendar | **Yes** | A due date means the same in every project |
| Swimlanes | **No** | It splits Status columns into lanes, so it needs the Board by Status that the owner dropped. By assignee it would mostly show one lane: me |

### Choosing a view

- A "More" button (⋯) comes after today's date. Its menu has the group "View", as in a project.
- The choice is remembered on this device for the signed-in person, as projects do.
- Search and filter work in every view. "Group by" shows only in List. Calendar has no sort, as in a project.
- Saved filters keep filters, sort and grouping as today. They don't store or change the view.

### Board

- **Columns:** a project has a column only when it has a task to show. Personal comes first, then A to Z, so columns
  don't jump around. Archived projects stay out, as in List.
- **Phone:** one column per screen with a strip of project names and counts on top. At large text a column takes the
  full width. **Wide web:** columns side by side.
- **Cards:** as in a project, plus the Status name, because the column no longer says it.
- **Order:** pinned first, then by the chosen sort (due date or priority). Tasks waiting on others come last. With
  Completion "All", completed tasks follow at the end.
- **"Add task"** under a column opens New task in that project. If the project's default assignee is someone else, the
  new task is theirs and doesn't show here.
- **Projects where I only have single tasks** (KD-77, KD-79) get a column with a person icon and no "Add task". KD-77
  leaves the Board out of such a project because most cards would be missing. Here that isn't misleading: every column
  holds only my tasks.

**Nothing is dragged on this Board.** Dropping a card in another column would move the task to another project, with
other people, Statuses and tags. That is too much for a slip of the finger. Order inside a column belongs to the project,
so it can't be dragged either. "Move to project" stays in the menu of the opened task. Holding a card selects it.

### Table

- Columns at the start: Task, **Project**, Status, Due date, Priority. The other built-in columns can be switched on.
- **Status** shows each project's own name. Changing it offers only that project's Statuses.
- **Tags** and **Assignees** come from the task's own project too.
- **Custom fields** are not offered. Two projects can each have a field "Cost" of a different type, and most cells would
  be empty. They are still on the task.
- Tapping a header sorts by Task, Project, Due date, Priority, Created or Updated. The Sort sheet shows the same choice.
  This sort is remembered for the Table on this device and is not part of a saved filter.

### Calendar

- Works as in a project; each row also shows its project.
- Dragging a task to another day changes its due date, only where I may edit it. Other rows can't be lifted.
- "Add task" on a day opens New task in Personal with that due date, as "+" does in My Tasks.
- Completed tasks cover only the 50 most recent, the same limit as List has today, so old months can look emptier than
  they were.

### Selecting many tasks (KD-48)

Works on Board and Table as in the List today; not in Calendar, as in projects. "Select all" in a Board column picks tasks
from one project, so "Change Status" is available. Switching views ends the selection.

## 4. Design

**Data, security rules, Functions:** no change, no migration.

**Reads.** My Tasks already listens to two queries: my open tasks and my 50 most recent completed ones. It also has my
projects and the cards of projects where I only have tasks. All views draw from these.

- No view may use `useBoardTasks`, `useSearchCorpus` or `useOpenProjectsTasks`: they listen per project. KD-59 found that
  such listeners made one change wait 3.4 s with 500 projects. A test checks that switching views starts no task listener.
- My role in a project is one small document. It is read only for columns on screen, or when a cell or row is edited.
  The Board starts showing before roles arrive.

**Drawing.** The project Board draws every card of every column, and the Table draws every row. That is fine for one
project, but not for hundreds of my tasks. My Tasks draws only the columns and rows near the screen.

**App** (`apps/mobile`):

| Part | Change |
|---|---|
| `features/my-tasks` | View choice per person; tasks grouped into project columns; Table sort |
| `BoardView` | Columns that are projects, not Statuses; no drag, no Status menu; draws only what is near the screen |
| `TableView` | Project column; tags, Statuses and rights per task instead of per project; draws only rows near the screen |
| `CalendarView` | Project on rows; rights per task |

Unknown stored views (from a newer version) open as List.

**With other work**

- **KD-77 slice 2** lets assignees edit dates and more. The views ask the same "may I edit this" check, so they follow
  without changes.
- **KD-59** has the listener fix and changes selecting. Start after it is merged.
- **KD-51** proposes My Tasks as a trial screen for a separate web app. If it goes ahead, that trial has to include these
  views or start with List only.

## 5. Options considered

| Option | Why not |
|---|---|
| Board by Status, matching names or "open / in progress / done" | The owner found it too confusing; a drop would have to guess a Status in each project |
| Board by due date (Overdue, Today, ...) | List already has these sections, and Calendar covers dates |
| Dragging a card to another project, with a question first | A move changes who can see the task and may need new Statuses. "Move to project" in the opened task already does it |
| Listening to all tasks of my projects | Slow with many projects (KD-59), and it shows nothing extra here |

## 6. Open questions

1. Leave Swimlanes out of My Tasks? **[yes]**
2. Show a Board column only for projects where I have a task, with Personal first and then A to Z? **[yes]**
3. No dragging on this Board, so a task can't land in another project by accident? **[yes]**

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | "View" menu and Board | The view is remembered per person; columns, order, single-task projects and "Add task" follow section 3; selecting works; no new task listener (test); 50 projects with 500 tasks of mine scroll smoothly on the Pixel | KD-59 merged | M |
| 2 | Table | Project column, sorting, and each project's own Statuses and tags in the pickers; cells I may not edit open the task; 500 rows scroll smoothly | 1 | M |
| 3 | Calendar | Project on rows; dragging changes the date only where I may edit; "Add task" uses the day | 1 | S |

Each slice can be released on its own: the menu lists only the views that are ready. Every slice is also checked in light,
dark and at 200% text, with a screen reader, on the Pixel and in narrow and wide browser windows, with texts in all four
languages, and gets tour pictures.

## 8. Decisions

Approved by the owner on 2026-12-29 with all three defaults. Also in features/decisions-log.md; inventory row D14 is "IN
for My Tasks only".

1. No Swimlanes in My Tasks.
2. The Board has a column only for a project with a task of mine: Personal first, then A to Z.
3. Nothing is dragged on this Board.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | "View" menu and Board | Released 2026-12-29 | [126](https://github.com/karanshah229/karyavali/pull/126) | 50 projects with 500 tasks scroll smoothly on the Pixel (about 1% of frames dropped) |
| 2 | Table | Released 2026-12-30 | [127](https://github.com/karanshah229/karyavali/pull/127) | 500 rows scroll smoothly on the Pixel (1.5% of frames dropped); after very hard flicks rows can be missing for a moment |
| 3 | Calendar | Released 2026-12-30 | [127](https://github.com/karanshah229/karyavali/pull/127) | 500 tasks on one day scroll smoothly on the Pixel (0.3% of frames dropped) |

## Changelog

- 2026-12-25 · Draft opened and sent for review.
- 2026-12-29 · Approved by the owner with all three defaults.
- 2026-12-29 · Slice 1 built. The Board has a component of its own that shares its parts with the project Board
  (`board-parts.tsx`, the strip, the cards), because `BoardView` is built around Statuses and dragging. The Board follows
  KD-99: a subtask has no card while a task above it is shown.
- 2026-12-29 · Slice 2 built. The Table is a component of its own that shares its parts with the project Table
  (`table-parts.tsx`). My role in a project is read only when a row on screen needs it: a task assigned to me needs none.
- 2026-12-29 · Slice 3 built. The Calendar is the project's `CalendarView`, which now also takes the project, the rights
  and the card texts per task, and then draws only the rows near the screen. It shows the tasks of the List, so a subtask
  is not on its own due day while a task above it is shown (KD-99); in a project's Calendar it is.
- 2026-12-30 · Slices 2 and 3 released. All slices are live.
