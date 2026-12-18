# UI consistency audit (KD-10), December 2026

Status: **audit, 2026-12-18**, for owner ticket KD-10 "UI Audit". Base: `main` at release 0.4.0 (1ef2591). No app code was changed.

**Answer first.** The app breaks its own design tokens in a few repeated ways, not in many unrelated ones. Most of the differences come from:

- two task-row components;
- four styles of group header;
- three radii used for the same kind of container;
- no shared component for sheet headers, filter/sort sheets or banners;
- a search box styled as a form field next to icon buttons styled as header buttons.

All four of the owner's examples are confirmed, each with a root cause in one or two files (section 3). The fixes are 14 subtasks at the token and component level (section 7). Each one can go to a single agent without file collisions if the order in section 7.2 is followed.

## 1. Scope and method

| Input | What was used |
|---|---|
| Screens | All 174 Pixel 6a tour baselines in `apps/mobile/maestro/screenshots/baseline/pixel-6a/` (58 screens and states × light, dark, `large` = 200% text). About 40 were viewed image by image; the rest were checked through their code. |
| Code | `src/components/ui/*`, `src/components/list-row.tsx`, `search-filter-bar/`, `empty-state.tsx`, `tailwind.config.js`, `src/theme/tokens.ts`, and every screen and sheet under `src/features/*`. Class usage was counted with grep (numbers in section 4). |
| Specs | `design/design-tokens.md` v1.0, `design/ux-spec.md` (§9, §15 platform table, §16 copy), `product/glossary.md`, `features/decisions-log.md`. |
| Other apps | TickTick, Todoist, Things 3, Linear mobile and Asana mobile, from their help centres, changelogs and design posts (section 5). |
| Not covered | Inbox with items, task detail with subtasks, checklist and attachments, and the web build. The tour has no baseline of a filled Inbox or a full task. The web build uses the same components (Android look) and was not run. |

Notation: **L** light, **D** dark, **200** 200% text. File paths are under `apps/mobile/src/`.

## 2. UI principles (the rules to check against)

A senior product designer would hold this app to the rules below. Each one is written so a reviewer can check it on a screenshot or in a class list. Values come from `design-tokens.md` unless marked **(new)**.

| # | Principle | Checkable rule |
|---|---|---|
| P1 | **Spacing scale and gutter** | Only 4 pt steps (2, 4, 8, 12, 16, 20, 24, 32). Every block starts at the 16 pt screen gutter: toolbar, group card, banner and section-header row. Between the toolbar and the first block: 8. Between groups: 24. Between a group header and its group: 8. |
| P2 | **Row padding** | Rows inside a group use 16 horizontal padding and are at least 48 high. Two-line rows use 12 vertical padding. A row's leading column (circle, icon, avatar) is the same width in every list of that kind. |
| P3 | **One container for list content** | Lists of rows sit in an **inset rounded group**: 16 gutter, `--card` fill, group radius, and the first and last rows clipped to it. Full-bleed is reserved for canvases that scroll in two directions (Board, Table, Calendar grid). **(new: replaces the iOS-inset / Android-full-bleed split in ux-spec §15, see section 6.)** |
| P4 | **Corner-radius scale** | Four values only. **6** badges, checkboxes. **12** controls: text fields, search, buttons, segmented control, toolbar icon buttons, board cards, icon tiles. **16** containers: groups, banners, board columns, sheet top corners. **full** chips, avatars, FAB, round icon buttons. **(new semantic names; 10 is retired)** |
| P5 | **Surfaces and elevation** | Light: background → card → popover. Dark: each higher level is lighter (`#0A0A0C` → `#1A1A1D` → `#242428` → `#2E2F35`). A selected or raised thing must never be darker than what it sits on. |
| P6 | **Borders vs fills** | Groups are separated by fill, never by an outline. Rows inside a group are separated by one inset hairline that starts at the text column. Outlines (`--input`) are for text fields and unselected chips only. A board card being dragged is the only lifted card. |
| P7 | **Control heights and hit areas** | All controls in one row or toolbar share one height (48). Every target is ≥ 48 dp. Chips can be 36 visual with hit slop up to 48. |
| P8 | **Icon-button treatment** | One treatment per context. Header: plain 24 icon in `--primary`. Toolbar: 48 square, same fill and radius as the field next to it. Trailing in a row: plain 20 icon in `--muted-foreground`. "On" state: `--primary-tint` fill, primary icon, count badge. |
| P9 | **Icon sizes** | 16 / 20 / 24 only (28 inside the empty-state tile). An icon next to text scales with text (`scaleWithText`). |
| P10 | **Typography** | Only `Text` variants, no raw sizes. Group headers use `section` (uppercase caption, semibold, "Name · n"). Sheet titles use `headline`. Screen titles come from the header. Sentence case everywhere (ux-spec §16). |
| P11 | **Colour roles** | `--primary` means action, link, selected or "add". Leading row icons are `--muted-foreground`. `--destructive` means delete, error or overdue. The same mapping holds in dark mode. Accent colours carry meaning only. |
| P12 | **Density** | One density per row kind: task rows about 64, setting rows 48 to 56, people rows 56. The same kind of row has the same height on every screen. |
| P13 | **Alignment** | Left edges line up down the screen. Gutter (16): toolbar, group, banner and group-header row. Inside a group (32): row text and section-header text. Trailing values end 16 inside the group. |
| P14 | **Empty, loading and error states** | The full `EmptyState` is used only when the whole screen is empty. Inside a group or panel, use a one-line muted row. Skeletons have the shape of the row they replace. Errors use `ErrorLine`. One icon-tile shape (12-radius square). |
| P15 | **Headers** | Tab roots: large title. Pushed screens: standard title + back arrow. Create/edit modals: "Cancel" left, title, primary text action right. Header action icons: 24, `--primary`. Titles in sentence case. |
| P16 | **Sheets and menus** | One sheet header: grabber, title on the left (`headline`) at 16 inset, optional close (X) or trailing text action. The body uses the same groups as screens. The footer holds the primary action (full-width, or split with "Reset"). Action-sheet rows use the same 16 inset as every other sheet. |
| P17 | **Same thing, same control** | One concept gets one control everywhere. Examples: completion filter, sort choice, group-by choice, "Add task", banners. The same label is used for it everywhere ("Sort by", "Group by"). |
| P18 | **Motion and press feedback** | Rows give `active:bg-accent` plus the Android ripple. Buttons give opacity feedback. Durations come from tokens (150 / 220 / 320 ms), and Reduce Motion swaps movement for fades. |
| P19 | **Themes and text size** | Every rule above holds in light, dark and 200%. At 200% the layout may stack, but it keeps the same components. |

## 3. The owner's four examples: confirmed, with root causes

| # | Owner's words (short) | Confirmed? | Root cause | Fix (subtask) |
|---|---|---|---|---|
| 1 | Project List view rows have padding; My Tasks rows do not | **Yes** (L, D, 200: `list-*.png` vs `my-tasks-*.png`; Search results is also full-bleed) | **Two task-row components.** `features/board/components/list-view.tsx:139-221` has its own `TaskRow`, inset with `mx-4` (`:160`). My Tasks and Search use `features/tasks/components/task-row.tsx:119`: full-bleed `bg-card pr-4`, wrapped in `border-b` at `features/my-tasks/screens/my-tasks-screen.tsx:559`. ux-spec §15 asks for full-bleed on Android, so the two screens follow different rules. | **KD-10.2**: one task row in inset rounded groups |
| 2 | Settings sections have rounded corners; the To do section content in a project should too | **Yes** (`profile-*.png` vs `list-*.png`) | Settings uses `ListSection` (`components/list-row.tsx:115`, `overflow-hidden rounded-xl`). List view draws each row as its own `mx-4 bg-card` view inside a `SectionList` (`list-view.tsx:160`), so there is no group wrapper and no first/last-row rounding. "+ Add task" sits outside the card (`:107`). | **KD-10.2** |
| 3 | Look at modern apps | Done | See section 5. Patterns that apply here: one view-options entry with a visible "changed" mark, lighter structure (fewer separators, rounded groups), one row component, shared tokens. | Informs KD-10.3, .7, .14 |
| 4 | Search, filter and sort don't go together | **Yes** (every screen with the bar, L and D; worse in D, where the field outline is the only light edge) | `components/search-filter-bar/search-filter-bar.tsx`. The box is a **form-field** style (`:100` `rounded-md border border-input bg-card`, radius 10, 3:1 grey outline, 18 muted icon at `:104` that does not scale). The buttons are a **header-button** style (`:192-195` `size-12 rounded-full`, no fill, 22 foreground icon). Two components that are meant as one toolbar take different radius, fill, border and icon size. | **KD-10.3**: one toolbar style |

## 4. Findings by principle

Severity: **High** = visible on main screens every day, or one of the owner's examples. **Medium** = visible and repeated on secondary screens or in one theme. **Low** = polish.

Counts from the code (grep over `src/`, tests excluded):

| Measure | Count | What it shows |
|---|---|---|
| Hand-built rows (`min-h-1x flex-row items-center`) | 149 | vs 12 files using `ListRow`: most rows are hand-built |
| Hand-written row separators (`border-b/t border-border`) | 82 | Separators are decided screen by screen |
| `rounded-xl` / `rounded-lg` / `rounded-md` | 70 / 53 / 37 | Three radii in use for containers and controls |
| Distinct icon sizes | 10 (10, 12, 14, 16, 18, 20, 22, 24, 28, 32) | Token scale is 16 / 20 / 24 |
| Sheet titles: centred vs left; `headline` vs `title3`; inset 16 vs 20 | 8+ centred; 6 use `title3`; both insets | No shared sheet header |

### P3 and P6: containers, separators (owner examples 1 and 2)

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F1 | Task rows: inset without radius in List view; full-bleed in My Tasks, Search and Table. Same data, two looks. | List view, My Tasks, Search results | L D 200 | `list-view.tsx:139-221` vs `tasks/components/task-row.tsx:119`, `my-tasks-screen.tsx:559`, `search/screens/search-screen.tsx:270` | High | One `TaskRow` with a `grouped` position prop (first/middle/last), rendered in inset rounded groups. Delete the board copy. |
| F2 | "+ Add task" sits below the card in List view but inside the column in Board. Table says "+ Add" next to "1 task". | List view, Board, Table | L D | `list-view.tsx:107`, `board-view.tsx:818`, `table-view.tsx:293` | Medium | "Add task" as the last row inside the group, same label everywhere (glossary: Task). |
| F3 | Separators differ inside groups. Settings and Appearance have none. Projects, task properties, Members, Statuses, Import/Export and the My Tasks sort sheet have full-width hairlines. The project Sort sheet has none. Notifications has one stray hairline between two rows. | Settings, Appearance, Projects, Task, Members, Statuses, Import and export, Notifications, both Sort sheets | L D | 82 hand-written `border-b/t border-border`; `ListSection` has no separator option (`list-row.tsx:99-123`) | Medium | `ListSection` draws inset hairlines between rows (from the text column); rows stop drawing their own. Owner choice: inset hairlines (recommended) or none (section 6). |
| F4 | Group radius differs. Settings, Projects, Members and Rules use 16 (`rounded-xl`). Task detail properties, notes, subtasks, relations, History and Search projects use 12 (`rounded-lg`). The `Card` primitive uses 12 with an outline. Sheet option groups use 12 with an outline. | Task, People, all sheets vs Settings | L D | `list-row.tsx:115` (xl), `tasks/components/*-section.tsx` (lg), `components/ui/card.tsx:14` (lg + border), `my-tasks/components/my-tasks-sheets.tsx:211` (lg + border) | Medium | Semantic radius tokens (P4); groups = 16 everywhere. |
| F5 | The Comments thread sits on the background, but History in the same tab pair sits in a card. | Task (Comments vs History tab) | L D | `tasks/components/comments/comments-section.tsx` vs `history/components/history-list.tsx:63` | Low | Both in a group, or both on the background (recommend group). |

### P4: radius scale

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F6 | Controls use 10 (inputs, buttons, search) next to 12 and 16 containers. The composer is a 24 pill (`rounded-3xl`). Sheets hard-code 16. Project icons use size / 4. | All forms, the toolbar, Task composer | L D | `tailwind.config.js` `borderRadius` (sm 6, md 10, lg 12, xl 16); `components/ui/input.tsx`, `button.tsx`, `sheet.tsx:202-203`, `comments/composer.tsx:433` | Medium | Semantic names `rounded-control` 12, `rounded-group` 16, `rounded-badge` 6, `rounded-pill`. Retire 10. The composer stays a pill (chat convention), on purpose and written down. |

### P5: surfaces and elevation (dark mode)

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F7 | Segmented control in dark: the selected segment (`--card` `#1A1A1D`) is **darker** than its track (`--muted` `#2A2B30`), so it looks pressed in rather than selected. | Inbox (All / Mentions), Task (Comments / History), New project, People picker (Member / Viewer) | **D** | `components/ui/segmented-control.tsx:45` track `bg-muted`, `:69` selected `bg-card` | Medium | Selected = `bg-card` in light, `bg-popover`/`accent` in dark (or one new token `--segment-selected`). |
| F8 | Sheets use `--card` in both themes (tokens say `--popover` for elevated sheets in dark). Groups inside a sheet therefore need an outline to show, so sheet groups (outlined, radius 12) look different from screen groups (filled, radius 16). | All filter / sort sheets, project menu | L D | `components/ui/sheet.tsx:199` | Medium | Sheet surface = `--background` in light and `--card` in dark, with groups inside = `--card` / `--popover`. Sheet groups then match screen groups with no outline. One new token `--sheet` if needed. |
| F9 | Banners and info cards come in four styles. Muted fill + radius 16: Inbox "Notifications are off", Edit rule hint, linked task note. Card fill + radius 16: Welcome card, Notifications "Get notified". `Card` + outline + radius 12: People "See who's on Karyavali". Muted fill in the People picker. The same "See who's on Karyavali" message has two styles and two button layouts. | Inbox, Edit rule, People, People picker, Notifications, My Tasks welcome | L D | `inbox/screens/inbox-screen.tsx:165`, `rules/screens/edit-rule-screen.tsx:442,451`, `contacts/screens/people-screen.tsx:137`, `inbox/components/welcome-card.tsx:52`, `notifications/screens/notifications-screen.tsx:61` | Medium | One `Callout` component (tone, icon, text, action, dismiss). |

### P7 and P8: control heights, icon buttons (owner example 4)

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F10 | Search, filter and sort look like three unrelated things (section 3, #4). The "on" state (tint + badge) only shows on the round buttons, so a filtered view is easy to miss. | My Tasks, Projects, project views (all 5), Search | L D 200 | `search-filter-bar.tsx:98-130` vs `:185-212` | **High** | Toolbar style: three 48-high controls, same `--card` fill, same 12 radius, same `--border` hairline in light. Icons 20 `--foreground` (field icon muted). On = `--primary-tint` fill + primary icon + badge. Search icon scales with text. |
| F11 | Other search fields are different again. The People picker uses a bare bordered `Input` with no search icon. Add relation builds its own bordered box. | People picker, Add relation | L D | `members/components/people-picker.tsx:481,493,995`, `tasks/components/add-relation-sheet.tsx:190` | Medium | One `SearchField` (the toolbar's field) used everywhere. |
| F12 | Header icon buttons are consistent (primary, 24), but "Cancel"/"Save" text actions appear only on New project, New rule, Add person and Import. Other create/edit flows use back arrows plus sheet "Done". | New project, New rule, Add person, Import vs Time spent, Edit status | L D | `projects/screens/new-project-screen.tsx:198`, `rules/screens/edit-rule-screen.tsx:279`, `contacts/screens/add-person-screen.tsx:58` | Low | Write down P15 and apply it to every create/edit screen. |

### P9: icon sizes

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F13 | Ten icon sizes are in use. 18 (56 uses) and 22 (24 uses) are off the token scale. The section chevron is 18 in List view but 16 in My Tasks, and the toolbar uses 18 and 22 side by side. | Everywhere | L D 200 | grep `size={n}`; `list-view.tsx:94`, `my-tasks-screen.tsx:470`, `search-filter-bar.tsx:104,197`, `list-row.tsx:54` | Low | Named sizes on `Icon` (`sm` 16, `md` 20, `lg` 24). Each subtask migrates its own files; the final sweep catches the rest. |
| F14 | At 200%, the My Tasks / Search completion circle stays 24 while the title doubles. List view's circle scales, so the two rows differ more at large text. The search icon and List-view chevron also stay small. | My Tasks, Search, List view | **200** | `tasks/components/task-bits.tsx:25` (`size = 24`, no `scaleWithText`) vs `list-view.tsx:192` | Medium | Solved by the single task row (KD-10.2) and the toolbar (KD-10.3). |

### P10: typography and group headers

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F15 | **Four group-header styles.** List view: "TO DO · 1", chevron trailing, text at the card edge (16). My Tasks: "NO DUE DATE · 3", chevron **leading**, text at 16 + icon. Board column: "To do  1" title case `headline`, no dot. Swimlanes: "No priority  1" bold `subhead`, chevron trailing. Calendar: "SUNDAY 13 DECEMBER · 0" plus a sentence-case "No due date · 1" row. ux-spec §9 (line 816) asks for the uppercase "NAME · n" style. | List view, My Tasks, Board, Swimlanes, Calendar, Search | L D 200 | `list-view.tsx:87-97`, `my-tasks-screen.tsx:455-503`, `board-view.tsx:687`, `board-view.tsx:1069-1090`, `calendar-view.tsx:508` | **High** | One `GroupHeader` (section variant, "Name · n", chevron trailing, optional leading icon for Overdue / person / priority, 48 target, sticky). Board column titles may stay `headline` but use the same "· n" count. |
| F16 | Section-header insets: 14 places use `px-4` inside a padded screen (text at 32), and List view, Search and sheets use the card edge (16). Action sheets use `px-5` (20). Form field labels ("Name") sit at 20, while the section headers on the same screen sit at 32. | Project settings, New rule, New project, all sheets | L D | `components/list-row.tsx:111`, `ui/action-sheet.tsx:117,136,157`, `components/ui/label.tsx` callers | Medium | P13: header text at 32 inside groups, and the sheet and action-sheet inset is 16 (`px-4`). Field labels use the same inset as section headers. |
| F17 | Sheet titles: centred in at least 8 sheets (People picker, copy, project picker, table columns, task picker, edit field, export, share, country picker), left in the rest. `title3` in 6 (Time spent, Groups, Import, notifications priming, number changed, template preview), `headline` elsewhere. | All sheets | L D | Each sheet renders its own `<Text variant=…>` title; no `SheetHeader` | Medium | `SheetHeader` component (P16). |
| F18 | Title case slips: the "New Project" header (P15 / ux-spec §16 wants "New project"). Sort labels "SORT" / "GROUP" in My Tasks vs "SORT BY" / "GROUP BY" in projects. | New project, both Sort sheets | L D | `features/projects/strings.ts:31`, `my-tasks/strings.ts` | Low | Fix the strings (all 4 locales). |

### P11: colour roles

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F19 | Leading row icons: **primary blue** in Settings, Project settings, People, Import/Export (`ListRow`). **Muted grey** in task properties (`PropertyRow`). **Foreground** in the project menu (`ActionSheet`). Same role, three colours. | Settings vs Task vs menus | L D | `components/list-row.tsx:54`, `tasks/components/property-row.tsx:52`, `ui/action-sheet.tsx:165` | Medium | P11: leading icons `--muted-foreground` (20). Primary only for "Add …" rows, links and selected checks. Owner may prefer to keep blue in Settings only (section 6). |
| F20 | The empty-state icon tile is a 12-radius square in `--primary-tint`, but the setup screens use a circle in `primary/10`, a different tint. | Setup (contacts, notifications) vs every empty state | L D | `components/empty-state.tsx:40` vs `onboarding/screens/setup-screen.tsx:113` | Low | One `IconTile` used by both. |

### P12 and P13: density, alignment

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F21 | The task-row leading column differs. List view: `px-1` + 48 circle box, title at 64 from the card edge. My Tasks: 48 circle box, title at 48. Rows differ by 8 to 16 pt in text start and by about 4 pt in height. | List view vs My Tasks / Search | L D 200 | `list-view.tsx:160,212` vs `task-row.tsx:119,129` | High (part of F1) | Solved by KD-10.2. |
| F22 | In the Calendar, the "No due date · 1" row sits under the FAB and is partly hidden. The full-size `EmptyState` (with a **chevron-down** icon) fills the day panel. | Calendar | L D | `calendar-view.tsx:460-462` (`icon={ChevronDown}`), `:508` | Low | Compact inline empty row for in-panel empties (P14); bottom padding for the FAB on every list that ends under it. |

### P15 and P16: headers, sheets and menus

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F23 | **Same concept, different control (P17).** Completion is filtered three ways: chips "Not done / Done" (project Filter), a "Show completed" switch (My Tasks Filter), a radio list "All / Not done / Done / Archived" (Search Filter). Group-by is a radio list in My Tasks Sort but chips in the project Sort. Footers say "Show 3 tasks" (3 sheets) or "Done" (Search). | Filter and Sort sheets on project views, My Tasks, Projects, Search | L D | Four separate implementations: `board/components/filter-sheet.tsx`, `my-tasks/components/my-tasks-sheets.tsx`, `projects/components/project-list-sheets.tsx`, `search/components/search-sheets.tsx` | **High** | One `OptionsSheet` scaffold: `SheetHeader`, sections, single choice = radio group, multi choice = chips, the same completion control everywhere, footer "Reset · Save filter… · Show n …". |
| F24 | The project "…" menu mixes the 5 View choices with 3 project actions under one "VIEW" header, with no divider before "Add a task from another project…", "Project settings" and "Pin project". | Project menu | L D | caller of `ActionSheet` in `board/screens/project-screen.tsx` | Low | Second section without a title (or "PROJECT"), with a divider. Destructive items last. |

### P18: press feedback

| ID | Finding | Screens | Modes | Cause | Sev. | Fix |
|---|---|---|---|---|---|---|
| F25 | List-view rows press with `active:opacity-70` and no ripple. My Tasks rows press with `active:bg-accent` + Android ripple. Swimlane / board headers use `rounded-md` / `rounded-lg` press shapes. | List view vs My Tasks | L D | `list-view.tsx:212` vs `task-row.tsx:129-130` | Low | Solved by KD-10.2. Rows always use `active:bg-accent` + ripple (P18). |

### What is already consistent (keep)

- One `EmptyState` component is used in 23 files, with the same tile, title and body.
- The FAB, the bottom tab bar, the back arrow and the header icon colour are the same everywhere.
- Colour tokens are generated from one file (`theme/tokens.ts` → `global.css`) and contrast-tested.
- Every target is ≥ 48 dp, including chips with hit slop.

## 5. How well-regarded task apps handle these patterns

Help centres and changelogs describe *where* controls live much better than *how they look*. Visual details marked "not verified" should be checked in the apps before they are copied.

| Pattern | TickTick | Todoist | Things 3 | Linear (mobile) | Asana (mobile) |
|---|---|---|---|---|---|
| Search · filter · sort | Group and sort sit behind the list's "…" menu ("Group & Sort"), next to view options and hide-completed | One **Display** entry per view opens one sheet with layout, sort, group and filter. A dot marks a view that differs from its default, with "Reset all" | No search field: pull down for Quick Find. No sort or group controls (manual order) | Search is its own tab. Display options for which row properties show | Filter at the bottom left, overflow top right (with a Compact toggle). Users report filter/sort states are hard to see |
| Grouped sections | Time groups (Today, Tomorrow, Next 7 days, Overdue); custom sections in lists | Collapsible sections. Overdue group with its own "Reschedule" action | "This Evening" and date groups; headings group to-dos | Collapsible sections (2025) | Sections can be dragged between New / Today / Upcoming |
| Task row | Checkbox and flag take the priority colour. Smaller-font option for density | Completion circle in the priority colour (P1-P4). Short meta line (date, deadline countdown, project) | Circle checkbox; swipe to schedule | Not verified | Taller rows in 2023 drew complaints; Compact mode added rather than rolled back |
| Add task | Draggable "+" to drop a task at a spot | Draggable "+" (left / centre / right), quick-add parses dates | Draggable Magic Plus, also creates headings | "Create issue" at the top of every screen (2025 redesign) | Not verified |
| Consistency practice | Unified colour settings (v8) | 2021 Android rebuild on a token framework shared by design and code, about 25 components | One corner-curvature and spacing pass across all platforms (3.22) | One surface material applied by one modifier. 2026 refresh: fewer separators and icons, softer edges. Colour tokens exported to Figma from code | Not verified |

Sources: help.ticktick.com/articles/7056594711640801280, help.ticktick.com/articles/7082552170989486080, todoist.com/help/articles/customize-views-in-todoist-AoHhBxFdZ, todoist.com/help/articles/360008608939, webdesignerdepot.com/case-study-redesigning-todoist-for-android, culturedcode.com/things/support/articles/2803582, culturedcode.com/things/blog/2025/09/things-for-os-26, linear.app/changelog/2025-03-19-collapsible-sections, linear.app/changelog/2025-10-16-mobile-app-redesign, linear.app/blog/behind-the-latest-design-refresh, forum.asana.com/t/introducing-a-newly-redesigned-my-tasks-on-mobile/593396.

What this means for Karyavali:

- **Toolbar.** Keep search visible (it is a core action here). Make filter and sort look like part of the same toolbar, and make "changed from default" obvious: tint, badge, and a one-tap Reset in the sheet. Merging filter and sort into one "View options" sheet (Todoist) is a product change and out of scope for this audit. It is noted for later.
- **Lighter structure.** Rounded inset groups and inset (not full-width) hairlines, as Things and Linear have moved to. This matches the owner's preference for the Settings look.
- **One row, one header, one sheet scaffold, one token source.** Every app known for consistency does this. Karyavali's tokens are already single-source; the components are not.
- **Density.** Keep one comfortable density for now. A compact option is a later product decision (Asana, TickTick).

## 6. Decisions the owner needs to confirm

These change written specs, so they need the owner's yes before the subtasks run. The orchestrator can ask them on KD-10.

| # | Decision | Recommendation | Docs to update |
|---|---|---|---|
| O1 | Use **inset rounded groups on all platforms** (drops the "Android full-bleed" rule in ux-spec §15 table lines 3218, 3238, 3247 and in §9 lines 1194, 1668, 2760). Board, Table and Calendar canvases stay edge to edge. | Yes, it is what the owner asked for in examples 1 and 2 | `ux-spec.md` §15, `decisions-log.md` |
| O2 | Separators inside groups: **inset hairlines** (from the text column) or **none** (today's Settings look). | Inset hairlines: they help in long task lists | `design-tokens.md` §7 |
| O3 | Radius scale 6 / 12 / 16 / full (retire 10). Groups = 16, matching Settings. | Yes | `design-tokens.md` §6 |
| O4 | Leading row icons in muted grey everywhere, Settings included. | Yes (Settings loses its blue icons). Alternative: blue in Settings only, written as an exception | `design-tokens.md` §2 |
| O5 | The search field in the toolbar is identified by its icon and placeholder, with a decorative `--border` hairline instead of the 3:1 `--input` outline. Form text fields keep `--input`. | Yes. The 2 pt focus ring stays, and the contrast note is written down | `design-tokens.md` §2.1, `theme/contrast-pairs.ts` comment |

## 7. Proposed subtasks

### 7.1 List (ordered by value)

| ID | Title | What to change and where | Screens | Est. |
|---|---|---|---|---|
| KD-10.1 | Radius, spacing and icon-size tokens | Add semantic radius names (`rounded-control` 12, `rounded-group` 16, `rounded-badge` 6, `rounded-pill`) and gutter/gap names to `tailwind.config.js`. Give `Icon` named sizes (16 / 20 / 24). Move `components/ui/*` (Input, Button, Card, Sheet, SegmentedControl, Chip) to them. Update `design-tokens.md` §5-6 and ux-spec §15 with decisions O1-O5. | All (visual change small: 10 → 12 on controls) | S |
| KD-10.2 | One task row in rounded groups for List view and My Tasks | Merge the List-view `TaskRow` (`board/components/list-view.tsx`) into `tasks/components/task-row.tsx` (one leading column, `scaleWithText` circle, `active:bg-accent` + ripple). Render task rows in inset groups (16 gutter, radius 16, first/last rounding, inset hairlines, "Add task" as the last row). Add a `GroupHeader` (section style, "Name · n", chevron trailing, Overdue / person icons) and use it in List view, My Tasks and Search results. Owner examples 1 and 2. | List view, My Tasks, Search results, linked rows, Archived / Deleted tasks | L |
| KD-10.3 | One style for the search, filter and sort bar | Restyle `SearchFilterBar`: three 48-high controls with the same `--card` fill, 12 radius and hairline. Icons 20. Clear "on" state (tint, primary icon, badge). Search icon scales with text. Extract `SearchField` and use it in the People picker and Add relation (and any other search box found). Owner example 4. | My Tasks, Projects, project views (5), Search, People picker, Add relation | M |
| KD-10.4 | Grouped list component and the Settings screens | Give `ListSection` built-in inset separators, header and footer insets (P13), and slots for avatar / switch / value. `ListRow` takes leading icon colour from P11 and named icon sizes. Move Settings, Appearance, Language, Notifications, People, Groups, WhatsApp templates, Import and export and About onto it, removing hand-built rows and separators. | Settings tab screens | M |
| KD-10.5 | Project settings screens on the grouped list | Move Project settings, Members, Member history, Transfer owner, Statuses, Tags, Fields, Rules, Edit rule and New project onto `ListSection` / `ListRow`. Align field labels with section headers (P13). | Project settings and its children, New project | M |
| KD-10.6 | One sheet header and sheet surface | Add `SheetHeader` (grabber, left title `headline`, 16 inset, optional close or trailing action). Set the sheet surface so groups inside need no outline (F8). Make `ActionSheet` use 16 insets and a second untitled section with a divider (project menu, F24). Migrate every sheet **except** the four filter/sort sheet files (KD-10.7). | All sheets and menus (about 25) | M |
| KD-10.7 | Filter and Sort sheets on one scaffold | Build `OptionsSheet` on `SheetHeader`: sections, single choice = radio group, multi choice = chips. The same completion control in all four Filter sheets. "Sort by" / "Group by" labels and controls the same in all Sort sheets. Footer "Reset · Save filter… · Show n …". Files: `board/components/filter-sheet.tsx`, `my-tasks/components/my-tasks-sheets.tsx`, `projects/components/project-list-sheets.tsx`, `search/components/search-sheets.tsx`. | Filter and Sort on project views, My Tasks, Projects, Search | L |
| KD-10.8 | Group headers in Board, Swimlanes and Calendar | Use `GroupHeader` (from KD-10.2) for swimlane headers and the Calendar day header and "No due date" row. Board column titles use the same "· n" count. Give lists that end under the FAB enough bottom padding. | Board, Swimlanes, Calendar | S |
| KD-10.9 | Segmented control and tabs in dark mode | The selected segment must be lighter than the track in dark (P5). Same radius tokens. Check the status strip tabs on Board / Swimlanes for the same selected-state logic. | Inbox, Task (Comments / History), New project, People picker, Board status strip | S |
| KD-10.10 | One Callout for banners and info cards | Add `Callout` (tone, icon, text, action, dismiss, radius 16, 16 gutter). Replace the Inbox notifications-off banner, Edit rule hint, linked task note, Welcome card, Notifications "Get notified", and both "See who's on Karyavali" cards (screen and People picker) so they share one layout. | Inbox, My Tasks, Edit rule, Linked task, Notifications, People, People picker | M |
| KD-10.11 | Task detail surfaces and comments | Put the Comments thread in the same group surface as History. Property rows use the shared row (icon colour P11, inset hairlines). Notes, "Add details", subtasks, checklist and relations groups use the group radius. Sentence-case and inset checks on section headers ("SUBTASKS · n"). | Task, New task, Linked task | S |
| KD-10.12 | Header bar rules for create and edit screens | Apply P15: Cancel / title / primary text action on every create or edit screen. Back arrow + title on pushed screens. Sentence-case titles ("New project", all locales). Same header title style on the project screen and pushed screens on Android. | New project, New rule, Add person, Import, other create/edit screens, project screen | S |
| KD-10.13 | Empty and inline states | One `IconTile` for `EmptyState` and the setup screens. A compact one-line empty row for empties inside a group or panel (Calendar day, Member history "No changes yet", Search sections), and a meaningful Calendar icon. Skeleton rows shaped like the rows they replace (My Tasks, Inbox, Projects). | Calendar, Members, Search, setup screens, My Tasks, Inbox, Projects | S |
| KD-10.14 | Sweep leftovers and add guardrails | After the rest merge: replace remaining off-scale icon sizes, raw `rounded-md/xl` and hand-written row separators. Add a lint rule or unit test that fails on them in `src/features`. Refresh all tour baselines in light, dark and 200%. Log the result in `progress-log.md`. | All | M |

### 7.2 Order and collisions

Subtasks that share files must run one after another. The rest can run in parallel.

```mermaid
flowchart LR
  T1[KD-10.1 tokens] --> T2[KD-10.2 task rows + GroupHeader]
  T1 --> T3[KD-10.3 toolbar]
  T1 --> T4[KD-10.4 Settings lists]
  T1 --> T6[KD-10.6 SheetHeader]
  T1 --> T9[KD-10.9 segmented dark]
  T4 --> T5[KD-10.5 project settings lists]
  T4 --> T10[KD-10.10 Callout]
  T2 --> T8[KD-10.8 Board / Swimlanes / Calendar headers]
  T2 --> T11[KD-10.11 task detail]
  T6 --> T7[KD-10.7 Filter and Sort sheets]
  T5 --> T12[KD-10.12 header bar]
  T6 --> T12
  T8 --> T13[KD-10.13 empty states]
  T3 & T7 & T10 & T11 & T12 & T13 --> T14[KD-10.14 sweep + guardrails]
```

| Shared file | Subtasks | Rule |
|---|---|---|
| `board/components/list-view.tsx`, `my-tasks/screens/my-tasks-screen.tsx` | .2, .8 | .8 after .2 (it reuses `GroupHeader`) |
| `components/list-row.tsx` | .4, .5 | .5 after .4 |
| `contacts/screens/people-screen.tsx`, `notifications/screens/notifications-screen.tsx` | .4, .10 | .10 after .4 |
| `components/ui/sheet.tsx`, filter/sort sheet files | .6, .7 | .7 after .6; .6 leaves the four filter/sort files alone |
| `members/components/people-picker.tsx` | .3, .6, .10 | .3 changes the search box only, .6 the header only, .10 the contacts card only; run them one after another |
| `board/components/calendar-view.tsx` | .8, .13 | .13 after .8 |
| `board/screens/project-screen.tsx` | .6 (project menu), .12 (header title) | .12 after .6 |

Every subtask must also pass the m0-plan gates. Per the owner's standing rule, that means light, dark and 200% checks and refreshed tour baselines for the screens it touches.
