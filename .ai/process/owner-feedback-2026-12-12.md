# Owner feedback, 2026-12-12 (first prod build, v0.1.0)

Recorded verbatim from the owner's first round of testing. IDs (F-x.y) are added for tracking; status and decisions are tracked in the table at the end.

## 1. Sign-up flow

- **F-1a** Phone number country code: default to India. If coarse location can be had without asking for location permission, use that country instead.
- **F-1b** Phone number: 10 digits only.

## 2. Onboarding flow

- **F-2** Onboarding guides for a first-time user. Replayable from settings.

## 3. Bottom navigation bar

- **F-3a** Search in the center.
- **F-3b** Tapping a tab shows a yellow highlight on the tab icon. The background covers only the icon; it should cover both icon and label.

## 4. My Tasks screen

- **F-4a** Overdue and No due date: collapsible sections.
- **F-4b** View options icon is wrong: use a filter icon (filter combined with sort even better).
- **F-4c** Add search. Layout: "My Tasks" heading left, today's date right. Below it a full-width search, filter and sort row. Settings moves to the bottom navigation as the last item.
- **F-4d** New task / task detail:
  - **i** Remove the collapsed mode. Open the expanded new-task screen directly.
  - **ii** Project and task id are empty when it opens. Task id fills once the user types (autosave); project when the user picks one, else no project.
  - **iii** Field order: project, assignee, due date, priority, tags.
  - **iv** Add details → Checklist: an option to delete the whole checklist.
  - **v** Time spent: remove the quick buttons; the user enters days, hours and minutes. Remove the date from time spent.
  - **vi** Attachments: Add details → Attachment, then not picking a file still shows the Attachments section.
  - **vii** Attachments: open an attachment → ⋯ → Delete: the delete alert does not show. It does show from the task screen (long press → Delete).
  - **viii** Remove "Created by You · 12 Dec 2026" (History has it) and "Also show in 1 other project". Nothing below Comments / History.
  - **ix (a)** Share on WhatsApp: three built-in templates, plus user-defined templates (fully custom with variable fields, or a fork of a built-in). Set a template globally, per project, per status, per task, etc. Maximum customisability.
  - **ix (b)** Tap the notes box, then tap anywhere outside: it does not lose focus.
  - **x** Notes formatting buttons sit outside the box: move them inside, at the top. The box shows at most 6 lines, then scrolls.
  - **xi** Attachments: deleting the last attachment leaves the Attachments section with "Add attachment"; it should disappear.
  - **xii** Add checklist, add no step, tap outside: focus should leave and the empty checklist should be removed.
  - **xiii** Status: make it a field like the others, above the project selector, not a separate control.
  - **xiv** Comments: the bordered "add comment" box pinned to the bottom does not look like part of the Comments tab.
  - **xv** Due date: tapping the calendar for a custom due date crashes the app.

## 5. Projects

- **F-5a** Project screen defaults to List view.
- **F-5b** Rename the default status "Doing" to "In progress".
- **F-5c** Add status: "type" is confusing. Ask only for a name and the status's position.
- **F-5d** Saved filters show after the filter control, in an order the user can change, in a simple way (not drag and drop in the small filter bar).
- **F-5e** Tapping a selected saved filter does not unselect it.
- **F-5f** Board / List / More take a full row. Move the view choice into the project ⋯ menu.
- **F-5g** Calendar view: scrolling down collapses the calendar to one row; scrolling up shows the whole month again. (See the test project of +91 90000 00001.)
- **F-5h** Search replaces all filter chips. Use one search / filter / sort bar: search box, filter icon, sort icon. The filter icon opens a sheet with saved filters at the top and each filter section below. Make this the standard bar everywhere it is used.
- **F-5i** Swimlanes: drop the "type" concept; a lane's name is the status.
- **F-5j** Remove the trailing "Add status" lane; adding a status is in each lane's ⋯ menu.
- **F-5k** Projects list: search / filter / sort bar with saved views.
- **F-5l** Project settings: show the colour as a compact swatch that opens the colours on tap.
- **F-5m** Project key is internal: not shown, not editable.
- **F-5n** Default completion: add two lines explaining it.
- **F-5o** Leave project: move out of Members into a Danger section of Project settings.
- **F-5p** Archive project alert: the Archive button in the destructive colour.
- **F-5q** Project settings autosave: no Save button at the top.
- **F-5r** Project ⋯ menu: remove Members, Archived tasks, Deleted tasks, Archive project (they are in Project settings).
- **F-5s** Tags: the "New tag" button styled like "New field".

## 6. Search

- **F-6** Tapping the Search tab shows Search; tapping it again focuses the search box. Use the search / filter / sort bar.

## 7. General

- **F-7a** i18n: Hindi, French, German. English default; ask the language during onboarding.
- **F-7b** The last member cannot leave a project: tell them they are the last one and must add another member first.
- **F-7c** Settings / account is not a header button; it is a bottom tab.
- **F-7d** Everything autosaves; no Save buttons anywhere.
- **F-7e** Always confirm before a destructive action.

## Decisions (2026-12-12)

Owner-answered:

| # | Topic | Decision |
|---|---|---|
| D5 | Status type (F-5c, F-5i) | Add/edit status asks name + position + one switch "Counts as done". The word "type" leaves the UI; statusCategory stays in data (new non-done statuses are in progress; the first default stays Not started). |
| D7/D8 | New task (F-4d i, ii) | No collapsed quick add. "No project" = the Personal project, shown as "No project" (revised 2026-12-18, KD-2: shown as "Personal", decisions-log). The task is written once it has a title and the user pauses ~1 s or leaves the field; picking another project afterwards is a Move (online). |
| D3 | Tabs (F-3a, F-4c, F-7c) | Five tabs: My Tasks · Projects · Search (centre) · Inbox · Settings. No header profile/settings button. |
| D4 | Tab highlight (F-3b) | Keep the native Material 3 bar; recolour the indicator to the app's primary tint (icon pill only). |
| D11 | WhatsApp templates (F-4d ix a) | Personal templates (3 built-in + custom/forked, with variables). Assign globally, per project, per status, per task; most specific wins: task > status > project > global. Not shared with members. |
| D16 | i18n (F-7a, reverses K6 OUT) | English, Hindi, French, German for app screens and server text (push, daily summary) via people.locale. Language asked in onboarding. Stored data (status names, template names) is not translated. |
| D6 | Calendar (F-5g) | Keep the collapse-on-scroll, but it must expand back to the full month when scrolling up (bug). |
| D10 | Time spent days (F-4d v) | 1 day = 24 h. Entry = days + hours + minutes, no date field (workDate = today, kept in data). |

Defaults taken by the orchestrator (owner may override):

| # | Topic | Decision |
|---|---|---|
| D1 | Country (F-1a) | Default +91; on Android the SIM/network country (no permission) is offered as "Suggested" in the picker. Prod SMS is India only. |
| D2 | 10 digits (F-1b) | Sign-up only (India); Add person and assign keep other countries' lengths. |
| D9 | Project key (F-5m) | Key fields hidden and auto-generated; task ids (ME-12) stay as they are. |
| D10b | Time entry cap | One entry up to 7 days (10,080 min). |
| D12/D13 | Bar (F-4b, F-5d, F-5h) | Search box · filter icon · sort icon. Saved filters sit at the top of the filter sheet, reordered with Move up / Move down; tapping a selected one clears it. |
| D14 | No Save (F-7d) | Edits autosave everywhere. Creating something new keeps one Create/Add button, and the automation rule editor keeps Save (a half-built rule would run). |
| D15 | Confirm (F-7e) | Confirm every delete, remove, leave and archive (incl. archive task); not view or role changes. |
| D17 | "Doing" (F-5b) | New projects get "In progress"; existing projects keep their names. |
| D18 | Onboarding (F-2) | Swipe cards after profile, language picker first; replay from Settings. |
