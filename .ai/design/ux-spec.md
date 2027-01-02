# Karyavali UX spec — validated IA, flows and M0/M1/M2/M3/M4 screens

Status: **v1.0, validated 2026-11-29** by the UX validator. **M2 screen specs (section 12) added 2026-12-05 and validated 2026-12-05** by an independent UX validator (fixes applied in place; challenges listed in the validation report, not applied). **M3 screen specs (section 12A) added 2026-12-05 and validated 2026-12-05** by an independent UX validator (fixes applied in place; challenges listed in the validation report, not applied). **M4 screen specs (section 12B) added 2026-12-05 and validated 2026-12-05** by an independent UX validator (fixes applied in place; challenges listed in the validation report, not applied). Replaces `design/ia-proposal.md` as the design source of truth. Visual tokens live in [design-tokens.md](design-tokens.md).

Words in this file follow `product/glossary.md`. Where this spec conflicts with `features/decisions-log.md`, the decision log wins; my objections are listed in [Decisions I challenge](#20-decisions-i-challenge) and are not applied here unless stated.

Bar: an app Apple could ship as a default iPhone app (Reminders, Notes, Calendar quality), and one that feels just as native on Android.

## Contents

1. Verdict in one page
2. Critique of the proposal
3. Answers to the proposal's open questions
4. Design principles
5. Navigation map
6. Screen inventory
7. Sheet, push or menu: rules
8. Flows
9. Shared components and states
10. M0 screen specs
11. M1 screen specs
12. M2 screen specs
12A. M3 screen specs
12B. M4 screen specs
13. Where M2–M4 features will live
14. Interaction details
15. Platform differences (iOS and Android)
16. Microcopy
17. Accessibility
18. Notes for engineering and the data model
19. Assumptions
20. Decisions I challenge

---

## 1. Verdict in one page

The proposal is a good base: a small tab set, My Tasks as home, progressive disclosure for power features, contextual permission prompts. It needs these changes to reach the bar.

| # | Change | Why |
|---|---|---|
| 1 | Tabs become **My Tasks · Projects · Search** in M1. **Inbox** joins in M2 as the third tab, Search stays last. | An Inbox with nothing in it for a whole milestone is a broken promise. A dedicated Search tab is the current Apple pattern (iOS 26 search tab) and also fits Android. |
| 2 | Search is **one global Search tab**, not a pull-down field on every tab. Inside a project, a search button filters the current view. | Three differently scoped search fields are hard to learn; pull-to-reveal search is hidden on Android. Search is on-device, so global costs nothing extra. |
| 3 | A **"Personal" project is created automatically** at sign-up. The welcome step is "Add your first task", not "Create your first project". | Reminders ships with a default list. First value in about 6 taps instead of about 12. |
| 4 | Onboarding is **4 screens**: Welcome → Phone → Code → Profile (name and photo on one screen). No separate welcome-after-signup screen. | WhatsApp pattern; each screen removed is a drop-off removed. The empty state of My Tasks does the teaching. |
| 5 | **Task detail is a push** (full screen), not a sheet. Sheets are used for quick add, pickers and confirmations. | Detail is deep (subtasks to 3 levels, relations, comments). Drilling down inside a sheet stacks sheets or fights the swipe-to-dismiss gesture. Mail, Notes and Messages push. |
| 6 | Task detail **always shows Status, Due date and Priority** rows (Assignees from M2). Secondary items (Tags since KD-4, Start date, Subtasks, Checklist, Relations, Attachments, Time spent) hide until added. | Hiding all empty rows makes the screen change shape between tasks, so people can't learn where things are. |
| 7 | **"My Tasks" in M1 includes unassigned tasks you created.** (Since KD-99 only in your Personal project.) | In a solo M1 app nothing is assigned, so the proposal's default tab would be empty while the user has tasks. Needs one denormalised field (section 18). |
| 8 | Board: one column per screen with a peek, plus a **status strip** at the top to jump between statuses, and a non-drag **"Move to"** action everywhere. | Paging alone gets lost past 4 statuses. WCAG 2.2 (2.5.7) requires a non-drag alternative. |
| 9 | **Long-press on a card lifts it; letting go without moving selects it (KD-57; it opened the context menu before).** One gesture, two outcomes, as on iOS home screen and Files. | The proposal gave long-press to both drag and quick actions without saying how they coexist. |
| 10 | Create is a **floating "+" button on both platforms** (bottom-right, above the tab bar), contextual per tab. | Keeps the old app's identity, sits under the thumb, and avoids stacking an iOS toolbar on top of a tab bar. |
| 11 | "Invite on WhatsApp" after assigning someone not on Karyavali is an **inline banner in the task**, not an interruption. | The assignment already worked; the invite is a nice-to-have, so it should not block. |
| 12 | Checklist items use **square** checkboxes; tasks and subtasks use **circles**. | Keeps the three ways to split work (decision #9) visually distinct. |
| 13 | Offline is **a quiet subtitle line** on tab roots, plus a "Pending" ID chip on unsynced tasks and a "Waiting to sync" group in History. No banners. | Matches decision #11 (server time only) without hiding anything. |

---

## 2. Critique of the proposal

| Area | Proposal | Verdict | What changes |
|---|---|---|---|
| Navigation model | 3 tabs (My Tasks, Projects, Inbox) + avatar | Keep the shape, fix the timing | M1: My Tasks · Projects · Search. M2: My Tasks · Projects · Inbox · Search. Avatar top-right of every tab root opens Profile and settings. |
| Default tab | My Tasks | Agree, with a fix | Include unassigned tasks you created (change 7). On later launches, reopen the last tab used. |
| Search | Field at top of each tab root, scoped, pull to reveal | Change | One global Search tab. Project screen gets a search button that filters the current view. |
| Create | Bottom toolbar on iOS, FAB on Android | Change | Floating "+" on both. In My Tasks and projects it makes a task; in Projects tab it makes a project. |
| Project header | Name, colour, facepile | Agree | Facepile appears only when the project has 2 or more members (M2). In M1 it is never shown. |
| View switcher | Segmented Board · List, later "More views" | Agree | Segmented control in M1–M3; since F-5f (2026-12-12) the views are a "View" group in the J3 ⋯ menu. The last view used per project is remembered; none stored opens List (F-5a). |
| Board on a phone | One column per screen with peek | Agree, add | Status strip to jump; ghost "Add status" page at the end; auto-page while dragging near the edge. |
| Long-press | Quick actions | Clarify | Long-press lifts; release without moving selects the card (9.9a); right-click shows the context menu. |
| Quick filters | Chips: Mine, Due soon, tags | Adjust | M1 chips: Due soon, Overdue, High priority, then the project's tags. "Mine" arrives in M2 when there are other people. A "Filter" chip opens the full sheet. |
| Task detail container | Full-height sheet | Change | Push. Tab bar hides on detail (as in Messages) to free room for the comment composer later. |
| Task detail hierarchy | Title, status, rows, "Add details", description, collapsed sections, Comments · History | Mostly agree | Fixed core rows (change 6). Subtasks and Checklist are expanded, not collapsed, when present: they are what you came for. M1 shows History alone; Comments · History segmented from M2. |
| Overflow menu | Share, Copy, Move, Archive, Delete | Adjust | Share is a visible nav-bar button (M2), as in the old app where WhatsApp was the signature action. Menu: Pin, (M3) Move, Copy, Add to another project, Archive, Delete. |
| Quick add (superseded by D7/D8: New task opens T3 as a draft) | Bottom sheet, chips, Return keeps open | Agree, add | Status chip when added from a column; date suggestion chip when the title contains "today", "tomorrow" or a weekday (opt-in tap, never silent parsing); expand button to open full detail; drafts survive dismissal. |
| People picker | Search, members, contacts on app, not on app, add by number | Agree, add | "You" at the top; selected people as chips; contacts with several numbers listed per number; inline contacts priming when access is not yet granted; first-time disclosure that assigning adds the person to the project (decision #5). |
| Invite after assigning dormant contact | "Invite on WhatsApp" right after | Change | Inline banner in the task detail with "Send on WhatsApp" and "Not now". |
| Onboarding | Phone → OTP → Name → Avatar → Welcome | Change | Welcome → Phone → Code → Profile. Country defaults to India +91 or the last-used number's country (D1). |
| Permissions | Contacts on first assign, notifications on first assigned | Agree, refine | M0 needs contacts for its exit test, so the People screen (Profile → People) carries the contacts ask in M0. Notifications: asked after you first assign someone, or the first time an assignment reaches your Inbox. iOS 18 limited contacts access is handled. **Since KD-1 (2026-12-18):** first-time setup (O6) explains and offers both once per device; the in-context asks stay for people who chose "Not now". |
| Inbox | Assignments, mentions, comments, status, reminders, digest | Agree, add | Group several events on the same task into one row; filter All · Mentions; tapping a push opens the task with Inbox underneath, so Back lands in Inbox. |
| M2–M4 placement | Only Linked task asked | Expand | Full placement table in section 13. Rule: nothing from a later milestone appears as a disabled or "coming soon" control. |

---

## 3. Answers to the proposal's open questions

| Question | Recommendation | Reasoning |
|---|---|---|
| Three tabs, or Inbox as a header bell with two tabs? | **Inbox as a tab** (from M2), with an unread badge. No bell. | A bell is a web/SaaS pattern; neither Apple nor Material apps use one. In a collaborative app, "what changed" is a primary destination, and a tab badge is the native way to show it. Two tabs would also leave Search without a home. |
| Board on a phone: one column per screen or compact multi-column? | **One column per screen at about 85% width, with a peek of the next**, plus a status strip. | Compact columns truncate titles to 2–3 words and shrink targets below 44pt; they fail at large text sizes. Trello and Jira mobile both moved to single-column paging. At accessibility text sizes the column goes full width and the peek is dropped. |
| Where does Linked task (M3) live without cluttering M1? | **From the task you are looking at**: task detail ⋯ → "Show in another project". A second entry in M3: project ⋯ → "Add a task from another project", which opens Search in picker mode. | You discover the other person's task in My Tasks, Inbox or Search, so the action belongs on that task. Nothing appears in M1 because the menu item simply doesn't exist until M3. |
| Empty states for a brand-new user with no contacts on the app | People screen and picker show the contacts list with "Not on Karyavali yet" under each name and a friendly line on top: "None of your contacts are on Karyavali yet. You can still assign tasks to them. They'll see them when they join." Projects and My Tasks are never empty on day one thanks to the Personal project and the "Add your first task" prompt. | Dormant contacts are legitimate recipients, not an error (glossary). The empty state should point to what still works. |

---

## 4. Design principles

1. **One obvious action per screen.** The floating "+" is always the main action; everything else is secondary.
2. **Simple on the surface, everything one step away.** A new task shows four rows. Power arrives through "Add details", menus and project settings.
3. **Never ask before it matters.** Permissions, invites and settings appear at the moment they are useful.
4. **Instant, always.** Every change is optimistic and saved on the phone first. Sync is mentioned only when it matters.
5. **Shape and words, never colour alone.** Every status, priority, blocked and dormant state has an icon and text.
6. **Native first.** Use the platform's tab bar, navigation bar, menus, date pickers, haptics and back gesture. Custom only where the platform has nothing (the board).
7. **Keep the old app's identity:** the brand blue, near-black dark mode, round completion circles, rounded cards, uppercase section labels, the floating "+". Drop the gradient header card: it costs a third of the screen and reads as decoration.

---

## 5. Navigation map

```mermaid
flowchart TD
  subgraph Onboarding[Onboarding - M0]
    W[Welcome] --> PH[Phone number]
    PH -->|sheet| CC[Country]
    PH --> OTP[Enter code]
    OTP -->|new user| PR[Your profile]
    OTP -->|returning user| SU
    PR --> SU[First-time setup: slides still to answer]
    SU --> SHELL
  end

  SHELL{{App shell: tabs}}
  SHELL --> MT[My Tasks tab]
  SHELL --> PJ[Projects tab]
  SHELL -. M2 .-> IN[Inbox tab]
  SHELL --> SR[Search tab]
  SHELL --> SET[Settings tab: P1 Settings]
  SET --> EP[Edit profile]
  SET --> PPL[People]
  SET --> APP[Appearance]
  SET -. M2 .-> NOTIF[Notifications]
  SET --> ABOUT[About]

  PJ -->|+ sheet| NP[New project]
  PJ --> ARP[Archived projects]
  PJ --> PS[Project screen: Board view / List view]
  PS -->|search button| PS
  PS -->|Filter chip, sheet| FS[Filter and sort]
  PS -->|menu| PSET[Project settings]
  PSET --> STE[Statuses]
  PSET --> TGE[Tags]
  PSET -. M2 .-> MEM[Members]
  PSET --> ART[Archived tasks]
  PSET --> DLT[Deleted tasks]

  MT & PS -->|+| QA[New task: T3 draft]
  MT & PS & SR & IN --> TD[Task detail]
  QA -->|title written| TD
  TD -->|push| TD
  TD -->|menu| STP[Status picker]
  TD -->|sheet| DP[Date picker]
  TD -->|sheet| TP[Tag picker]
  TD -. M2 sheet .-> PP[People picker]
  TD -. M2 sheet .-> SH[Share on WhatsApp]
  TD -. M2 sheet .-> RL[Add relation]
  TD -. M2 .-> AV[Attachment viewer]
  TD -. M2 alert .-> CB[Complete while blocked]
  PS -. M2 facepile .-> MEM
  MEM -. M2 .-> MH[Member history]
  IN -. M2 .-> P8S[Number changed]
  SHELL -. M2 contacts refresh .-> P8S
  QA -. M2 chip .-> PP
  IN -. M2 .-> PS
  TD -. M3 sheet .-> PKR[Project picker: add or move]
  PKR -. M3 alert .-> MV[Move confirmation]
  PKR & TKP -. M3 alert, once .-> LW[Linked task warning]
  TD -. M3 sheet .-> CPY[Make a copy]
  PS -. M3 sheet .-> TKP[Task picker]
  PS -. M3 More menu .-> VW[Table / Calendar / Swimlanes]
  VW -. M3 sheet .-> COLS[Table columns]
  TD -. M3 sheet .-> TS[Time spent]
  DP -. M3 push in sheet .-> RP[Repeat] -.-> RPC[Custom repeat]
  PPL -. M3 .-> GRS[Groups] -.-> GR[Group]
  GRS & GR -. M3 sheet .-> PP
  IN -. M3 daily summary .-> MT
  PSET -. M4 .-> FLD[Fields] -. M4 sheet .-> EFLD[Edit field]
  PSET -. M4 .-> RUL[Rules] -. M4 .-> ERUL[Edit rule]
  PSET -. M4 sheet .-> EXP[Export]
  PSET -. M4 sheet .-> SVT[Save as template]
  NP -. M4 push in sheet .-> TPL[Templates] -.-> TPV[Template preview]
  SET -. M4 .-> IMX[Import and export]
  IMX -. M4 .-> EXP
  IMX -. M4 .-> IMP[Import wizard]
  TD -. M4 sheet .-> FOP[Field options]
  TD -. M4 History entry, owner .-> ERUL
  IN -. M4 rule paused .-> ERUL
```

Solid lines are M0/M1. Dotted lines arrive in M2 or later (M3 and M4 lines are labelled).

### Tab bar by milestone

| Milestone | Tabs (leading to trailing) | Notes |
|---|---|---|
| M0 | My Tasks · Projects · Search | All three show empty states; the shell exists so M1 slots in. |
| M1 | My Tasks · Projects · Search | Full function. |
| M2a | My Tasks · Projects · Search | Shared work ships without push, so no Inbox yet (an empty Inbox for a release breaks verdict change 1). |
| M2b | My Tasks · Projects · Inbox · Search | Inbox inserted third, with an unread badge (12.2). Search stays trailing (iOS 26 places the search tab apart at the trailing edge), so My Tasks and Projects keep their positions. |
| M3, M4 | Same as M2 | New features live inside existing screens (M4: J5, J2, P1, T3). |
| v0.2 (D3, owner feedback 2026-12-12) | My Tasks · Projects · Search · Inbox · Settings | Search in the centre (no iOS search role, so iOS keeps it in the bar). Settings (P1) replaces the header avatar button. Android: the indicator pill is `--primary-tint` and the press ripple `--primary` at 20 %, not the wallpaper colour (D4). |

---

## 6. Screen inventory

ID prefixes: O onboarding, S shell, P profile, T tasks, J projects, X search, I inbox.

| ID | Screen | Purpose | Entry points | Container | Milestone |
|---|---|---|---|---|---|
| O1 | Welcome | Say what the app is; consent line | First launch, after sign-out | Full screen | M0 |
| O2 | Phone number | Start sign-in | O1 Continue; O4 "Change" | Push | M0 |
| O3 | Country | Pick country calling code | O2 country button | Sheet (large) | M0 |
| O4 | Enter code | Verify OTP | O2 Send code | Push | M0 |
| O5 | Your profile | Name (required) and photo (optional) | O4 for new users | Push, no back | M0 |
| O6 | First-time setup | Language, why contacts, why notifications (D16, KD-1) | O5 Done (language); first sign-in or app open on a device with a permission still undecided | Full screen in place of the shell, no back | KD-1 |
| S1 | App shell | Tabs, tab-root headers, floating "+", offline line | After O4/O5; app launch when signed in | Root | M0 |
| P1 | Profile and settings ("Settings" since D3) | Account, preferences, sync state, sign out | Settings tab (D3; was the avatar on any tab root) | Root of the Settings tab, pages push in its stack | M0 (subset), M1 (full) |
| P2 | Edit profile | Change name and photo | P1 profile row | Push | M0 |
| P3 | People | Contacts directory: who is on Karyavali; contacts permission | P1 People row | Push | M0 |
| P4 | Add by phone number | Manual contact entry | P3, people picker (M2) | Sheet | M0 |
| P5 | Appearance | System / Light / Dark | P1 | Push (iOS), dialog (Android) | M0 |
| P6 | About | Version, licence, source, privacy, diagnostics | P1 | Push | M0 |
| P14 | Language | English, हिन्दी, Français, Deutsch (D16) | P1 "Language" | Push | Wave 3 |
| P15 | WhatsApp templates | Default used when sharing, built-ins, your templates (F-4d ix, D11; 12.6.1) | P1 "WhatsApp templates"; T11 "Edit templates" | Push | Wave 3 |
| P16 | WhatsApp template | View a built-in, edit or create one (F-4d ix) | P15 | Push | Wave 3 |
| P17 | Delete account | What happens to each project, what stays, Export first, then a typed confirmation (KD-36) | P1 "Delete account" | Push | KD-36 |
| T1 | My Tasks | What needs me, across projects | Tab | Tab root | M0 empty, M1 full |
| J1 | Projects | All my projects | Tab | Tab root | M0 empty, M1 full |
| J2 | New project | Create a project | J1 "+" | Sheet (large) | M1 |
| J3 | Project screen | Board view and List view of one project | J1 row; task detail breadcrumb; search result | Push | M1 |
| J4 | Filter and sort | Filter, sort, group the current view | J3 Filter chip | Sheet (medium, expands) | M1 |
| J5 | Project settings | Details, statuses, tags, archive | J3 ⋯ menu | Push | M1 |
| J6 | Statuses | Add, rename, reorder, retype, delete statuses | J5 | Push | M1 |
| J7 | Edit status | Name, position and "Counts as done" (D5) | J6 row, "Add status", column ⋯ | Sheet (medium) | M1 |
| J8 | Tags | Add, rename, recolour, delete tags | J5 | Push | M1 |
| J9 | Archived tasks | Restore archived tasks | J5; Done column menu | Push | M1 |
| J10 | Deleted tasks | Restore deleted tasks (Owners and Members) | J5 | Push | M1 |
| J11 | Archived projects | Restore archived projects | J1 bottom row | Push | M1 |
| T2 | New task (D7/D8: T3 as a draft; was Quick add) | Create a task | "+" on T1 and J3; column / section / day "+ Add task" | Push (T3 layout) | M1 |
| T3 | Task detail | Everything about one task | Card or row tap; push; Inbox; Search; subtask row | Push | M1 |
| T4 | Status picker | Change status | Status pill; card menu "Move to" | Menu (sheet if more than 8 statuses) | M1 |
| T5 | Date picker | Due date and Start date | Detail rows (also in the new-task draft) | Sheet (medium) | M1 |
| T6 | Priority picker | Priority | Detail row (also in the new-task draft) | Menu | M1 |
| T7 | Tag picker | Choose and create tags | Detail row (also in the new-task draft) | Sheet (medium) | M1 |
| T8 | Full history | All History entries | T3 "Show all history" | Push | M1 |
| T9 | Description editor | Edit description with formatting | T3 description tap | In place (keyboard toolbar) | M1 |
| X1 | Search | Find projects and tasks on this phone | Tab | Tab root | M0 empty, M1 full |
| I1 | Inbox | What changed for me | Tab; push notification | Tab root | M2 |
| T10 | People picker | Choose assignees and members (mentions use an inline list, 12.4.7) | Assignees row (also in the new-task draft); Members "Add" | Sheet (large) | M2 |
| T11 | Share on WhatsApp | Pick recipients, preview, send | Task detail Share button; invite banner (M2b) | Sheet (medium) | M2b |
| T12 | Add relation | Blocked by, blocks, relates to | Task detail "Add details"; Relations "+ Add relation" | Sheet (large, search) | M2 |
| T13 | Complete while blocked | Warn and override | Completing a blocked task | Alert (iOS) / dialog (Android) | M2 |
| J12 | Members | Roles, remove, leave, transfer ownership | Facepile; J5 | Push | M2 |
| P7 | Notifications | Push toggles, reminder lead time | P1 | Push | M2 |
| P8 | Number changed | Choose what happens to old-number tasks | Contacts refresh detects change; Inbox item | Sheet (medium, not swipe-dismissable) | M2 |
| P18 | Update ready (KD-67) | Restart on a critical over-the-air update | By itself, once such an update is downloaded (12.17) | Sheet (small) | after M4 |
| T14 | Attachment viewer | Full-screen slideshow of all the task's attachments: photos full size, files as a card with "Open" (system preview) (KD-33) | Attachment tile; comment thumbnail; cover | Full-screen modal | M2 |
| T24 | Photo preview | Photos before they are added: crop, rotate, draw, arrow, box, text, hide, leave out, add more (KD-87) | "Take photo", "Choose photos" on a task or comment; "Add a photo to finish" | Full-screen modal; large dialog on the web | M2 |
| T25 | Voice recorder | Record, pause, listen, delete, add a voice note (KD-87) | "Record voice note" in "Attach" and "Add"; the microphone in the comment field | Sheet; dialog on the web | M2 |
| J13 | Member history | Membership events of one project | J12 "Show all" | Push | M2 |
| — | Saved filters | Save and reuse filters | J4 "Save filter"; My Tasks "Save current view" | Chips in J3; items in the My Tasks menu; name dialog (12.14) | M2 |
| T15 | Project picker | Add the task to other projects as a Linked task, or pick where to move it | T3 ⋯ "Show in another project", "Move to project" | Sheet (medium, expands) | M3 |
| T16 | Make a copy | Copy a task into this or another project (Clones relation) | T3 ⋯ "Make a copy" | Sheet (medium) | M3 |
| T17 | Task picker | Add tasks from other projects as Linked tasks | J3 ⋯ "Add a task from another project" | Sheet (large, search) | M3 |
| T18 | Linked task warning | One-time privacy warning | First Linked task into a shared project | Alert / dialog | M3 |
| T19 | Move confirmation | Say what moving changes | T15 Move mode | Alert / dialog | M3 |
| T20 | Time spent | Log, edit and read time entries | T3 "Add details" → "Time spent"; T3 "Time spent" row | Sheet (medium, expands) | M3 |
| T21 | Repeat | Choose a repeat schedule | T3 "Repeat" row (KD-86) | Sheet (medium, expands) | M3 |
| T22 | Custom repeat | Interval, weekdays, month mode, end | T21 "Custom" | Push inside the T5 sheet | M3 |
| J14 | Table view | Tasks as rows, fields as columns | J3 "More ▾" → "Table" | View inside J3 | M3 |
| J15 | Calendar view | Tasks by due date; drag to reschedule | J3 "More ▾" → "Calendar" | View inside J3 | M3 |
| J16 | Swimlanes view | Board split into lanes by assignee, priority or tag | J3 "More ▾" → "Swimlanes" | View inside J3 | M3 |
| J17 | Table columns | Show and hide Table columns (fixed order, decisions-log 2026-12-05) | J14 columns button | Sheet (medium) | M3 |
| P9 | Groups | Your named sets of people | P3 "Groups" row | Push | M3 |
| P10 | Group | Rename, add and remove people, delete | P9 row | Push | M3 |
| — | Presence pill, Daily summary | Who has the task open; morning summary | T3 nav bar; P7 and Inbox | Component; Inbox row | M3 |
| J18 | Fields | The Owner's list of custom fields | J5 "Advanced" → "Fields" | Push | M4 |
| J19 | Edit field | Name, type, Select options | J18 "Add", row | Sheet (medium; large for Select) | M4 |
| J20 | Rules | The Owner's list of automation rules, on/off, order | J5 "Advanced" → "Rules" | Push | M4 |
| J21 | Edit rule | When → Only if → Then builder; recent runs | J20 "Add", row, example; paused-rule Inbox row; History entry (Owner) | Push | M4 |
| J22 | Templates | Blank, built-in and saved templates | J2 "Start from a template" | Push inside the J2 sheet | M4 |
| J23 | Template preview | What a template sets up; "Use template" | J22 row | Push inside the J2 sheet | M4 |
| J24 | Save as template | Save this project's structure | J5 "Data" → "Save as template" | Sheet (medium) | M4 |
| T23 | Field options | Pick a Select value when there are more than 8 options | T3 field row; Table cell | Sheet (medium) | M4 |
| P11 | Import and export | Start an import or an export | P1 "Data" → "Import and export" | Push | M4 |
| P12 | Export | Choose project, format; make and hand over the file | P11; J5 "Data" → "Export project" | Sheet (medium); push in P1's stack on iOS from P11 | M4 |
| P13 | Import | File → where to → columns → values → people → review → progress | P11 "Import tasks from a file" | Push steps in P1's stack (iOS); full-screen dialog (Android) | M4 |

---

## 7. Sheet, push or menu: rules

| Use | When | Examples |
|---|---|---|
| **Push** | A place you go to and may go deeper from; content you read | Project screen, Task detail, Project settings, Full history, People |
| **Sheet** | A short task that ends by returning where you were; creating something | New project, Date picker, Tag picker, People picker, Share, Filter and sort |
| **Menu** (iOS pull-down / Android dropdown) | Pick one of up to about 8 short options, no explanation needed | Status picker, Priority picker, ⋯ overflow, Sort order |
| **Alert / dialog** | A decision with consequences, 2–3 buttons | Delete task, Complete while blocked, Sign out, Archive project |
| **Inline banner** | Optional follow-up that must not block. Always a `Callout` (§15, KD-10.10) | "Not on Karyavali yet" invite, contacts priming in the picker |

Further rules:
- Never stack more than one sheet. If a sheet needs a sub-choice, push inside the sheet's own navigation stack (iOS) or replace the sheet content (Android).
- Sheets with typed input are never dismissed by an accidental swipe without keeping the draft. New project asks "Discard this project?" only if a name was typed.
- Destructive actions sit last in menus, in red, with an icon, and always go through an alert.
- Menu and sheet groups are separated by a line; a group of choices (the View group, statuses) also has a heading (KD-5). A section without a heading (the project ⋯ menu's project actions under its View choices) still gets the line (audit F24).
- **One sheet header (KD-10.6, audit P16).** Every sheet starts with `SheetHeader` under the grabber: the title on the left in `headline` at the 16 inset, then one control at the end. Which one:
  - **Forms that create or commit** (Copy task, New field, Add status, New tag, Save as template, Share, People picker, Add by number): the × (close, `--primary`, 24) in the header; the primary action is a full-width button in the footer (`SheetFooter`). Add relation, Move to project, Export and the Country page sheet also take the ×; there a row (or Export's own button) commits. The × replaces the old "Cancel" text button; the scrim, Android Back and Escape still close as before.
  - **Pickers and sheets that save as you go** (Date, Tags, Field options, Columns, Time spent, Add to project, Add a task, Rename group, Edit field, Edit status, Edit tag): a "Done" text action in the header. Columns keeps "Reset" as an outline button in the footer.
  - **Filter and Sort sheets** (KD-10.7, one `OptionsSheet` scaffold, 9.9): Sort sheets save as you go and take "Done" in the header; Filter sheets have the title only and the footer "Reset" · "Save filter" · "Show {n} tasks", whose primary closes.
  - **Menus** (`ActionSheet`, `OptionMenu`), the colour sheet, the Import person picker, Reactions and the explainer sheets (notifications priming, number changed): the title only; a row, a button or the scrim closes them.
  - A step inside a sheet (Custom repeat, Add by number) adds a back arrow before the title.
  - Menu rows use the same 16 inset as every other sheet (no 20), with muted leading icons (O4).
- **Sheet surface (KD-10.6, audit F8).** A sheet is a raised screen: `--background` in light, `--card` in dark. Groups, fields, chips and the search field inside it use the screen's `--card` fill, which the sheet remaps one step up (white in light, `--popover` in dark), so groups need no outline and look the same as on screens (design-tokens §7.2).
- Menu items, rows and buttons do not end in "…", also when they open another step ("Move to", "Save filter", "Share"). "…" stays only for something in progress ("Sending…"), cut-off text, and rule conditions that are half a sentence ("Priority is…") (KD-5).

---

## 8. Flows

Each flow lists the happy path, then variants. Screen IDs refer to section 6. Copy in quotes is final microcopy (also collected in section 16).

### F1. First launch to first task (M0 + M1)

```mermaid
flowchart LR
  A[O1 Welcome] -->|Continue| B[O2 Phone]
  B -->|Send code| C[O4 Code]
  C -->|auto-submit| D[O5 Profile]
  D -->|Done| I[O6 First-time setup]
  I -->|Last slide answered| E[T1 My Tasks empty]
  E -->|+| F[T2 New task]
  F -->|Return| G[Task in No due date]
```

1. **O1 Welcome.** Tap "Continue".
2. **O2 Phone.** Country is preset to India +91, or the last-used number's country (D1). Android offers the SIM number through the Phone Number Hint picker; iOS offers the number from autofill. Type or pick the number; "Send code" enables once the number is valid. Tap it.
3. **O4 Enter code.** Android fills the code from the SMS (SMS Retriever / User Consent). iOS suggests it above the keyboard. The 6th digit auto-submits; there is no Verify button.
4. **Returning user** (profile exists): goes to S1, last tab, data restored. On a device where a permission is still undecided, its O6 slide comes first. Stop here.
5. **O5 Your profile.** Type a name. Photo is optional. Tap "Done".
5a. **O6 First-time setup** (KD-1). Language, then why contacts, then why notifications. Each permission slide can be passed with "Not now". S1 opens after the last one.
6. In the background the app creates the **Personal** project (key `ME`, see assumption A3) with statuses To do, In progress, Done (D17; older Personal projects keep "Doing").
7. **T1 My Tasks** shows the first-run empty state: "Add your first task" with a primary button of the same name. The floating "+" pulses once (skipped with Reduce Motion).
8. Tap the button or "+". **T2 New task** (T3 as a draft) opens with the title focused, the keyboard up and the Project row showing "Personal".
9. Type "Buy milk", press Return. A light haptic; the task appears under "No due date" behind the sheet. The field clears for the next task.
10. Swipe the sheet down. Done: 4 screens of onboarding and up to 3 setup slides, about 9 taps plus typing.

Variants:
- **Offline at O2:** "Send code" shows the error "You're offline. Connect to the internet to get a code." The button stays enabled for retry.
- **Wrong code:** boxes turn red with an error icon, a warning haptic, "That code didn't work. Check it and try again." Digits stay selected so typing replaces them.
- **Expired code:** "This code has expired." with "Send a new code".
- **Too many attempts / rate limited:** "Too many tries. Try again in {n} minutes." The minutes come from the auth service, never hard-coded.
- **App killed during onboarding:** reopening resumes at the last unfinished step (O4 if a code was sent less than its validity ago, else O2).

### F2. Assign a task to a contact who is not on Karyavali (M2)

1. **T3 Task detail** → tap the "Assignees" row ("Add").
2. **T10 People picker** opens. If contacts access was never asked, a priming card sits at the top of the list with the P3 wording: "See who's on Karyavali" / "Assign tasks to people you know. Their names are saved to your account, for you only." / "Allow contacts". Project members and "Add by phone number" are listed below it, so the picker works either way.
3. Type "Raj". Results: "Plumber Rajesh" with a dashed avatar ring and the subtitle "Not on Karyavali yet". If the contact has two numbers, two rows: "Plumber Rajesh (Mobile)", "Plumber Rajesh (Work)".
4. Tap the row. A check appears and a chip "Rajesh" joins the selected strip at the top.
5. Rajesh is not a member, so he is in the project with own tasks only: he will see this task and its subtasks (decision #5 revised, owner ruling C1; KD-103). If you are the Owner, a switch "Add as a Member" appears above the Done button, off by default (12.5).
6. Tap "Done". The Assignees row shows Rajesh with the dashed ring.
7. An inline banner appears under the Assignees row: "Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know." Buttons: "Send on WhatsApp" and "Not now". "Send on WhatsApp" runs F5 with only Rajesh ticked; the message includes the install link. In M2a, before T11 exists, the button reads "Send invite" and opens the system share sheet with the task invite text (12.13). "Not now" hides the banner for this person on this task.
8. History records "You assigned Rajesh". If "Add as a Member" was on, it also records "You added Rajesh to the project (joins when they sign up)".
9. When Rajesh signs up, the dashed ring becomes a normal avatar everywhere and History records "Rajesh joined Karyavali". From M2b, you (the person who assigned him) also get a push and an Inbox item: "Rajesh joined Karyavali and can now see Buy router." (16.3 recipients).

Variants:
- **Contact with no phone number:** row is dimmed with "No phone number" and cannot be selected (VoiceOver: "Dimmed").
- **Offline:** creating the dormant person needs the server (`ensureDormantPerson`). The selection is accepted, the avatar shows a small clock badge, and the row reads "Rajesh · Adds when you're online". It resolves on sync. (Engineering note in section 18.)
- **Viewer role:** the Assignees row is read-only; no "Add".

### F3. Move a card, and complete a task with an open blocker (M1 move, M2 blocker)

Drag path:
1. **J3 Board view.** Long-press a card for 300 ms. It lifts (scale 1.03, shadow), a light haptic fires. Selecting does **not** start as long as the finger moves more than 8 pt.
2. Drag towards the right edge. Within 24 pt of the edge, the board pages to the next column after 400 ms; a selection haptic fires each time the target column changes. The status strip highlights the column under the finger.
3. Drop between two cards. A placeholder gap shows where it will land. The card settles (spring, 220 ms); medium haptic. History later shows "You moved this from Doing to Done".
4. If the card is released without moving: selecting starts with it ticked (9.9a). Pin, Archive and Delete are then in More.

Non-drag path (also the screen-reader path):
1. Hold the card → "Change Status" in the bar (9.9a), or right-click → "Move to" → T4 Status picker listing statuses grouped by type, current one ticked.
2. Or in T3 tap the Status pill, or tap the completion circle (moves to the first Done status of the project).
3. VoiceOver/TalkBack: custom actions on every card: "Move to {status}" for each status, "Complete", "Pin", "Open".

Completing with an open blocker (M2):
1. Target status has type Done and the task has open blockers (`openBlockerCount > 0`).
2. The card settles in the Done column with a dashed outline (pending). A warning haptic fires.
3. Alert: title "Complete while blocked?" Body "Buy router is blocked by Configure network (HOME-9, Doing)." With 2+ blockers: "Buy router is blocked by 2 open tasks: Configure network and Order cable." Buttons: "Complete anyway" (default emphasis, not red: it is allowed) and "Cancel".
4. "Cancel": the card springs back to its old place. "Complete anyway": dashed outline goes, success haptic; History records "You moved this to Done while it was blocked by HOME-9".
5. On a Done task the Blocked badge is hidden; the Relations section still lists the blocker.

Variants:
- **Sorted view:** when the project is sorted by anything other than "Manual", reordering inside a column is off. Dragging still moves between columns; the card lands in its sorted place. Footnote under the chips: "Sorted by Due date. Drag to reorder is off."
- **Viewer:** holding a card selects it, with Open and Pin in More; drag does nothing; the right-click menu explains "You can view this project but not change it."
- **Viewer assigned to the task (M2, 12.1):** the bar has Change Status and Complete for that card (the right-click menu "Move to" and "Complete"); drag stays off for Viewers so the board behaves the same on every card.
- **Offline:** identical; the move is saved on the phone.

### F4. Open a task, comment with an @mention, read History (M2)

1. **T1 My Tasks** → tap "Buy router". **T3** pushes; tab bar slides away.
2. Below the details, a segmented control: "Comments · History". Comments is selected when the task has comments or other people; History otherwise. Whenever Comments is selected, the composer is pinned to the bottom of the screen and the task and its thread scroll above it, like a chat (KD-38).
3. Tap the composer ("Add a comment"). Keyboard rises; the composer rides on it, and the comments that were just above it stay just above it.
4. Type "@am". A suggestion list appears above the composer: project members first, then contacts (decision #10). Each row: avatar, name, and "Not on Karyavali yet" where true.
5. Tap "Amit". The text becomes a token "@Amit" (primary colour, deleted as one unit by backspace).
6. If Amit can't see this task: before sending, an inline line above the composer. For the Owner: "Amit can't see this task." with "Add to project and send" and "Send anyway". For others: "Amit can't see this task, so they won't be notified." with "Send anyway" and "Edit". (12.4.7, assumption A24.)
7. Tap send (arrow button, enabled when text is not empty). The comment appears at once with a small clock "Sending"; it turns to a timestamp on sync. From M2b, Amit gets a push "Karan mentioned you" and an Inbox item (in M2a he sees the comment live when he opens the task).
8. Long-press the comment: Reply, React, Copy, Edit, Delete (own comments only).
9. Tap "History". A chronological list, newest first: avatar, sentence, relative time. E.g. "You changed Priority from Medium to High · 2h". Comment adds, edits and deletes appear here too (edit shows "edited a comment", not the text diff, to keep it short; tapping the entry shows old and new text).
10. Entries older than the last 20 show behind "Show all history (63)" → T8.

Variants:
- **Offline:** comment shows "Waiting to send" with a clock; it sends on reconnect. If it fails (lost access): the text stays in the composer as a draft with "Couldn't send. You no longer have access to this project."
- **Mention someone not on Karyavali:** allowed; they see it when they join. No push is sent.

### F5. Share a task on WhatsApp with two assignees (M2)

1. **T3** → nav-bar "Share" button (share icon, label "Share").
2. **T11 Share on WhatsApp** sheet:
   - Message preview (read-only, monospace off, WhatsApp bold shown as bold) exactly as specified in `features/whatsapp-share.md`.
   - "Send to" list with checkboxes: "Amit" ✓ and "Rajesh" ✓. All assignees except you are listed and ticked by default.
   - Row "Send without choosing a person" (opens WhatsApp's own chat picker).
   - Row "Copy message".
   - Primary button "Send to 2 people".
3. Tap it. WhatsApp opens on the chat with Amit with the text filled. The user taps send in WhatsApp and comes back.
4. On return the sheet shows step 2 of 2: "Next: Rajesh" with "Open WhatsApp" (primary) and "Skip". A progress line "1 of 2 sent".
5. After the last one: sheet shows "Shared with Amit and Rajesh" with a success haptic, then closes after 1.2 s. History records "You shared this on WhatsApp with Amit and Rajesh".

Variants:
- **Task has no assignees (or only you):** the list is replaced by the message preview and the button "Choose a chat on WhatsApp".
- **WhatsApp not installed:** primary button becomes "Share" and opens the system share sheet with the same text. "Copy message" stays.
- **Person has no usable number:** row dimmed "No phone number".
- **User does not come back from WhatsApp:** next time the app opens, the sheet is gone; nothing is logged for unsent people (we cannot know). Only people for whom WhatsApp was opened are logged as "shared".

### F6. Receive an assignment: push → Inbox → task (M2)

1. Push arrives: title "Karan assigned you a task", body "Buy router · Home setup · Due Fri" ("· Due …" is left out when the task has no due date).
2. Tap it. The app opens on the **Inbox** tab with **T3 Buy router** pushed on top. The Inbox item is marked read. Back goes to Inbox.
3. Without tapping the push: open the app. The Inbox tab shows a badge "1". Tap Inbox. The row: unread dot, Karan's avatar, "**Karan** assigned you **Buy router**", "Home setup · 2m". Tap → T3.
4. The task also appears in My Tasks under its due-date section.
5. App in the foreground when it arrives: no system banner; the Inbox badge increments and a light haptic fires. (iOS: foreground presentation set to badge only.)

Notification permission:
- First offered by first-time setup (O6), once per device. If the person chose "Not now" there, it is asked again in context: right after you assign someone for the first time ("Get notified when Amit replies?"), or the first time an item reaches your Inbox ("Get notified when someone assigns you a task?"). A priming card with "Turn on notifications" and "Not now" comes first; the system dialog follows only after "Turn on". These cards wait a day after the O6 slide, so the two never ask one after the other; "Turn on" in the Inbox and P7 works at once.
- If off: Inbox shows a dismissable row at the top: "Notifications are off. You'll only see updates here." with "Turn on".

### F7. Contacts permission denied (M0)

1. The O6 contacts slide, **P3 People** (M0) or the people picker (M2) explains and offers "Allow contacts".
2. System dialog → "Don't Allow".
3. The card changes to: "Contacts are off" / "You can still add people by phone number, or turn on contacts in Settings." Buttons: "Add by phone number" (primary) and "Open Settings".
4. **P4 Add by phone number:** country, number, and "Name (only you see this)". "Add". The person appears in the list with that name; if they are on Karyavali their avatar loads.
5. The app never shows the system prompt again by itself. P1 shows "Contacts: Off" under People.

Variants:
- **iOS limited access (iOS 18+):** list shows the shared contacts and a row at the top "Karyavali can see 12 contacts." with "Choose more" (opens the system limited-access picker).
- **Android "Don't ask again":** "Allow contacts" changes to "Open Settings" because the system won't show the dialog again.
- **Matching fails (server error):** contacts show without "on Karyavali" status and a row "Couldn't check who's on Karyavali." with "Try again".

### F8. Offline: create and edit, then sync (M1)

1. Phone goes offline. Within 2 s, every tab root's subtitle line shows a cloud-off icon and "Offline · Changes are saved on this phone". Nothing else changes; no banner, no modal.
2. Create "Call electrician" in Home. The card appears at once. Where the short ID would be, a muted chip shows a cloud-upload icon and "Pending" (decision open 3).
3. Open it, set due Friday, move it to Doing. All instant.
4. In T3, History shows a group at the top: "Waiting to sync" with the local changes in muted text ("You set Due date to Fri 5 Dec"). They carry no time, because the server time will be used (decision #11).
5. Connection returns. Subtitle shows "Syncing…" with a small spinner for as long as there are pending writes (at least 600 ms so it doesn't flicker), then the line disappears.
6. The Pending chip crossfades to "HOME-13". History's waiting group is replaced by real entries with server time.

Variants:
- **Sync failed** (e.g. access removed while offline): the task card gets a cloud-alert icon; T3 shows a row at the top: "Couldn't save your changes. You no longer have access to Home setup." with "Copy my changes" (copies text fields) and "Dismiss". P1's sync row shows "1 change couldn't be saved".
- **Same field changed by someone else meanwhile:** last write wins (Firestore). History shows both edits. (Assumption A9.)
- **Sign out while pending:** blocked; alert "You have 3 changes that haven't synced yet. Connect to the internet, then sign out."
- **Search offline:** works (on-device), no message needed.

### F9. Phone number change prompt (M2, L7)

Trigger: a contacts refresh finds that a device contact you have assigned tasks to now has a different number in the same contact slot (iOS contact identifier / Android lookup key + number label). Name matching alone never triggers it.

1. Shown on next app open, after the shell has loaded (never during onboarding or while editing).
2. **P8 sheet** (not swipe-dismissable; it has its own "Decide later"):
   - Title: "Rajesh has a new number"
   - Line: "+91 98765 43210 → +91 91234 56789" (full numbers: it is your own contact).
   - Question: "What should happen to tasks you created that are assigned to the old number?"
   - Option card 1, selected by default: **"Keep as is"** / "Past tasks stay with the old number. New tasks use the new number."
   - Option card 2: **"Move my tasks to the new number"** / "4 open and 9 done tasks will move to the new number." (counts computed on device from cache: tasks you created, assigned to the old number)
   - Primary button "Confirm". Secondary text button "Decide later".
3. Confirm with option 2: a progress state "Moving 13 tasks…"; on success "Moved 13 tasks to Rajesh's new number." Each task's History shows "You moved this from Rajesh's old number to the new one".
4. "Decide later" files an Inbox item "Rajesh's number changed. Review" that reopens P8.

Variants:
- **Offline:** "Confirm" is allowed; the sheet closes with "Will finish when you're online." The Inbox item stays until done.
- **New number is already on Karyavali:** option 2 description adds "Rajesh is on Karyavali with this number."
- **Old number was dormant:** no prompt is needed (record simply updates, per data model).

---

## 9. Shared components and states

### 9.1 Task card (Board view)

| Region | Content | Rules |
|---|---|---|
| Cover (M2) | Image, 96 pt high, top corners rounded | Only when a cover is set. Hidden at accessibility text sizes. |
| Title | Task title | `callout` 16/21 medium. Up to 3 lines, then ellipsis (5 lines at accessibility sizes). |
| Meta row (wraps) | In this order: short ID or "Pending" chip · priority icon · due date · Blocked badge (M2) · subtask progress · checklist progress · tags (max 2, then "+n") | `footnote` 13/18. Wraps to more lines instead of truncating. Items absent when empty. |
| Trailing (M2) | Assignee facepile, max 3 + "+n" | Dormant assignees get a dashed ring. |
| Pin | Small pin icon before the ID | Only when pinned. |

States:

| State | Treatment |
|---|---|
| Default | `--card` surface, radius 12, padding 12, 1 pt `--border` in light mode, none in dark. |
| Pressed | Surface darkens to `--accent` for 100 ms. |
| Lifted (dragging) | Scale 1.03, shadow `elevation-drag`, 0.98 opacity on the origin gap placeholder. |
| Pending sync | "Pending" chip with cloud-upload icon instead of ID. |
| Sync failed | Cloud-alert icon in `--destructive` + text "Not saved" in the meta row. |
| Overdue | Due date text in `--destructive` with calendar-alert icon; text says "Yesterday" / "Mon 1 Dec" (the icon and red mark it; screen reader says "Overdue"). |
| Due today | Due text "Today" in `--primary`. |
| Blocked (M2) | Badge: octagon icon + "Blocked" in `--blocked` on `--blocked-bg`. |
| In a Done status | Title in `--muted-foreground`, no strikethrough on the board (the column already says it). |
| Linked task (M3) | Layers icon + "{project} · {original status}" in the meta row; no priority, tags, facepile or cover; stopped updating = 60% opacity + "No longer updated". Full spec in 12A.6. |
| Viewer | Same visuals; no drag. |

Screen reader label (one element, in this order): "{title}. {ID}. {status}. Due {date}, overdue. {priority} priority. Blocked. {n} of {m} subtasks done. Tags {list}. Assigned to {names}." Absent parts are skipped. Hint: "Double-tap to open. Actions available."

### 9.2 Task row (List view, My Tasks, Search)

| Region | Content |
|---|---|
| Leading | Completion circle, 24 pt visual (grows with the text size, up to 1.5x), 48 target, in a 48 leading column that starts 4 inside the group, so the circle lines up with the group header text. Empty circle (Not started), half-filled (In progress), filled check (Done). Tapping toggles Done / back to the first Not started status. A Linked task shows the 24 layers tile (radius 6) instead, not a button (12A.6). |
| Body | Title (`body` 17/22), meta row as cards plus, outside a project, a project chip (colour dot + project name). Text starts 52 from the group edge; 12 above and below, 16 on the right. |
| Trailing | Facepile (M2). No chevron (Reminders style). |
| Press | The whole row, the leading column included, gets the `--accent` highlight plus the Android ripple, and on web the keyboard focus ring, drawn just inside the row so the rounded group does not clip it (KD-35). The circle is its own control on top of the row (not inside it): pressing it completes the task without opening it, with its own 48 target and label. Task detail subtasks use the same row. |

**One row, in rounded groups (KD-10, audit KD-10.2).** List view, My Tasks, Search results, Archived tasks and Deleted tasks use the same row layout (`TaskRowFrame` in `tasks/components/task-row.tsx`). Rows sit in inset rounded groups (design-tokens §7.1): 16 gutter, `--card`, radius 16 on the first and last row, an inset hairline between rows from the text column (52), none above the first or below the last. In List view, "Add task" is the group's last row (plus icon in the leading column, text in `--primary` in line with the titles); a section with no tasks shows a group with only that row.

**Group header** (`components/group-header.tsx`): `section` text "NAME · n", text 32 from the screen edge, 48 high, on `--background` so it can stick. Optional leading icon (Overdue: alert icon and text in `--destructive`; a task-only project: person icon). A header that folds is a button with a trailing chevron (down = open, right = folded) and `expanded` state; others are headings. 16 above a header that follows a group; none above the first one under the toolbar. Used by List view, My Tasks, Search results, the Calendar agenda (day header and "No due date · {n}", 12A.11) and the Swimlanes lane headers (12A.12, KD-10.8). Inside a Board column (lane headers) it has no screen gutter and no fill: text 12 in from the column's 8 padding, in line with the card text, a leading avatar, priority icon or tag dot, and 8 extra above every lane but the first. Board column titles keep the larger `headline` but use the same "Name · n" count (the " · n" in `--muted-foreground`).

Completing from a row: circle fills with a check (180 ms), success haptic, row stays 1.5 s (so a mistaken tap can be reversed by tapping again), then collapses into "Completed". With Completion "All" (My Tasks filter) it stays and the title gets a strikethrough plus `--muted-foreground`.

Swipe actions (both platforms, always mirrored in the long-press menu):
- Leading swipe (left-to-right): "Complete" / "Reopen".
- Trailing swipe: "Pin" and "Delete" (Delete opens the alert, never instant).

### 9.3 Status pill

Rounded pill: status name + chevron-down (D5: no type icon). Background tint by status (tokens `--status-*`). Tap opens T4. Label for screen readers: "Status: Doing. Button."

### 9.4 Person (avatar and row)

| Element | Active | Not on Karyavali yet | You |
|---|---|---|---|
| Avatar | Contact photo, else profile photo, else initials on a colour derived from personId | Initials on `--muted`, 1.5 pt **dashed** ring in `--muted-foreground` | Your photo |
| Name | L2 rule: your contact name, else profile name, else masked number `+91 98765 XXXXX` | Same rule | "You" in lists; your name in History third-person contexts for others |
| Subtitle | None, or number label ("Mobile") when the contact has several numbers | "Not on Karyavali yet" in `--muted-foreground` | — |
| Screen reader | "Amit" | "Rajesh, not on Karyavali yet" | "You" |

Never use red, warning icons or the word "invite" as the dormant marker; the label is neutral (glossary).

### 9.5 Empty state pattern

Centred in the remaining space (a pushed screen that is only an empty state, J8 and J18, uses `EmptyScreen`, which also scrolls in a short window or at large text): icon tile → title (`title3` 20/25 semibold) → body (`subhead` 15/20, `--muted-foreground`, max 2 lines) → optional primary button. No illustrations. Old app's sparkle icon tile is kept as the style.

**Icon tile (KD-10.13).** One shape everywhere (`IconTile`, `components/ui/icon-tile.tsx`): a square with the control radius 12, `--primary-tint` fill, icon in `--primary`; decorative, hidden from screen readers. 56 with a 28 icon in empty states, the O6 setup slides (which had a 64 circle in a different tint), the session error, the notifications priming sheet and the Import start and result pages (KD-10.14; the "stopped" result takes the `destructive` tone: `--destructive-tint` fill, `--destructive` icon); 40 with a 20 icon for an Inbox system row (bell, sun, phone) in place of an avatar.

**Where the full empty state goes, and where a row does (audit P14).** The full pattern is only for a screen, or a whole view, with nothing to show. An empty group or panel inside a screen is one **empty row** (`EmptyRow`, in `components/empty-state.tsx`): muted `subhead` text at the row inset (16 inside the group, 32 from the screen edge), 48 high, as the group's only row or followed by its "Add …" row. Used for the Calendar empty day ("Nothing due.", then "+ Add task" as the group's last row), member history in J12 and J13 ("No changes yet."), Transfer owner with no one to choose, and a rule's "Recent runs". J13 with no events at all shows the same row on the background without a group. Search has no empty sections: a results section is left out when it has no rows, and no results at all is the full pattern.

### 9.6 Loading, error, offline patterns

| Situation | Pattern |
|---|---|
| First load of a list with no cache | Skeleton rows (3–5), shimmer off when Reduce Motion is on; after 10 s add "Still loading…". Skeleton rows have the shape of the rows they replace (KD-10.13): My Tasks a group header bar and task rows in an inset rounded group (24 circle in the 48 leading column, title and meta lines, inset hairlines; `TaskRowsSkeleton`); Inbox a day header bar and rows with the unread-dot column, 40 avatar, sentence and meta lines; Projects rows with the 40 project tile, name and subtitle lines in the projects group; Member history a day header bar and a group of sentence-and-time rows |
| Any later load | Show cached data at once; no spinner |
| Action failed (network) | Never block: the action is queued (offline-first) |
| Action failed (rejected by server) | Inline row on the affected item + P1 sync row; never a modal |
| Offline | Subtitle line on tab roots only |
| Screen-level error (e.g. project removed while open) | Replace content with empty-state pattern: "This project isn't available" / "It was archived or you were removed." / "Go to Projects" |
| J3 project with no answer after 10 s (offline and not cached, or a busy phone) | Skeleton becomes "Can't load this project yet" / "Check your internet connection. It opens by itself once it loads." / "Go to Projects" (`project.stalled`); the listener stays on and the project replaces it when it arrives. J3 takes the project and its tasks from the Projects list / Search data already on the phone when its own listeners have not answered yet |
| Deleted task opened from a stale link or Inbox | "This task was deleted" / "{name} deleted it on 3 Dec." / Owner sees "Restore" |

### 9.7 Tab-root header

| Region | iOS | Android |
|---|---|---|
| Title | Large title that collapses on scroll | Top app bar, `headline-small`, collapses to small on scroll |
| Subtitle line (under title) | Empty unless offline/syncing | Same |
| Trailing | Optional screen action. My Tasks: today's date, short and localised ("Sat, 12 Dec"; screen reader hears the long date) (F-4c). No avatar: Settings is a tab (D3) | Same |
| Offline | Subtitle line replaced by cloud-off icon + "Offline · Changes are saved on this phone" | Same |

### 9.7a Header bar on pushed, create and edit screens (KD-10.12, audit P15)

| Screen kind | Left | Title | Right | Examples |
|---|---|---|---|---|
| Pushed screen (read, or saves as you go) | Back arrow (the stack's own: "‹" on iOS, "←" on Android and the web) | The screen's name | Optional icon actions, never a list's create "+" (that is the floating "+", 9.8, KD-30) | Project settings, People, Edit profile, a saved WhatsApp template, Task detail, New task (a T3 draft that autosaves, D7/D8) |
| Create or edit screen that commits with a button | "Cancel" | "New project", "New rule", "Edit rule", "Add by phone number", "New template" | The primary text action, semibold: "Create", "Save", "Add" (disabled, at 40 %, until it can run) | J2 New project, J21 New rule / Edit rule, P4 Add by phone number, P16 new WhatsApp template |
| A step inside such a screen | Back arrow to the previous step | The step's name | The screen's own action if the step has one, else nothing | J22 Templates and J23 preview inside J2; When / Only if / Then inside J21 |
| Wizard (P13 Import) | Step 1: "Cancel". Later steps: back arrow. While importing: "Close" | "Import" | "Cancel" on the steps after the first; the primary action ("Next", "Import") is the full-width button under the step | P13 |

- Built from `HeaderTextButton`, `HeaderBackButton` and `HeaderIconButton` (`apps/mobile/src/components/navigation/header-buttons.tsx`): 48 pt targets, `--primary`, header icons 24 (`lg`). A step's back arrow sits where the stack's own does, and its title starts where every pushed screen's title starts: on Android 72 from the edge (16 bar inset, the 48 button, then 8, `leadingTitleGap`), so the title does not jump between a step and a normal screen. "Cancel" keeps each screen's unsaved-changes question (New project: "Discard this project?"; Edit rule; Import once a file is picked).
- Titles are in sentence case in every language ("New project", not "New Project"). Header titles use one style: `headline` (17 semibold) on iOS and the web, title-large (`title3`, 22) on Android, also the project name on J3. At large text a title shrinks to fit, never below its 100 % size, then truncates.
- Sheets follow §7 (`SheetHeader`), not this table.

### 9.8 Floating "+" button

56 pt circle, `--primary` fill, plus icon in `--primary-foreground`, bottom-right, 16 pt from the edge and 16 pt above the tab bar (on the web: above the bottom bar in a narrow window, in the content's bottom-right corner beside the rail in a wide one). Every list that scrolls under it (List view, Board and Swimlanes columns, Table, the Calendar agenda, My Tasks, Projects and the KD-30 screens below) ends with 96 pt of bottom padding (`FAB_CLEARANCE` in `components/ui/fab.tsx`: 16 + 56 + 24), so its last row or "Add task" scrolls clear of the button (KD-10.8). Hidden while the keyboard is up and on screens without a create action (Search, Settings). Long-press: none (no hidden features). Built from `Fab` (`components/ui/fab.tsx`); the plus is the only icon, the label names the action.

**When a screen gets the floating "+" (KD-30, 2026-12-19).** A screen whose main content is a list the person adds to gets the floating "+" for that create action, on the phone and the web, and the action leaves the header: a small top-right icon is easy to miss on a wide web window. It is shown only to people who can add (Owner-only lists hide it for others) and goes away at a list's limit (the footnote says why). Kept alongside it: a "+ Add …" row at the end of a list (Fields, Tags, Rules, like "Add task" at the end of a column). Not for detail and edit screens of one thing (task, rule, template), sheets, or a short fixed list whose "+ Add …" row is already in the content (J7 Statuses).

**While the list is empty (KD-30 follow-up, 2026-12-24).** The floating "+" is not shown while the empty content has its own add button, and comes back with the first item: one add control at a time. It stays where the empty content has no add button (P15), while a list loads, and when a search finds nothing. T1, J3 and J1 are not changed: they keep it at all times.

| Screen | The add control while empty |
|---|---|
| P9 Groups, J8 Tags, J18 Fields, J20 Rules | The empty state's button |
| P3 People | The empty state's button, or "Add by phone number" on the contacts card (always on the web) |
| P10 Group | The "Add people" row |
| J12 Members (only you) | The hint row "Add people to share this project." |
| P15 WhatsApp templates | The floating "+" ("Your templates" is one line of text, with no button) |

| Screen | Label | Shown to | testID |
|---|---|---|---|
| T1 My Tasks, J3 project | "New task" | Owner, Member | `my-tasks.fab`, `project.fab` |
| J1 Projects | "New project" | Everyone | `projects.new-project` |
| P15 WhatsApp templates | "New template" | Everyone, under 20 own templates | `share-templates.new` |
| P3 People | "Add by phone number" | Everyone, once there are people | `people.add-button` |
| P9 Groups | "New group" | Everyone, once there is a group | `groups.new` |
| P10 Group | "Add people" | Everyone (own groups), once it has people | `group.add-people` |
| J12 Members | "Add people" | Owner, once there is another member | `members.add` |
| J18 Fields | "Add field" | Owner, 1 to 9 fields, not archived | `fields.add` |
| J8 Tags | "New tag" | Owner, once there is a tag, not archived | `tags.add` |
| J20 Rules | "Add rule" | Owner, from the first rule up to the limit, not archived | `rules.add` |

iOS 26: glass-tinted variant; Android: Material 3 FAB (large, primary container is replaced by brand primary).

### 9.9 Search / filter / sort bar (F-5h, D12/D13)

The standard bar wherever a screen can be searched or filtered (J3, J1 Projects (F-5k), X1 Search (F-6); My Tasks adopts it). One full-width row: search box · filter icon · sort icon. At large text (130% and up) the two icons move to a second line, right-aligned, so the search box keeps the full width.

**One toolbar style (KD-10.3, O5).** The three controls read as one toolbar: each is 48 high with a `--card` fill, radius 12 (`rounded-control`) and the decorative `--border` hairline, 8 apart; icons are 20. The search icon grows with the text (up to 1.5×); the filter and sort icons stay fixed. A filter or sort that is **on** shows a `--primary-tint` fill, a `--primary` edge and `--primary` icon, plus its badge (count, or a dot). The search box is the shared `SearchField`, which every picker that searches also uses (People picker, Add relation, Add a task, Add to another project / Move to project, Tags, Select options, Country): on a sheet it keeps the `--card` fill, which the sheet remaps one step above its own surface (design-tokens §7.2), so it still stands apart. Form text fields (names, notes, numbers, the group name in the People picker) are not search fields and keep `Input` with the 3:1 `--input` outline.

| Control | Label | Behaviour |
|---|---|---|
| Search box | Placeholder per screen ("Search in this project"); label "Search in project" | Filters as you type. "×" (label "Clear search") empties it |
| Filter icon | "Filter"; "Filter, {n} on"; "Filter, saved filter {name} on" | Opens the screen's Filter sheet. On (tinted, selected) when any filter or a saved filter is on; badge with the count, or a dot for a saved filter at count 0 |
| Sort icon | "Sort"; "Sort, {sort}" | Opens the Sort sheet. On (tinted, dot) when the sort is not the default. Absent where there is nothing to sort (Calendar view) |

Every target is 48 dp. **Filter sheet:** "Saved filters" first (12.14), then the screen's filter sections, footer "Reset" · "Save filter" · "Show {n} tasks". **Sort sheet:** the sort choices, "Done" in the header.

**One scaffold for every Filter and Sort sheet (KD-10.7, audit F23 / P17).** All eight sheets (project views, My Tasks, Projects, Search) are `OptionsSheet` (`apps/mobile/src/components/options-sheet.tsx`) on the raised sheet surface (§7):

| Part | Rule |
|---|---|
| Header | `SheetHeader`, title on the left ("Filter", "Sort"). Sort sheets apply as you go, so the header ends in the "Done" text action (`sort.done`). Filter sheets have no header control; their footer closes |
| Sections | 24 apart, each a header in the `section` style at the row text inset and one filled group (radius 16, no outline). **Single choice = radio group** (`ChoiceGroup`: `ListRow`s with the check, role radio, inset hairlines). **Multi choice = chips** (`ChipGroup`: chips wrapped in the filled group, 16 in, so they line up with the header) |
| Completion | The same radio group wherever tasks can be filtered by it: "All" · "Not done" · "Done" in J4; "All" · "Not done" in My Tasks (My Tasks has no "Done only"); Search's "Show" adds "Archived". Titled "Completion" (Search keeps "Show", since Archived is not a completion state) |
| Sort labels | "Sort by" and "Group by" (My Tasks used "Sort" and "Group"), both radio groups in every Sort sheet; Swimlanes' "Lanes" too |
| Footer (Filter) | `OptionsFooter`: "Reset" and "Save filter" as text buttons, then the primary "Show {n} tasks" (live count, closes). One row that wraps the primary onto its own full-width line at large text or in long languages. Search has no count before a query and no saved filters: "Reset" · "Done" |
| Saved filters | First, as a filled group (12.14): bookmark icon and name, `--primary` with a check when on; Move up, Move down and ⋯ beside the row (under it at large text) |

testIDs: `{place}.search-input`, `{place}.search-clear`, `{place}.filter-button`, `{place}.sort-button` (place: `project`, `my-tasks`, `projects`, `search`; Search keeps `search.input` / `search.clear` for its box); `sort.sheet`, `sort.done`; `saved-filter.item-{filterId}`, `saved-filter.up-{filterId}`, `saved-filter.down-{filterId}`, `saved-filter.more-{filterId}`.

### 9.9a Selecting tasks and the selection bar (KD-48, KD-57 to KD-64, KD-89)

Select many tasks, then change them at once. Design and all 16 actions: `../rfcs/KD-48-bulk-actions.md`. Built so far: Change Status, Complete / Reopen, Assign, Unassign, Unassign me, Nudge, Share on WhatsApp, Due date, Priority, Tags, Pin / Unpin, Move to project, Make a copy, Show in another project, Export, Archive / Unarchive, Delete, Restore. Used by J3 (List, Board, Swimlanes, Table), T1 My Tasks, X1 Search, and J9 and J10 (Restore only). Calendar (J15) has no selecting.

| Starts with | Where | Ticked at the start |
|---|---|---|
| Hold a task and let go | Touch, every width. On the Board, hold and move still drags | That task |
| "Select" button at the end of the 9.9 row | Windows 600 or wider | Nothing |
| "Select" in the right-click menu, after "Open" | Mouse, keyboard menu key | That task |
| Screen reader action "Select" on the row or card | Everywhere | That task |

It stops with "×" (label "Stop selecting"), with Back (the browser's Back on web), and when an action has started (Nudge: when it is sent; Share on WhatsApp: when something was shared and the sheet is closed). Closing a sheet or an alert keeps the selection.

**Bar (`BulkBar`).** Takes the place of the 9.9 bar at the same height, 48: `--primary-tint` fill, `--primary` edge, radius 12. "×" · "{n} selected" with "Filtered · {n}" under it while a filter or search is on · actions · More. In List and Table it stays fixed at the top instead of scrolling with the header.

| Width of the bar | Shows |
|---|---|
| Under 340 | 2 actions, icons; "Filtered" without a number |
| 340 to 639 | 3 actions, icons; "Filtered · {n}" |
| 640 and wider | Icons with words, "Select all {n}", "Filtered · {n} of {m} tasks shown"; no More unless it has something. 2 actions, 3 from 800, 4 from 960, 5 from 1120 |
| Text at 130% and above | Two lines: count, then the icon buttons (3 actions), right-aligned, as the 9.9 bar does |

Places go to Complete, Change Status, Assign, Nudge, Archive, in this order. When one of them is not possible the next takes its place, then the others in the order of More.

**More** (sheet): "Select all {n} shown" (narrow bars), then the actions that have no place in the bar, in the order Nudge, Share on WhatsApp, Assign, Unassign, Unassign me, Due date, Priority, Tags, Pin, Move to project, Make a copy, Show in another project, Export, Archive, Delete (last and red). With exactly one task ticked also the rest of that task's menu: Open or Open original, Move up, Move down, Archive, Remove from {project}, Delete. With tasks of several projects a footnote says why Change Status, Tags and Move to project are missing: "To change the Status or tags, or to move tasks, select tasks from one project only."

**While selecting**
- Anywhere on a row, card or Table row ticks or unticks it. Nothing opens, no Table cell picker, no swipe, no drag.
- The completion circle is replaced by a round tick (24, `--primary` when ticked); on cards it sits at the top right. A ticked row or card has a `--primary-tint` fill, a ticked card also a `--primary` edge.
- "Select all" in each group header, Board column and Swimlanes cell, for the tasks shown there.
- "+" is hidden, "Add task" is dimmed in place, the header ⋯ is disabled.
- A task that stops matching the filter leaves the selection. Folded groups count as shown.
- Shift-click (web; List, Table, My Tasks, Search) ticks every visible row between the last ticked one and this one.
- Viewers can select; they see only the actions they may use.

**Actions.** An action shows when at least one ticked task allows it. Complete becomes Reopen when all are done. One ticked task takes the ordinary path of that task (same alerts, same notification). For two or more, one alert comes first when some would be skipped, are Blocked, or still wait for other people's part: "Change 4 of 6 tasks?" with one line per reason. Tasks already in that Status are "need no change".

Archive and Delete always ask. Archive is Unarchive when every ticked task is archived (X1).

| Action | Title | Text |
|---|---|---|
| Archive | "Archive 6 tasks?" | "They move to Archived tasks. You can restore them anytime." |
| Delete | "Delete 6 tasks?" | "They and their 4 subtasks are removed for everyone. Owners and Members can restore them from Deleted tasks." With Linked tasks also "1 is a Linked task: it is removed here, its original stays." |
| Unarchive, Restore | "Restore 4 of 6 tasks?" | Only when some are skipped |

With skipped tasks the title is "Archive 4 of 6 tasks?" and each reason has a line. A subtask ticked together with its parent goes with the parent: it is in the text, not in the number.

**Nudge (KD-61).** For the people and tasks of 12.4.12, over any number of projects and tasks; needs a connection. There when at least one ticked task has someone to nudge.

| Case | What happens |
|---|---|
| Nothing skipped | Sent at once. "Nudging…", then "Nudged {n} people" (one ticked task: "Nudged {names}", as from T3) |
| Some skipped | First "Nudge about 4 of 6 tasks?" with a line per reason: view only, archived, Linked task, project archived, done, "nobody else has to finish them", "you already nudged about them today" |
| All nudged today | "You already nudged today. You can nudge again tomorrow." |
| People not on Karyavali yet | After sending, the alert and the WhatsApp list of 12.4.13, one row per person with all their tasks; the message leaves the project out when their tasks are from several. Nobody on Karyavali: the list opens at once |
| Offline, or it fails | "Connect to the internet to nudge." / "Couldn't nudge. Try again."; the tasks stay ticked |

Each person gets one Inbox row and one push for all their tasks (16.3). One nudge per task per day for each person who nudges: a second selection the same day is sent for the tasks not nudged yet. "Nudge everyone" has its own limit and stays possible. testIDs `bulk.nudge`, `bulk.nudge-whatsapp`.

**Share on WhatsApp (KD-89).** For everyone who can see the tasks, over any number of projects; works offline. One ticked task: T11 (12.6) as from its own page, templates included. Two or more: one sheet in which each person gets one message with only their tasks. Texts of the messages: `../features/whatsapp-share.md`.

| Region | Label / content | Behaviour |
|---|---|---|
| Header | "Share on WhatsApp", under it "{n} tasks" | — |
| Preview | The first message of the first ticked person; nobody ticked: the one for any chat | As in T11: 8 lines, then "Show full message" |
| "Template · Simple list" (KD-98) | Opens as in 12.6.1: "Simple list" ("Title, due date and link"), the built-ins, your templates, "Edit templates"; no "Use for this task" | Always starts with "Simple list", whatever single tasks use; a pick counts for this share. Each task is written with it, the greeting comes once. Under it, when it applies: "This template has the name and the task in one sentence, so the name comes with every task." (testID `share.template-note`) |
| "SEND TO" | The assignees of the ticked tasks except you, all ticked, each with "{n} tasks" and, when the list is split, "{n} messages" | No number: dimmed, "2 tasks · No phone number". Not on Karyavali yet: "Gets the install link" |
| "Send without choosing a person" | "{n} tasks" | The whole list, without a greeting, in WhatsApp's chat picker |
| "Copy message" | — | Copies the whole list as one text, never split |
| Lines under it, when they apply | "Too long for one WhatsApp message: sent as numbered messages." · "Very long titles are shortened." (simple list) · "A very long task goes on in the next message." (templates) · "2 tasks have nobody else assigned. Only “Send without choosing a person” includes them." · "1 is skipped: it is a Linked task and follows its original." · "Some subtasks couldn't be loaded, so they are not in the message." (12.6.1) | testID `share.note` |
| Button | "Send to {n} people" / "Send to Amit" / disabled "Choose someone"; no other assignee on any task: "Choose a chat on WhatsApp"; WhatsApp not installed: "Share" (the whole list) | Starts the sequence |

The sequence is that of 12.6. With a split list each message is a step: "Next: Amit, message 2 of 3" (any chat: "Next: message 2 of 3"), and "1 of 4 sent" counts messages. History gets one "shared this on WhatsApp with {names}" per task, with the people whose message with that task was opened; offline it follows later. Closing the sheet without sharing keeps the selection. Not there when only Linked tasks are ticked. testIDs `bulk.share`, `share.note`, `share.template-list`, `share.template-note`, and those of T11.

**Move to project (KD-62).** For Owners and Members, with tasks of one project; needs a connection. T15 in Move mode ("{n} tasks", "These tasks are here now"), then an alert. The server moves them one by one, so there is no limit and closing the app stops nothing. One ticked task moves as in 12A.7.

| Part | Content |
|---|---|
| Title | "Move 6 tasks to Garden?" · with skipped ones "Move 4 of 6 tasks to Garden?" |
| Always | "They get new IDs. Status: To do → To do, Doing → In progress." (each Status the tasks have now, and the first of the same type there) |
| When they apply | "Their 4 subtasks move with them." · "2 of them will no longer be subtasks." · tags and fields as in 12A.7 · "{name} isn't a Member of Garden and will see only their own tasks there." / "{n} assignees aren't in Garden and will keep access to these tasks only." · "Their Linked tasks in other projects keep following them." · a line per skip reason |
| Last | "You can close the app meanwhile." |
| Buttons | "Move" · "Cancel" (keeps the selection) |

| Then | Message |
|---|---|
| At work, on every screen, also after the app was closed and opened again | "Moving 40 of 250 tasks to Garden". Swiping it away hides it until the end |
| All moved | "Moved 250 tasks to Garden" |
| Some could not be moved | "Moved 247 tasks to Garden. 3 couldn't be moved." with up to three of them and why ("Pay rent: it is archived"), then "and {n} more". It stays until closed. "Try again" ticks those tasks, on the screen where the move was started |
| Not started | "Connect to the internet to move tasks." / "Couldn't move the tasks. Try again." |

A task that can't be moved stays where it was, complete. Rights are checked for each task when its turn comes. The person who moved them also gets an Inbox row with the result (16.3), so it can be read later; it opens the list of the tasks that stayed, each with its reason, or the project. testID `bulk.move`.

**Make a copy (KD-63).** For everyone who can see the task, over any number of projects. One ticked task: T16 as from its own page, offline too. Two or more: T16 without "Title", with one set of choices for all; the server makes the copies, so it needs a connection to start.

| Part | Content |
|---|---|
| Project | The project all of them are in, when you are Owner or Member there; else your Default project |
| INCLUDE | "Subtasks ({n})", on · "Checklists", on · "Assignees", off, with "People who aren't Members of {project} see only their own tasks there." Each only when a task has some; while "Subtasks" is on, theirs count too, and "Checklists" and "Assignees" are also there when some subtasks are not on this device |
| Note | A line per skip reason (archived, Linked task, project archived) · "Tags not in {project} are left out: {tags}." · the same for fields |
| Footnote | "Notes, priority, tags, dates and repeat are copied. Comments, History, attachments and time spent are not. Each copy and its original show each other under Relations. You can close the app meanwhile." |
| Button | "Copy {n} tasks" |
| Offline, after a tap on the button | "Connect to the internet to copy tasks." in the sheet; the tasks stay ticked |

With "Subtasks" on, a subtask ticked together with its parent goes with it and is not counted. With it off, each ticked subtask is copied by itself. testIDs `bulk.copy`, `bulk.copy-sheet`, `bulk.copy-note`, `bulk.copy-offline`, and those of T16.

**Show in another project (KD-63).** For everyone who can see the tasks, over any number of projects, when there is another project to show them in. Not for a task seen only through one above it. One ticked task: T15 in Add mode, as from its own page. Two or more: T15 with one tap on one project (rows as in Move mode, without "This task is here now"), then:

1. "Show 4 of 6 tasks in Garden?" · "Show", only when some can't: "2 are in Garden already." and a line per skip reason.
2. The privacy alert T18 in its words for several tasks, once per account for one or many.
3. The server adds them one by one. Subtasks don't come along; a ticked subtask is shown by itself.

testID `bulk.show-in`.

**Export (KD-64).** For everyone who can see the tasks, over any number of projects and tasks; needs a connection. P12 (12B.13) with "Tasks · {n} tasks" in place of the project, for one ticked task too.

| Part | Content |
|---|---|
| In the file | Exactly the ticked tasks, archived ones too. A subtask only when it is ticked itself |
| Not in it | Linked tasks (a line says so: "1 is skipped: it is a Linked task and follows its original."), rules |
| Tasks of one project | "{KEY}-{yyyy-mm-dd}.csv" or ".json" |
| Tasks of several | CSV: "karyavali-{yyyy-mm-dd}.zip" with one CSV per project. JSON: one file, "karyavali-{yyyy-mm-dd}.json" |
| One of them is gone or can't be seen any more | No file: "Some of these tasks are gone, or you can't see them any more. Close this and select them again." |

There is no "Include archived tasks" switch. Each file counts as one of the 10 exports a day. The tasks stay ticked until a file was made and the sheet is closed. testIDs `bulk.export`, `export.note`, and those of P12.

**Messages of the three server jobs.** As for Move above, in their own words: "Copying 40 of 250 tasks to Garden", "Copied 247 tasks to Garden. 3 couldn't be copied." · "Adding 40 of 250 tasks to Garden", "Added 247 tasks to Garden. 3 couldn't be added." with the reason per task, among them "that project shows it already" and "you can't open it" (then without its title). A task that failed leaves nothing in the target.

**Assign, Unassign, Unassign me (KD-59).** Assign and Unassign are for Owners and Members, Unassign me for every assignee, also a Viewer or someone with the task only.

| Action | Shows | Then |
|---|---|---|
| Assign, two or more tasks | T10 with nobody ticked and the line "They are added to 6 tasks. People already assigned stay." The button is "Add". No "Add as a Member". Tasks of several projects: no "In this project" section | Saved at once; an alert only when some are skipped |
| Assign, one task | T10 with its assignees ticked, as from T3 | As from T3 |
| Unassign, two or more tasks | Sheet "Unassign people": each person on the tasks with "On 4 of 6 tasks", most tasks first; tick them, then "Unassign" | Taken off the tasks they are on |
| Unassign me | Alert "Unassign yourself from 6 tasks?" with one of: "You will no longer see 2 of them." · "You will no longer see them." · "You can still see them." | "Unassign" |

A task that would have more than 10 people is skipped, with a line in the alert. Someone picked by number who is not on Karyavali yet is added as a second change once their number is known (offline: when online again); its message has one "Send invite" for all of them. Failed: "Couldn't assign {name}. Try again."

**Due date, Priority, Tags, Pin (KD-60).** The first three are for Owners and Members, Pin for everyone who sees the task. One ticked task opens its own picker and is saved as from T3. None of them tells anyone.

| Action, two or more tasks | Shows | Then |
|---|---|---|
| Due date | T5, starting on the date they share, else today. Under "Add a time" a row "Move by days" (not when none of them has a date); "Tasks that have a time keep it." when one of them has a time and "Add a time" is off | A new day keeps each task's time; a time set here goes on all. "No date" clears |
| Due date → "Move by days" | Sheet: Later / Earlier, − {n} days + (1 to 365), quick 1, 7, 14, 30 days, "Each task keeps its own time.", "Change" | Tasks without a date are skipped: "1 is skipped: it has no due date." |
| Priority | T6; ticked only when they all have the same | Set on all |
| Tags (one project) | T7: a tag on all is ticked; on some it has a dash and "On 2 of 3 tasks". Tapping that one goes dash → on all → off all → dash | Only tapped tags change |
| Pin; Unpin when all are pinned | Nothing | Your own pins; "Pinned 3 tasks" / "Unpinned 3 tasks". New pins go last |

They ask only when some tasks are skipped ("Change the due date of 4 of 6 tasks?"). Repeating tasks have no due date (KD-86): "2 are skipped: repeating tasks have no due date.", and "Due date" isn't offered when all of them repeat. A task that would have more than 50 tags is skipped. For someone who is only assigned (KD-77), "No date" also skips a task that repeated before, whose next one is there: the rules let only Owners and Members remove its date. Move to project skips tasks they may edit but not move: "2 are skipped: only Owners and Members of their project can move them."

**J9 and J10.** Selecting starts the same ways ("Select" sits above the list on the right; the right-click menu is Open (J9), Select, Restore). The tick takes the place of the row's Restore button and the bar has Restore. Not for Viewers, nor in J9 of an archived project.

| After | Message |
|---|---|
| All saved | "Changed 4 tasks", with " · 2 skipped". Also "Archived", "Deleted" and "Restored 4 tasks" |
| More than 100 tasks | "Saving 300 of 1,240 tasks" until the server has them all |
| Some refused | "Changed 1,140 tasks. 100 couldn't be changed." · "Try again" (selects those). Stays until dismissed |

No Undo (K9). Offline it works the same; the rest is saved when the app is open and online again.

**Tasks behind an Inbox row.** A row about several tasks opens "Tasks", a list of them however many there are; each opens its task. One task in the change gives the ordinary row.

Accessibility: on phones a row or card has role checkbox with its checked state; on web it stays the same button with `aria-pressed`, so keyboard focus is not lost when selecting starts. The count is a polite live region. Space or Enter ticks. Every icon button has its label.

testIDs: `{place}.select-button`, `bulk.bar`, `bulk.stop`, `bulk.count`, `bulk.filtered`, `bulk.select-all`, `bulk.select-all-{group}`, `bulk.complete`, `bulk.change-status`, `bulk.archive`, `bulk.delete`, `bulk.restore`, `bulk.more`, `bulk.more-sheet`, `bulk.status-sheet`, `bulk.tick-{taskId}`, `bulk.confirm`, `bulk.confirm-cancel`, `bulk.due`, `bulk.priority`, `bulk.tags`, `bulk.pin`, `date-picker.move-by-days`, `bulk.move-days-sheet`, `bulk.move-days-later`, `bulk.move-days-earlier`, `bulk.move-days-count`, `bulk.move-days-{n}`, `bulk.move-days-done`, `task-menu.select`, `archived-tasks.menu-{key}`, `deleted-tasks.menu-{key}`, `bulk-list.screen`, `bulk-list.row-{taskId}`.

---

## 10. M0 screen specs

Format: regions top to bottom, then states. "Target" means the touch target (44 pt iOS / 48 dp Android minimum). All text uses the type tokens in design-tokens.md and scales with Dynamic Type / font scale.

### O1 Welcome

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Top (35% of height) | App icon | 88 pt, rounded per platform mask | Decorative (hidden from screen readers) |
| Title | Text | "Karyavali" (`large-title`) | Heading role |
| Subtitle | Text | "Plan tasks and share them with the people in your phone." | — |
| Feature list | 3 rows: icon + title + one line | "Projects at a glance" / "See every task by status, in your own columns." · "Your contacts are your team" / "Assign tasks to anyone in your phone." · "Works offline" / "Everything saves on your phone first." | Apple "welcome" layout; icons tinted `--primary` |
| Bottom | Footnote | "By continuing, you agree to the Terms and the Privacy Policy." | "Terms" and "Privacy Policy" are links (open in-app browser), each a 44 pt target |
| Bottom | Primary button, full width | "Continue" | → O2 |

States: none. At accessibility sizes the content scrolls and the button stays pinned at the bottom.

### O2 Phone number

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | iOS "‹" / Android "←" | → O1 |
| Title | Text | "Your phone number" (`title1`) | Heading |
| Body | Text | "We'll text you a code to confirm it's you. Carrier rates may apply." | — |
| Field row | Country button | Flag + "+91" + chevron | Opens O3. Label "Country code, India, plus 91" |
| Field row | Phone input | Placeholder "Phone number" | `keyboardType=phone-pad`, `textContentType=telephoneNumber`, `autoComplete=tel`; formats as you type (libphonenumber "as you type"); autofocus. Pasting "+44 7…" switches country automatically. Android: Phone Number Hint API offered on focus. |
| Error line | Text, icon | See states | Below the field; announced as a live region |
| Bottom (keyboard-attached) | Primary button | "Send code" | Disabled until the number is valid for the country. Tap → loading → O4 |

| State | What changes |
|---|---|
| Empty | Button disabled |
| Invalid on blur | Error: "Check the number. It looks too short." / "...too long." |
| Sending | Button shows spinner and "Sending…"; field read-only |
| Offline | Error: "You're offline. Connect to the internet to get a code." |
| Rate limited | Error: "Too many tries. Try again in {n} minutes." |
| SMS failed | Error: "We couldn't send the code. Try again." |
| Returning from O4 via "Change" | Field prefilled, cursor at end |

### O3 Country (sheet)

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Header | Title, Close | "Country" / "Cancel" (iOS) or "×" (Android) | — |
| Search | Field | "Search countries" | Matches name or code ("+44", "uk") |
| Section "Suggested" | Rows | SIM country (Android, else the mobile network's country; no permission) when it is not India. Never the device region. Neither known (or India): no "Suggested" section, the list starts with all countries | Does not change the default country (+91 or the last-used number's country) |
| Section "All countries" | Rows | Flag, name, "+code" trailing | Tap selects and closes. iOS: section index A–Z |

States: no results → "No countries match "{q}"".

### O4 Enter code

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | — | → O2 |
| Title | Text | "Enter the code" | Heading |
| Body | Text + link | "Sent to +91 98765 43210." + "Change" | "Change" → O2 prefilled |
| Code field | 6 boxes (one hidden TextInput) | — | `textContentType=oneTimeCode`, `autoComplete=sms-otp`, number pad, paste supported (WCAG 3.3.8). Auto-submits on the 6th digit. Screen reader treats it as one field: "Verification code, 6 digits". |
| Status line | Text | See states | Live region |
| Resend | Text button | "Resend code in 0:30" (disabled) → "Resend code" | Countdown from the auth service's value |

| State | What changes |
|---|---|
| Waiting | Boxes empty, first one focused |
| Checking | Boxes dim, small spinner, "Checking…" |
| Wrong code | Boxes red border + error icon, warning haptic, short shake (none with Reduce Motion), "That code didn't work. Check it and try again." Digits selected |
| Expired | "This code has expired." + "Send a new code" button |
| Too many tries | "Too many wrong codes. Try again in {n} minutes." Field disabled |
| Offline | "You're offline. Connect to check the code." Field stays filled; auto-retries on reconnect |
| Success | Success haptic → O5 (new) or S1 (returning) |

### O5 Your profile

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | No back | — | Signed in already; back would be confusing. Android back = leave app. |
| Title | Text | "Your profile" | Heading |
| Body | Text | "Your name and photo are shown to people you work with." | — |
| Avatar | 96 pt circle | Initials of the typed name, else person glyph | Tap = same as "Add photo" |
| Avatar action | Text button | "Add photo" / "Change photo" | Menu (the same sheet as "Add attachment", 12.4.5): "Take photo", "Choose photo", "Remove photo" (if set). Uses the system photo picker (no library permission needed). Camera permission asked only on "Take photo". Square crop step. |
| Name | Text field, label above | "Name" | `textContentType=name`, words capitalised, max 40 characters, autofocus |
| Bottom (keyboard-attached) | Primary button | "Done" | Disabled until the trimmed name is not empty |

| State | What changes |
|---|---|
| Name empty | Button disabled. On attempt via keyboard Return: "Enter your name." |
| Saving | Button spinner. Profile saves locally first; continues even if photo upload is still running |
| Photo upload failed | Continues to S1; P1 avatar shows a small alert badge and P2 says "Photo didn't upload. Try again." |
| Offline | Allowed (profile saves locally); synced later |

### O6 First-time setup (D16, KD-1)

Replaces the intro cards and "Replay intro" (D18, removed by KD-1). Up to three slides, shown in place of the app, one at a time. A slide comes only when there is something to answer:

| Slide | Shown when | Title | Text | Buttons |
|---|---|---|---|---|
| Language | New sign-up, once per person on the device | "Choose your language" | "You can change it any time in Settings → Language." + the P14 options (English selected by default; applies at once) | "Next" |
| Contacts | Contacts access never asked on this device. Not on the web (no address book) | "Find people in your contacts" | "Assign tasks to people you know, and see them by the names you use." · "Your contacts' numbers are sent to our server to check who is on Karyavali. Numbers that match no one are not stored." · "For those that match, the name and number are saved to your account so the web app can show them. Only you can see them. You can turn this off in Settings → People." | "Allow contacts" · "Not now" |
| Notifications | Notifications never asked on this device (Android 13+, iOS, browsers with push) | "Know when you're needed" | "Get a notification when someone assigns you a task, mentions you or comments, when a task changes status, and when one is due." · "Choose which ones you get in Settings → Notifications." · "Everything still shows up in your Inbox." | "Turn on notifications" · "Not now" |

| Case | Behaviour |
|---|---|
| Main button | Opens the system prompt; nothing else in setup does. Allowed, refused or failed: the next slide |
| "Not now" | Next slide, no prompt. The permission stays undecided, so the in-context asks (P3, T10, F6) still work |
| Answered slide | Never comes back on that device, also for another account. Permissions belong to the device |
| Existing account on a new device, or an update from a version with the intro | Permission slides only, if undecided |
| App closed part-way | Starts again at the first unanswered slide |
| A permission can't be read within 3 s | Its slide is left out; the app opens |
| Deep link or page address | Opens after the last slide |

Layout: icon, title, text and points scroll; the buttons stay at the bottom and their labels wrap at 200 %. One centred column (440) in wide windows. No Back: Android back leaves the app, as on O5. Screen readers hear the title of each new slide. Stored under `karyavali.intro`, the key the intro used.

testIDs: `setup.screen`, `setup.title`, `setup.language`, `setup.contacts`, `setup.notifications`, `setup.next`, `setup.allow`, `setup.not-now`, `language.option-{locale}`.

### S1 App shell

| Region | Content |
|---|---|
| Status bar | System. Light/dark content follows theme. Android: edge-to-edge, transparent system bars. |
| Tab-root header | See 9.7 |
| Content | Tab content |
| Floating "+" | See 9.8 (M1 onwards; hidden in M0 because nothing can be created) |
| Tab bar | Native tab bar: iOS UITabBar (Liquid Glass on iOS 26), Android Material 3 navigation bar with active indicator pill. Icons + always-visible labels. Use expo-router native tabs. Android: labels grow with the font size up to 130 % only, so all five fit at 200 %. |

Tabs (M0/M1): "My Tasks" (checklist icon), "Projects" (folder / grid icon), "Search" (magnifier; on iOS 26 uses the search tab role). M2 inserts "Inbox" (tray icon, numeric badge, "99+" cap). Since D3: "My Tasks" · "Projects" · "Search" (centre, no search role) · "Inbox" · "Settings" (gear icon, P1).

Behaviour:
- Tapping the active tab scrolls to top; a second tap on a pushed stack pops to root (both platforms). Search: tapping the active tab focuses the search box (F-6).
- Tab state (scroll, stack) persists while switching.
- On launch: last used tab (decision from the old reference "Remember last view"); first launch after sign-up: My Tasks.
- Cold start from a deep link (e.g. `karyavali:///profile/appearance`) while signed in: the link opens once the session is ready, instead of the last tab. Signed out: Welcome; the link is not opened after sign-in.

M0 empty states (nothing can be created yet in M0):

| Tab | Title | Body |
|---|---|---|
| My Tasks | "Nothing here yet" | "Your tasks will show up here." |
| Projects | "No projects yet" | "Projects will show up here." |
| Search | "Search your tasks" | "Find tasks and projects on this phone." |

### P1 Profile and settings

iOS: large sheet with its own nav stack, "Done" at top right. Android: push with "←". **Since D3:** P1 is the root of the Settings tab, titled "Settings"; its pages push in the tab's stack and there is no "Done".

| Section | Row | Value / control | Milestone |
|---|---|---|---|
| (header card) | Avatar 64 pt, name, phone number (full, it's yours) | Tap → P2 | M0 |
| Sync | "All changes saved" (check icon) / "Saving 3 changes…" / "1 change couldn't be saved" + "Details" | Only the error state is tappable → list of failed items with "Copy" / "Dismiss" | M1 |
| General | "People" | Subtitle "Contacts: On / Off / Limited" → P3 | M0 |
| General | "Appearance" | "System" / "Light" / "Dark" → P5 | M0 |
| General | "Language" | Current language in its own script → P14 (D16) | Wave 3 |
| General | "Approver" (KD-94) | "No approver" (the default) / "You" / a name → menu (P1a). Once someone is named, under the group: "Only the approver can mark tasks done in the projects you own. A project or a task can have its own." and, where that person can't approve, a callout (P1a) | KD-94 |
| General | "Default project" (KD-101) | The project new tasks go to now → menu (P1b). Personal until one is chosen | KD-101 |
| General | "Show times as" (KD-98) | "Time passed" (the default) / "Date and time" → menu (P1c) | KD-98 |
| General | "Notifications" | → P7 | M2 |
| Data | "Import and export" | → P11 (12B.12) | M4 |
| About | "About Karyavali" | → P6 | M0 |
| (footer) | "Sign out" | Destructive row in its own group: leading log-out icon and label both `--destructive` (KD-26) | M0 |
| (footer) | "Delete account" | Second destructive row in the same group, trash icon → P17. Offline: alert "Delete account" / "Connect to the internet to delete your account." (as Sign out) | KD-36 |

**P1a Approver (menu, KD-94).** Who approves in every project you own that says "Same as my account". `ActionSheet`, radio rows, titled "Approver" with the line "Only this person can mark tasks done, in every project you own. It counts at once for all open tasks. A project or a task can have its own approver.":

- First group: "No approver".
- Second group "People in your projects": "You", then by name the Owners and Members of the projects you own. People not on Karyavali yet say "Can't approve yet. The Owner does until they join." People who are only Viewers aren't listed.

A pick saves at once, offline too. Removing it asks first when tasks are waiting, as in J5b, with the number for all projects together; while that isn't known: "Tasks that are waiting for approval will be marked done." The callout under the group lists where that person can't approve: "Ravi isn't in Garden and Shop. You approve there until you add them." / "Ravi can't approve in Club yet. You do." (a Viewer there, or not on Karyavali yet). Up to five names, then "2 more". Not listed: archived projects, projects with their own choice, and Personal, where you always approve. Nobody gets to see a project because of this setting.

The person named gets one Inbox row and push for all projects: "You now approve tasks in Home and 3 more". A project where tasks are waiting already has its own row, with those tasks.

**P1b Default project (menu, KD-101).** Where a new task starts when it isn't made inside a project: "+", "Add first task" and the Calendar's "Add task" in My Tasks, and Make a copy (T16) where tasks can't be added in the task's own project. `ActionSheet`, radio rows, titled "Default project" with the line "A new task starts here, unless you add it inside a project. You can change the project on the task." The projects are those of New task's Project menu: unarchived, where you are Owner or Member; Personal first. A pick saves at once, offline too, with the account.

Tasks go to Personal while the chosen project is archived, deleted or left, or you are only a Viewer there; the row then says "Personal". Once tasks can be added there again, it is the default again, unless another project (or Personal) was picked meanwhile. New task opens with its project settled: until the setting is known it shows the loading page (10 seconds at most, 1.5 offline), and a change of the setting doesn't move a task that is being written.

**P1c Show times as (menu, KD-98).** How a past moment is written, for this person on all their devices. `ActionSheet`, radio rows, titled "Show times as" with the line "For past times, as in History, comments and Inbox. Applies on all your devices." Each choice has its example under it, the same moment nine hours ago: "Time passed" ("9 h ago") and "Date and time" ("31 Dec 08:20", with the year when it is another one; the time as everywhere in the app, so "8:20" or "8:20 am" where the device writes it so). A pick saves at once, offline too, and everything on screen changes at once. It counts for History of a task and a project, comments, the Inbox, "updated …" in Projects, Deleted tasks and the recent runs of a rule. In History a long-press shows the other way of writing it; a screen reader always hears date and time there. Not touched: due dates, day headers, and the time of the daily summary. testIDs `profile.time-style-row`, `profile.time-style-sheet`, `profile.time-style-{ago|date}`.

Sign out: alert "Sign out?" / "Your tasks will be removed from this phone. They stay safe in your account." / "Sign out" (destructive) · "Cancel". Blocked when offline ("Connect to the internet to sign out.") or when changes are pending (F8).

### P17 Delete account (KD-36)

Push from P1, title "Delete account". The plan comes from the `deleteAccount` callable's preview, so the screen says exactly what the deletion will do; it needs a connection.

| Region | Shows |
|---|---|
| Top | Destructive `Callout`: "This can't be undone" / "Your profile, your number and your private lists are deleted, along with the projects below. You will be signed out." |
| Loading | Spinner + "Checking your projects…"; failure: "Couldn't check your projects." + "Try again" |
| "Deleted, with their tasks" | One row per project (folder icon): the Personal project and projects no one else on Karyavali has joined (pending people don't count). Footer "Your Personal project and projects no one else has joined." |
| "New Owner" | Projects they own that others joined: project name, value = the person who takes over (longest-standing active Member, else longest-standing Viewer). Footer "They become the Owner of the project, then you leave it." |
| "You leave" | Other shared projects. Footer "These projects and their tasks stay with their members." |
| "What stays" | "Tasks, comments and time you added in shared projects stay. Others see them under "Someone"." + "You are taken off {n} tasks." when n > 0 |
| Row | "Export your data first" (primary, download icon) → P12 Export (everything) |
| Button | "Continue" (destructive, full width), disabled offline or until the plan loaded; offline note "Connect to the internet to delete your account." under it |

Continue → alert "Delete your account?" / "Your account and the data above are deleted for good." / "Type DELETE to confirm." + field (placeholder the word, capitals, no autocorrect) / "Cancel" · "Delete account" (destructive, enabled once the word is typed; case and outer spaces ignored). The word is translated: SUPPRIMER (fr), LÖSCHEN (de); Hindi keeps DELETE. While deleting: spinner + "Deleting…", the alert can't be closed. Success: the app signs out to Welcome and toasts "Your account was deleted." Failure keeps the person signed in with the alert open: "Some of your data couldn't be deleted yet. Try again." (a step failed; the account is still there) or "Your account couldn't be deleted. Try again.", or the offline line.

### P2 Edit profile

Same controls as O5 (avatar, "Change photo", "Name") plus a read-only row "Phone number · +91 98765 43210" with footnote "To use a different number, sign out and sign in with it." No Save (D14): the name saves after a typing pause, on blur and when leaving; an emptied name shows "Enter your name." and on blur goes back with "Your profile needs a name. It's back to {name}." A new photo saves at once; "Remove photo" asks "Remove your photo?" / "Remove photo" (red) · "Cancel" (D15).

### P3 People

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Nav | Title | "People" | — |
| Floating | "+" (9.8, KD-30) | "Add by phone number" | → P4 |
| Search | Field | "Search people" | Name and number |
| Permission card | See states. A `Callout` with a title and no icon (§15), so the body keeps the full width | | Above the list |
| Groups | Row in its own group, above the search | "Groups" · count | → P9 (M3, 12A.17) |
| Section | "On Karyavali" ({n}) | Person rows (9.4) | — |
| Section | "Not on Karyavali yet" ({n}) | Person rows | M2 adds an "Invite" text button on each row (WhatsApp) |
| Footer | Text button | "Refresh contacts" | Re-reads device contacts and re-matches; also runs automatically on app open when access is granted |

Person rows sit in an inset rounded group under each section header, with inset hairlines from the text column (O1, O2); the Groups row, the "Names on the web app" switch and the Limited row are each their own group (KD-10.4).

| State | Shows |
|---|---|
| Not asked | Card: "See who's on Karyavali" / "Assign tasks to people you know. Their names are saved to your account, for you only." / "Allow contacts" · "Add by phone number". The body leads with assigning tasks and stays within 2 lines on a 390 px phone (KD-27); what is saved and for the web app is under "Names on the web app" and in PRIVACY.md. |
| Denied | Card: "Contacts are off" / "You can still add people by phone number, or turn on contacts in Settings." / "Add by phone number" · "Open Settings" |
| Limited (iOS) | Row: "Karyavali can see {n} contacts." / "Choose more" |
| Loading (matching) | Rows render from device data at once; "On Karyavali" section shows 3 skeleton rows and "Checking who's on Karyavali…" |
| Matching failed | Row: "Couldn't check who's on Karyavali." / "Try again" |
| No contacts at all | Empty state: "No contacts yet" / "Add someone by phone number to work with them." / "Add by phone number" |
| None on Karyavali | Above the list, as a one-line muted row in its own group (`EmptyRow`, KD-10.14; so is "No people match "{q}"" while searching): "None of your contacts are on Karyavali yet. You can still assign tasks to them. They'll see them when they join." (assignment from M2; in M0 the sentence ends after "yet.") |
| Offline | List from cache; card "You're offline. Showing people from the last check." |

### P4 Add by phone number (sheet)

Fields: country button (default India +91, D1; never the device region) + "Phone number" (as O2), "Name" with helper "Only you see this name." Nav: "Cancel" · "Add by phone number" · "Add" (disabled until valid number; §9.7a). Result: person row appears; if on Karyavali, toast-free update of avatar. Duplicate number: "Already in your people as {name}." with "Show".

### P5 Appearance

Three options with checkmark: "System", "Light", "Dark". Default System. Applies instantly, crossfade 200 ms (none with Reduce Motion). Stored per device.

### P14 Language (D16)

Four options with a checkmark, each in its own script with the English name below the other three: "English", "हिन्दी" (Hindi), "Français" (French), "Deutsch" (German). Default English. Applies at once, stored on the phone and sent to `people.locale` (queued offline). Footer: "Names you give statuses, tags and templates stay as you typed them." Same list as the first O6 slide.

### P6 About

Rows: "Version 1.0 (42)", then, only while the app runs an over-the-air update it downloaded (KD-43 follow-up, 2026-12-24), "Update from 24 Dec 2026, 14:05" (the update's date and time in the app language; selectable, so it can be copied into a ticket; read as one line). No Update line when the app runs the bundle its build came with, in development builds, or on the web (no over-the-air updates there). "Source code" (opens GitHub), "Open-source licences" (push list), "Privacy Policy", "Terms", "Send diagnostics" (share sheet with a report that excludes task text, contacts, OTPs; footnote says so). Footer: "Made with care. MIT licence."

---

## 11. M1 screen specs

### T1 My Tasks

Purpose: what needs me, across all projects. "Mine" = tasks assigned to me, plus the tasks in my own Personal project that nobody is assigned to (KD-99, replaces change 7). Unassigned tasks I created in other projects are under Show: "Created by me".

**Subtasks (KD-99).** A subtask is no row of its own while a task above it is in the list, also when the subtask has its own due date: it is seen in that task. It has its own row when no task above it is in the list, when only a finished one is, while searching, and under "Waiting for my approval".

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Title, left | "My Tasks" | — |
| Header trailing | Today's date, right | "Sat, 12 Dec" (device locale; label is the long date) | — (F-4c) |
| Header trailing | "More" (⋯), after the date | Menu "My Tasks" with the group "View": "Board" · "List" ✓ · "Table" · "Calendar" | Switches the view (KD-68, below). Off while selecting |
| Header | Offline line | Only when offline | — |
| Bar | Search · filter · sort (9.9), full width | Placeholder "Search my tasks"; label "Search in My Tasks" | Search filters by title and task id ("ME-12"). Filter → Filter sheet; Sort → Sort sheet (below) (F-4b/F-4c). Hidden in the first-run state, unless I am in a project with other people, where something can wait for my approval (KD-91) |
| List | Section "Pinned" | Rows (9.2) | Only when pins exist |
| List | Section "Overdue" | Rows | Header text in `--destructive` with icon; count. Collapsible (F-4a) |
| List | Section "Today" | Rows | — |
| List | Section "Upcoming" | Rows, sub-labelled by day ("Tomorrow", "Mon 1 Dec") | Next 14 days, then grouped by month. Each day label (`footnote` semibold, in line with the header text) starts a new rounded group |
| List | Section "No due date" | Rows | Sorted by priority, then created. Collapsible (F-4a) |
| List | Section "Completed" (collapsed) | Group header "COMPLETED TODAY · n" with a chevron ("COMPLETED · n" when open) | Expands in place |
| Floating | "+" | "New task" | → T2 New task with the Personal project |

**Filter sheet** (F-4b, replaces the View options menu; scaffold 9.9): "Saved filters" (12.14) · Show: "Mine" ✓ / "Created by me" / "Not created by me" / "Waiting for my approval" (KD-91, below) · Project and People (KD-90, below) · Completion: "All" / "Not done" ✓ (KD-10.7: the same radio group as J4 and Search; "All" is the former "Show completed" switch: every completed task, unfolded; "Not done" keeps today's completed folded under the list). Footer "Reset" · "Save filter" · "Show {n} tasks". The filter icon is on when Show or Completion differs from the default, a project or person is picked, or a saved filter is on. **Sort sheet:** Sort by: "Due date" ✓ / "Priority" · Group by: "By due date" ✓ / "By project"; "Done" in the header. The sort icon is on when either differs from the default ("Sort, Priority · By project").

**Views (KD-68, `rfcs/KD-68-my-tasks-views.md`).** The ⋯ menu lists Board, List, Table and Calendar; there is no Swimlanes. List is the default. The choice is remembered per signed-in person on this device; "Reset" and saved filters don't change it, and a view this version doesn't know opens as List. Every view shows the tasks of the List, with the same search and filters. Switching ends selecting.

**Board (KD-68).** One column per project with a task to show, and nothing is dragged.
- **Columns:** Personal first, then A to Z; archived projects stay out. Header: project icon and "{project} · {n}". Phone: one column per screen with a strip of project names and counts on top (label "Projects"); at large text a column takes the full width. Wide: columns side by side, the strip only when they don't all fit. The project in view stays in view when columns come and go.
- **Cards:** as in a project (9.1), with the Status icon and name first in the meta row. Read out as "{card}. {project}". Tap opens, hold selects, right-click opens the card menu.
- **Order:** pinned, then by the chosen sort, then waiting on others; with Completion "All", completed tasks last. The Sort sheet has no "Group by", and the Sort icon doesn't count it.
- **"Add task"** under a column opens New task in that project. Not for a Viewer.
- **Projects where I only have single tasks:** a person icon ("Shared tasks") in the header and no "Add task".
- **Selecting:** "Select all" in a header takes that column.
- **Empty and loading:** the same empty states as List. While the project names load: skeleton. A project whose name isn't known: "Unknown project", last.
- testIDs: `my-tasks.more`, `my-tasks.menu`, `project.view-{board|list|table|calendar}`, `my-tasks.board`, `my-tasks.board-columns`, `my-tasks.strip-{projectId}`, `my-tasks.column-{projectId}`, `my-tasks.column-shared-{projectId}`, `my-tasks.card-{taskId}`, `my-tasks.add-task-{projectId}`.

**Table (KD-68).** The Table of a project (12A.10) for the tasks of the List, in one flat list.
- **Columns at the start:** Task · "Project" (icon and name) · Status · Due date · Priority. Columns sheet: Project and all built-in columns, in that fixed order; no custom fields. "Reset" goes back to the start.
- **Cells:** Statuses, tags and people come from the task's own project. Tap Status, Due date, Priority, Assignees or Tags to change it where I may work on the task: assigned to it or to a task above it, or Owner or Member of its project. Every other cell, also Project, opens the task.
- **Sorting:** Task, Project, Due date, Priority, Created and Updated. A header sorts ascending, then descending, then ascending again: there is no Manual order across projects. All rows take part, also pinned, waiting and completed ones. No due date goes last both ways; equal rows keep the List's order. Start: Due date, ascending. The Sort sheet has the same six and "Order"; the Sort icon is on when it differs from the start.
- **Remembered** per signed-in person on this device: sort and columns. Not in a saved filter, not changed by the filter's "Reset", and apart from the List's own sort.
- **Completion "All"** adds completed tasks. A task completed here stays 1.5 s, as in List.
- **Footer:** "{n} tasks". No "+ Add task": the "+" is there.
- **Selecting** as in a project's Table: hold a row or cell; then a tap anywhere on a row ticks it.
- **Drawing:** only the rows near the screen. Header, empty and loading states as on the Board.
- Read out: "Buy router. Project Home. Status Doing. Due Friday, overdue. Priority High."
- testIDs: `my-tasks.table`, `table.scroll`, column key `project`, `filters.sort-{key}`, `filters.direction-{asc|desc}`; the rest as in 12A.10.

**Calendar (KD-68).** The Calendar of a project (12A.11) for the tasks of the List.
- **Rows:** as in a project, with the project (icon and name) first in the meta row. Read out as "{row}. {project}". A project whose name isn't known: "Unknown project".
- **Which tasks:** the ones of the List. A subtask is not on its own due day while a task above it is shown, also when that task is due on another day or has no date; a project's Calendar does list it. Searching finds it. Completed tasks only with Completion "All", then the 50 latest.
- **Moving to another day:** drag a row where I may work on the task: assigned to it or to a task above it, or Owner or Member of its project. Other rows and Linked tasks can't be lifted. Without dragging: hold and let go, or right-click, then "Change due date". A repeating task has no due date: it is under "No due date", can't be lifted and has no "Change due date" (KD-86).
- **"Add task"** on an empty day, and "+", open New task in Personal with the chosen day.
- **No sort and no selecting:** no Sort button, no Select button, and the row menu has no "Select".
- **Nothing to show:** the month stays, and the empty state of the List comes under it. Only the first-run state takes the whole screen.
- **Drawing:** only the rows near the screen.
- testIDs: `my-tasks.calendar`; the rest as in 12A.11.

**Waiting for my approval (KD-91).** Every finished task that I can approve, in all my projects, also the ones that aren't "mine". Only while this is chosen the app listens for them, with one query for all projects. Grouping, sorting, search, Project, People and saved filters work as for the others. Nothing there: "Nothing is waiting for your approval.", with the filter still in reach. testID `my-tasks.show-to-approve`.

**Project and People in the filter (KD-90, My Tasks and Search).** Each is one row, "Project" / "Any", that opens its choices under it, like the Project row of T16, so 50 projects don't fill the sheet. Closed again at every visit. Value: "Any", the one name, or "{n} selected". Choices are checkboxes with the project icon or avatar, A to Z; more than 8 get a search box ("Search projects", "Search people"; "No matches"). Up to 50 picks per section, what a saved filter holds.
- **Offered:** projects and people of the tasks that Show and Completion let through, plus everything picked. A section with nothing to choose between is not shown.
- **Several picks** in one section: any of them. Sections combine with "and". Each section counts 1 on the filter icon.
- **People in My Tasks:** all tasks here are mine, so a person is someone who created the task or is assigned to it too. Line under the row: "Tasks they created or are also assigned to." I am not in the list. **In Search** the row is "Assignee", as in J4, with "Me" first.
- **A picked project that is archived** stays picked, with "Archived" under its name (My Tasks never shows its tasks); one that was deleted or left reads "A project you can't see", last. The filter never gets wider by itself.
- **Nothing left:** "No matching tasks" / "Try a different word or clear filters." / "Clear filters" (My Tasks: also clears the search, keeps sort and grouping). Search keeps its title "No results for …".
- Picks in My Tasks are remembered per signed-in person on the device and kept in saved filters. Search forgets them with the screen.
- testIDs: `filters.projects`, `filters.projects-search`, `filters.project-{projectId}`, `filters.people`, `filters.people-search`, `filters.person-{personId}`, `my-tasks.none-filtered`, `my-tasks.clear-filters`, `search.clear-filters`.

**Collapsible sections (F-4a):** the "Overdue" and "No due date" headers are buttons with a chevron (down = open, right = closed), `expanded` state, hint "Hides the tasks" / "Shows the tasks". Closed shows the header with its count ("OVERDUE · 3"), no rows. Remembered per person on this phone (not synced). Collapsed sections still count as content (no empty state). While the search box has text, every section with matches shows open; the stored state is unchanged, and clearing the search closes them again.

Search with no match: empty state "No matching tasks" / "Try a different word or clear the search." / button "Clear search".

testIDs: `my-tasks.date`, `my-tasks.search-input`, `my-tasks.search-clear`, `my-tasks.filter-button`, `my-tasks.sort-button`, `my-tasks.filter-sheet`, `my-tasks.show-{mine|created}`, `my-tasks.completed-toggle` (Completion "All"), `my-tasks.completed-off` (Completion "Not done"), `my-tasks.sort-{due|priority}`, `my-tasks.group-{due|project}`, `my-tasks.no-match`, `my-tasks.section-{key}` (the Overdue / No due date toggles), `sort.sheet`, `sort.done`, `filters.reset`, `filters.save`, `filters.show`.

Section headers: the group header (9.2), uppercase `caption` with letter-spacing (old app identity), sticky on scroll, count after the name ("TODAY · 3"). Rows sit in rounded groups (9.2).

| State | Shows |
|---|---|
| First run (no tasks anywhere) | Empty: "Add your first task" / "Tasks assigned to you and your own personal tasks show up here." / button "Add your first task" |
| Nothing open, some done | Empty: "All done" / "Nothing left on your plate. Enjoy it." No button (the "+" is there) |
| Filter "Created by me" empty | "You haven't created any open tasks." |
| Loading first time | Skeleton rows |
| Offline | Subtitle line only |

Interactions: tap row → T3 (push). Circle → complete (9.2). Long-press → selecting (9.9a); right-click → the List's menu. Pull-to-refresh: none (data is live).

### J1 Projects

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Large title + avatar | "Projects" | — |
| Header | Search / filter / sort bar (9.9, F-5k) | Search box "Search projects" · Filter icon · Sort icon | Search matches project names as you type (case- and accent-insensitive) |
| List | Section "Pinned" | Project rows | Order: user's pin order (sort does not change it) |
| List | Section "Projects" | Project rows | Order: the chosen sort; default Personal first, then most recent activity |
| List | Row at bottom | "Archived projects" + count + chevron | Only when count > 0 → J11 |
| Floating | "+" | "New project" | → J2 |

Project row: 40 pt rounded-square icon (project colour fill, emoji or 1–2 letters in white or dark per contrast) · name (`body` semibold) · subtitle "{n} open · updated {relative}" (`subhead`, muted) · M2: facepile trailing when shared · chevron on iOS (navigation to a container, Settings style), none on Android.

Swipe: leading "Pin"; trailing "Archive". Long-press menu: "Pin"/"Unpin", "Project settings", "Archive".

**Filter sheet (F-5k):** "Saved filters" (12.14, scope `projects`: tap applies, tap the selected one to clear, Move up / Move down, ⋯ Rename / Update / Delete with confirm), then "Members": "Shared" (2+ members) · "Only me" (incl. Personal), then "Tasks": "Has overdue tasks" · "Has tasks due today" · "Has tasks due this week" · "Has tasks for me" (open tasks on this phone). OR within a section, AND across. Both sections are chips (multi choice, 9.9 scaffold). Footer "Reset" · "Save filter" · "Show {n} projects". **Sort sheet:** "Sort by": "Default" · "Name" · "Recently updated" (radio), "Done" in the header. Archived projects stay in J11 (no filter). Nothing matches: "No matching projects" / "Try another word or clear the filters." / "Clear filters". testIDs: `projects-filter.kind-{shared|solo}`, `projects-filter.due-{overdue|today|this-week}`, `projects-filter.mine`, `projects-sort.{default|name|updated}`, `projects.no-match`, `projects.clear-filters`.

| State | Shows |
|---|---|
| Only Personal exists | Normal list with one row. Below it, a muted hint row once: "Make a project for home, work or a trip. Tap +." (dismissed when a second project exists) |
| No projects (Personal archived) | Empty: "No projects" / "Projects hold your tasks. Start one for home, work or a trip." / "New project" |
| Offline | Subtitle line |

### J2 New project (sheet)

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Nav | Left, title, right | "Cancel" · "New project" · "Create" (§9.7a) | Create disabled until the name is valid |
| Icon | 72 pt preview, tap | "Icon and colour" | Opens inline picker: 12 colours (swatches with names for screen readers), "Letters" or "Emoji" |
| Field | Text | "Name" | Autofocus; max 40 |
| Field | Multiline | "Description (optional)" | Max 280 |
| Footnote | Text | "Starts with To do, In progress and Done. You can change these later." | — |
| (M4) | Row | "Start from a template" | → J22 (12B.16) |

The project key is internal (D9, 2026-12-12): no Key field. It is made from the name (first letters, 2–5 chars, A–Z and 0–9, starts with a letter; "PR" when nothing usable) and numbered when one of your projects already uses it (HS → HS2). Task IDs (HS-12) show as before. On Create: sheet closes, J3 of the new project pushes, New task is **not** auto-opened (the empty board invites it).

### J3 Project screen

Two views share one screen. Pushed from J1; tab bar visible.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | "Projects" (iOS) / "←" | — |
| Nav bar | Title | Project icon (small) + name | Tap title → J5 (Project settings). (Assumption A6.) |
| Nav bar trailing | Facepile (12.15) | "Members, {n} people" | Shared projects with 2+ members, before ⋯; tap → J12 |
| Nav bar trailing | ⋯ menu | Label "More" | Group "View": "Board", "List", "Table", "Calendar", "Swimlanes", the current one checked (12A.9, F-5f). Then, after a line (KD-5), "Add a task from another project" (M3), (KD-49) "Nudge everyone" (Owners and Members of a shared, unarchived project, 12.4.13), "Project settings", "Pin project"/"Unpin". Members, Archived tasks, Deleted tasks and Archive project are in J5 only (F-5r). Share is for tasks only; there is no project share |
| View | — | — | Opens in List until the user picks a view for this project; the pick is remembered per project on this device (F-5a). No view-switcher row: the space goes to content (F-5f) |
| Sub-header | Search / filter / sort bar (9.9) | Search box "Search in this project" · Filter icon · Sort icon | Search filters the current view as you type. Filter → J4 Filter sheet; Sort → J4 Sort sheet (F-5h: no chips row) |
| Content | Board view or List view | See below | — |
| Floating | "+" | "New task" | → T2 New task with project set and status = first Not started status (or, on Board view, the status of the column currently in view) |

**Board view**

| Region | Content | Behaviour |
|---|---|---|
| Status strip | Horizontal list of status names with counts: "To do 4 · In progress 2 · Done 7" | Tap → scrolls to column. Current column's item is bold with an underline indicator. Each item: name + count (D5: no type icon) |
| Columns | Horizontal paging, column width = screen width − 16 pt gutter − 32 pt peek; snaps per column | At accessibility text sizes: full width, no peek |
| Column header | "Name · n" (`headline`, the " · n" in `--muted-foreground`) + ⋯ (D5: no type icon; the same header in Swimlane view, F-5i) | ⋯: "Edit status" (→ J7), "Move left", "Move right", "Add status after" (→ J7 placed after this status), "Delete status". Columns that count as done add "Archive all done tasks" |
| Column body | Cards (9.1), vertical list, 8 pt gaps | Virtualised |
| Column footer | Text button "+ Add task" | → T2 New task with this status |

**List view**

| Region | Content | Behaviour |
|---|---|---|
| Sections | One per status in board order: group header (9.2) = "NAME · n" + trailing collapse chevron, over a rounded group of rows | Collapsed state remembered per project. Done-type sections start collapsed when they hold more than 5 tasks |
| Rows | 9.2 rows | Long-press selects (9.9a); order changes with "Move up" / "Move down" in More or the right-click menu |
| Last row of the group | "Add task" (plus icon) | → T2 New task with this status |

Group by (from J4) can replace status sections with Priority, Due date, Tag or None.

| State | Shows |
|---|---|
| New project, no tasks | Board: each column empty with a muted "No tasks" line; first column shows "Add your first task" button. List: empty state "No tasks yet" / "Add a task to get started." / "Add task" |
| Column empty | Muted "No tasks" text in the column body; footer still shows "+ Add task" |
| Filter/search with no results | Empty: "No matching tasks" / "Try a different word or clear filters." / "Clear filters" |
| Sorted (not Manual) | Footnote under the bar: "Sorted by Due date. Drag to reorder is off." |
| Viewer (M2) | No "+", no "+ Add task", no column ⋯ editing; footnote: "You can view this project." |
| Archived project | Read-only; banner-free footnote at top: "This project is archived." + "Unarchive" (owner) |
| Offline | Same as online; pending cards show "Pending" |

### J4 Filter and Sort (sheets)

Two sheets from the bar (9.9, F-5h). Medium detent, expands to large on scroll.

**Sort sheet** (sort icon), title "Sort", "Done" in the header (scaffold 9.9):

| Section | Controls |
|---|---|
| Sort by | Radio group: "Manual" (default; Board order), "Due date", "Priority", "Created", "Last updated". Not in Calendar view |
| Order | Radio group "Ascending" / "Descending" (KD-10.7; was one toggle chip). Hidden for Manual. testIDs `filters.direction` (group), `filters.direction-{asc|desc}` |
| Group by (List view only) | Radio group: "Status" (default), "Priority", "Due date", "Tag", "None" (spoken "Group by status"…). Swimlane view: "Lanes" (radio group) instead |

**Filter sheet** (filter icon), title "Filter":

| Section | Controls |
|---|---|
| Saved filters | First, when there are any (12.14) |
| Completion | Radio group: "All" (default), "Not done", "Done" (D5 replaced "Status type"; KD-10.7 replaced the two toggle chips with the same states. Not done = statuses that don't count as done). testIDs `filters.category-{all|not-done|done}` |
| Priority | Toggle chips: "Urgent", "High", "Medium", "Low", "No priority" |
| Due | Radio group: "Any" (default), "Overdue", "Due soon" (next 3 days), "Today", "This week", "No due date" |
| Tags | Multi-select chips of project tags |
| Approval (KD-91) | Radio group: "All" (default), "Waiting for approval": every finished task here that waits for someone, whoever approves it, subtasks too. Only when a task on this screen has an approver, or while the filter is on. testIDs `filters.approval-{all\|waiting}` |
| (M2) People | "Assignee": "Me" first, then the other people (2+ people only) |
| Footer | "Reset" (text button, left) · "Save filter" (M2) · primary "Show {n} tasks" (live count) |
| (M2) | "Save filter" text button |

Filters persist per project per device until reset. When any filter is on, the filter icon shows the count badge and the nav title gets a subtitle "Filtered". The former quick chips map onto the sections: "Mine" → Assignee "Me", "Overdue" / "Due soon" → Due, "High priority" → Priority Urgent + High; saved filters that hold them still apply.

### J5 Project settings

| Section | Row | Behaviour |
|---|---|---|
| Details | Icon and "Colour" row in one group; Name and Description fields below it, each labelled in the section-header style (P13, KD-10.5) | No Save (D14): edits save as you go. "Colour" is one row (swatch and name) that opens the 12 colours in a sheet; a pick saves. Name and Description save after a typing pause or when the field loses focus. An emptied name never saves: on leaving the field it goes back to the saved name with "A project needs a name. It's back to {name}." No Key (D9) |
| Board | "Statuses" ({n}) | → J6 |
| Board | "Tags" ({n}) | → J8 |
| (M2) People | "Members" ({n}), "Default completion" ("Anyone completes" / "Everyone completes"), "Default assignee" (KD-41: "None" / "Whoever creates the task" / a person), "Approver" (KD-94: "Same as my account" / "No approver" / a person) | → J12; menu; menu (J5a); menu (J5b). Footnote lines: "Anyone completes: the first assignee to mark it done completes the task." / "Everyone completes: the task is done when every assignee has marked it done." / "Applies to new tasks. Each task can change it." |
| (M4) Advanced | "Fields", "Rules" | Shown only to owners, only from M4 (12B.18). M4 also adds a "Data" section: "Export project", "Save as template" |
| Tasks | "Archived tasks", "Deleted tasks" | → J9, J10 |
| Danger | "Leave project" (shared projects, everyone), "Archive project" (Owner) | Leave: the J12 Leave alerts (12.10). Archive: alert "Archive Home setup?" / "It moves to Archived projects. You can unarchive it anytime." / "Archive" (red) · "Cancel" |
| Info | Footnote | "Created by You on 3 Dec 2026." |

### J5a Default assignee (menu, KD-41)

Owner only, shared projects (the People section is hidden on Personal). The row shows the choice: "None" (the default), "Whoever creates the task", "You" or the person's name. Tap → menu (`ActionSheet`, radio rows) titled "Default assignee" with the line "New tasks and subtasks start with this person assigned. Each task can change it.":

- First group: "None", "Whoever creates the task".
- Second group "People": the project's people in J12 order (you first as "You", then Owner, Members, Viewers, Pending); a Viewer says "Viewer", a pending person "Not on Karyavali yet" (as in T10). Assigning works as in T10: a Viewer or someone not on Karyavali yet can be assigned.

A pick saves at once (D14) and goes in the project History ("{actor} set the default assignee to {name}" / "… to whoever creates the task" / "{actor} removed the default assignee"). When that person leaves or is removed, the setting goes back to None by itself (no History entry of its own; their "left" / "removed" entry says why) and new tasks and subtasks start with no one; the row shows "None" at once, even before the server has cleared it.

**Where it applies:** every new task of the project made in T2 (every "New task" entry, phone and web): the Assignees row of the draft starts with that person and can be changed before the task is written (picking, even picking no one, replaces it); the assignment is written right after the task, like a pick in T10 (History "assigned", notifications). A draft moved to another project in the Project row takes that project's default instead, unless someone was picked. Every subtask added in T3 ("Add subtask", owner 2026-12-24) starts with it too: the subtask is written on Return and the assignment right after it, the same way ("Whoever creates the task" = whoever adds the subtask; a person no longer in the project is skipped); change it in the subtask's Assignees row. Not applied to: existing tasks, copies, repeats, imports and templates (they keep their own people).

### J5b Approver (menu, KD-94)

Owner only, shared projects. The row shows who approves: "No approver", "You" or the person's name, under it "From your account" when the project says nothing itself, and "{name} can't approve here. You do." while that person is a Viewer, has left or isn't on Karyavali yet. Tap → menu (`ActionSheet`, radio rows) titled "Approver" with the line "Only this person can mark tasks in this project done. It counts at once for all open tasks. A task can have its own approver.":

- First group: "Same as my account" (the default, with "Now: Ravi") and "No approver", which wins over the account.
- Second group "People": the Owner and Members (you first), and pending ones with "Can't approve yet. The Owner does until they join." Viewers aren't listed.

A pick saves at once (D14). A choice that leaves nobody asks first when tasks are waiting: "Remove the approver?" / "3 tasks are waiting for approval. They will be marked done." / "Remove" · "Cancel".

### J6 Statuses

Ordered list in board order, one group (O1). Each row: name · Move up / Move down (D5: no type icon or label), the two buttons beside the row's own button so each is its own target. Tap row → J7. Last row of the group: "Add status" (plus icon, `--primary`).

Rules shown as footnote: "Every project needs a status where tasks start and one that counts as done." Delete is unavailable (dimmed with that reason) for the only start status or the only status that counts as done.

Delete status: "Delete Review?" / "4 tasks are in Review. Move them to:" [status picker, defaults to the previous status] / "Delete and move" · "Cancel".

### J7 Edit status (sheet)

Fields (D5): "Name" (max 24); "Position": chips "First" · "After {status}" for each other status (Add from J6 defaults to after the last status; "Add status after" from a column ⋯ defaults to after that status); one switch "Counts as done" with the line "Tasks here count as complete in My Tasks and progress." Add status: "Cancel" / "Add" (one Add). Edit status has no Save (D14): the name saves after a typing pause, on blur and when the sheet closes (an emptied name goes back with "A status needs a name. It's back to {name}."); Position and the switch save on tap. The stored type is derived: on → Done; off → an existing not-done type is kept, else Not started when the status is first, else In progress. When flipping would leave the project without a status that counts as done, or without the status tasks start in, the switch is disabled and the line says why: "This is the only status that counts as done. Every project needs one." / "Tasks start in this status, so it can't count as done. Every project needs one."

### J8 Tags

List: colour dot + name + task count. "+ New tag" (same as J18: the floating "+" (9.8, KD-30), a "New tag" primary button in the empty state, a "New tag" row (plus icon, `--primary`) as the last row of the group) → inline row with colour picker (9 colours from design-tokens tag palette). Tap → rename/recolour sheet (fields labelled "Tag name" and "Colour" with `FormField`, as the J7 Name and Position, KD-10.14): no Save (D14), the name autosaves (pause, blur, closing the sheet; an emptied name goes back with "A tag needs a name. It's back to {name}."), a colour saves on tap; "New tag" keeps "Cancel" / "Add". Delete: "Delete tag "Urgent"?" / "It will be removed from 6 tasks." / "Delete" · "Cancel".

### J9 Archived tasks, J10 Deleted tasks, J11 Archived projects

Same list layout (9.2 rows without circles). Each row: swipe or menu "Restore" (Owners and Members; Viewers see both lists read-only, J10 with the footnote "Only Owners and Members can restore tasks."). Several at once: 9.9a. Empty states: "No archived tasks" / "Archive done tasks to keep your project tidy. They wait here." · "No deleted tasks" / "Deleted tasks can be restored from here." · "No archived projects".

### T2 New task (T3 draft; replaces Quick add, D7/D8, F-4d i–ii)

There is no collapsed quick-add sheet. Every "New task" entry pushes T3 in a draft state (route `/project/new-task`): My Tasks "+" and "Add your first task"; project "+" (Board: the status in view; Calendar: the selected day); column / List section / Table "+ Add task"; Calendar day "+ Add task".

| Item | Draft behaviour |
|---|---|
| Title | Focused with the keyboard up, placeholder "New task". Empty on blur is not an error |
| Breadcrumb (project · task ID) | Not shown until the task is written; then project · "Pending" until the number arrives (offline too) |
| Project row | From My Tasks: the Personal project, shown by its name "Personal" (KD-2, owner 2026-12-18). From a project: that project. Before the first write: a menu of the projects where you can add tasks (Owner or Member; Viewer and archived projects are not listed; Personal is listed by its name like the others); changing it resets status and tags. The task is not written while the menu is open, so the choice is where it is created. While projects load the menu says "Loading projects"; with nothing else to pick, "You have no other projects to add tasks to. You can make one in Projects." (KD-2). Nothing is written in a project where you are a Viewer |
| Status, Due date | Prefilled from the entry point (column status, calendar day); else the first Not started status, no date |
| Status, Assignees, Due date, Priority, Notes | Editable in the draft; included when the task is written (assignees right after, through T10's assign). Assignees start with the project's Default assignee when it has one (J5a, KD-41) |
| Add details | In the draft it offers only "Tags" (KD-4); the tags picked go with the task when it is written, and the Tags row shows once there are some. The other items appear once the task is written |
| Header Share / ⋯, completion circle, custom fields, Subtasks, Checklist, Relations, Attachments, Comments / History | Appear once the task is written |

Writing: nothing is written until the title has text and the user pauses ~1 s or leaves the title (or the screen); then the task is created once (a second trigger never creates another; with the Project menu open it waits until the menu closes) and the screen is an ordinary T3 (autosave; the Project row is the Move flow, online only). Leaving with an empty title discards the draft silently. Right after sign-up, before the server has made the Personal project: "Getting things ready" / "Your Personal project is being made. This needs the internet, and opens by itself when it is ready." (KD-2).

Archived project (Personal can be archived too, A2): nothing can be saved there, so a notice sits above the title: "{project} is archived, so this task won't be saved there." with "Unarchive" (Owner only), as a `Callout` (§15) whose text button sits under the sentence at every text size (KD-10.11; it moved under it only from 130 % text before). Unarchive saves the typed title at once; picking another project in the Project row works too, and that menu starts with the same sentence. Leaving with a typed title that could not be saved shows a toast: ""{title}" wasn't saved because {project} is archived." (KD-2). Offline: created as a local write like any task; the ID shows "Pending".

After the task is written, a header "+" ("Add another task") opens a fresh draft in the same context.

Not carried over from the old sheet: the "Due {day}" suggestion from date words in the title, the "{n} added" counter, and chips keeping their values across a run of tasks.

### T3 Task detail

Push; tab bar hidden. Scrollable content, nav bar on top.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | Previous screen title | Edge swipe / predictive back |
| Nav bar trailing | (M2) Share | Share icon, label "Share" | → T11 |
| Nav bar trailing | ⋯ menu | "More" | "Pin"/"Unpin", "Copy task ID", (M3) "Move to project", "Make a copy", "Show in another project", (KD-39) "Nudge" (people who can change the task's Status, open task, 12.4.12), "Archive", "Delete" |
| Breadcrumb | Text buttons | Project icon + "Home setup" · "HOME-12" (or "Pending") | Project → J3. ID long-press → "Copy". If subtask: second line "Subtask of HOME-3 Set up office" → that task |
| Title row | Completion circle (44 pt target) + title | Title `title2` 22/28 semibold | Title editable in place (tap); multiline; Return ends editing. Empty title on blur restores the previous one with "A task needs a title." |
| Properties (inset grouped; order per F-4d iii/xiii) | "Status" row (first) | Columns icon · "Doing" + Blocked badge (M2) (D5: no type icon or colour) | → T4 |
| Properties | "Project" row | Folder icon · project name; the Personal project reads "Personal", its name, as everywhere else (KD-2, owner 2026-12-18; was "No project" under D7) | → the existing "Move to project" flow (T15 move → T19 confirm, online only). Opens with only one project too: T15 shows where the task is and says there is no other (KD-2). Read-only when moving isn't allowed (Viewers, task-only people, archived) |
| Properties (M2) | "Assignees" row | Facepile + names ("Amit, Rajesh") or "Add" | → T10. With 2+ assignees: second line "Anyone can complete" / "Everyone completes · 1 of 2 done" |
| Properties | "Due date" row | Calendar icon · value or "Add" (muted) | → T5. Overdue value in `--destructive` + "Overdue" text. Not there while the task repeats (KD-86); a date from before that is shown, read-only, until it is taken off |
| Properties (M3) | "Repeat" row (KD-86: a row of its own, right under Due date, or in its place) | Repeat icon · "Every week on Friday", or "Never" (muted) | → T21. People who can't edit see it only when the task repeats, and it doesn't open. None on a new task's draft. A done task has it only while its next one is to come, with the line "Next one appears tomorrow" under the properties; "Never" stops it there |
| Properties | "Priority" row | Priority icon · "High" or "None" | → T6 menu |
| Properties (if set) | "Tags" row (KD-4: only when the task has tags; added from "Add details") | Chips | → T7 |
| Properties (if set) | Custom fields (M4), "Start date", "Time spent" (M3) | Value | → T5 / field editor / time sheet |
| Add details | Row with plus icon, right under the properties (KD-28); the sections it adds (Subtasks, Checklist, Relations, Attachments) open right under it, above the notes | "Add details" | Menu: "Tags" (KD-4, first; → T7), "Subtask", "Checklist", "Start date"; (M2) "Relation", "Attachment"; (M3) "Time spent". Items already present are omitted (a task with tags shows its Tags row instead). Read-only people see the Tags row when tags are set, and no "Tags" item |
| Subtasks (if any) | Header "SUBTASKS · 1 of 3" + rows (circle, title, ID) + "Add subtask" row | — | Row → pushes that task. Add → inline field (Return adds next); a new subtask starts with the project's Default assignee (J5a). Hidden at depth 3 with footnote "Subtasks can go 3 levels deep." |
| Checklist (if any) | Header "CHECKLIST · 2 of 5" + ⋯ (editors) + rows (square checkbox, text) + "Add item" | — | Inline edit; per-item "Delete". ⋯ → "Delete checklist" → alert "Delete checklist?" / "All {n} items will be removed from this task." / "Delete" · "Cancel" (D15); History gets one removal per item. A new checklist left empty disappears when its field loses focus (tap outside / keyboard closed) |
| Relations (M2, if any) | Header "RELATIONS" grouped: "Blocked by", "Blocks", "Relates to"; (M3) "Clones", "Cloned by" (12A.8) | Rows with status icon + title + ID | Row → push |
| Attachments (M2, if any) | Thumbnails grid | — | Tap → viewer |
| Description (notes) | Rich text; the last content block, right above Comments / History (KD-28) | Placeholder "Add notes" | T9 |
| Activity | M1: header "HISTORY". M2: segmented "Comments · History" | Entries | Latest 20, then "Show all history ({n})" → T8 |
| (M2) Composer | Pinned to the bottom of the screen while Comments is selected (KD-38, owner 2026-12-22; replaces F-4d xiv's inline composer). The task and the thread scroll above it; it rides on the keyboard. A hairline over it only while content continues under it, so at the end of the thread it reads as part of the Comments tab. Absent on History and in a new task's draft | "Add a comment" | See F4 and 12.4.7 |

Nothing sits below Comments / History (F-4d viii): no "Created by" footer (History has it) and no "Also shown in {n} other projects" line (History has "added this to another project"; the delete alert keeps its sentence).

**Surfaces (KD-10.11, 2026-12-19; Task, New task and Linked task).** Every block of T3 is an inset rounded group (design-tokens §7.1): `--card`, radius 16 (`rounded-group`) for the Properties, Add details, the notes (shown and while editing), Subtasks, Checklist, Relations, the Comments thread and History. The sync-error, archived, "is archived, so this task won't be saved there" and invite banners are `Callout`s (§15), like the linked-task note; all of them sit at the top, under the breadcrumb and above the title (KD-28). Property rows use the shared row look: a 20 leading icon in `--muted-foreground` that grows with the text (an accent colour only when it means something: overdue, today, a priority), text 16 in from the group edge, and an inset hairline from the text column (48) between rows instead of full-width lines; Assignees, custom field rows and the Next one lines follow the same rule. Subtask, checklist and relation rows are separated by the same inset hairline (48: after the circle, checkbox or status icon); "Add subtask" and "Add item" put the plus in the circle / checkbox column, so their text lines up with the titles. Comments sit on one `--card` group like History's entries (rows 16 in from the group edge), with "Show earlier comments" as its first row; "No comments yet." and the composer stay outside it. Section headers ("SUBTASKS · 1 of 3", "CHECKLIST · 2 of 5", "RELATIONS", "ATTACHMENTS · 2") use the `section` style (written in sentence case, uppercase on screen), text 32 from the screen edge, 24 above and 8 above their group. The order of sections is in 12.4.1.

History entry format: avatar 24 pt · "**You** changed **Priority** from Low to High" · relative time, absolute on long-press (with "Show times as" on Date and time, P1c, the other way round). Consecutive entries by the same person within 2 minutes group under one avatar. Entry types render as plain sentences (table in section 16).

| State | Shows |
|---|---|
| Pending sync | "Pending" instead of ID; History "Waiting to sync" group |
| Sync failed | `Callout`, destructive tone (§15), under the breadcrumb: alert icon + "Couldn't save your changes." + reason + text buttons "Copy my changes" · "Dismiss" (KD-10.11) |
| Done | Circle filled; title stays full colour here (detail is not a list) |
| Blocked (M2) | Badge under title; tapping the badge scrolls to Relations |
| Archived | `Callout`, neutral tone (§15), archive icon: "This task is archived." + text button "Unarchive" (KD-10.11). All fields read-only |
| Deleted (opened from stale link) | Empty-state replacement (9.6) |
| Viewer (M2) | Fields read-only (no chevrons, no "Add"); composer replaced with "You can view this task." (assumption A11) |
| Linked task (M3) | Header note: "Linked from {project}. Only its project can change it." Fields read-only; status shows the original's label; your own placement status pill; its own comments thread. Full spec in 12A.6 |
| Loading (opened from a push, not cached) | Title skeleton + 4 property skeleton rows; never a full-screen spinner |
| New task draft (D7/D8) | Title focused, no breadcrumb/ID, property rows and notes edit the draft; the rest appears once the task is written (T2) |

Delete: alert "Delete this task?" / "It will be removed for everyone. Owners and Members can restore it from Deleted tasks." (with subtasks: "Its 3 subtasks will be deleted too.") / "Delete" · "Cancel". After delete: pops back.

Archive asks first (D15): "Archive this task?" / "It moves to Archived tasks. You can restore it anytime." / "Archive" (red) · "Cancel"; then the screen pops back. The card menu Archive (board, List, Linked task) asks the same.

### T4 Status picker (menu)

One list in board order (D5: no type groups or icons). Each item: name; current one has a check. More than 8 statuses: medium sheet with the same list. Choosing a Done status on a blocked task triggers T13 (M2).

### T5 Date picker (sheet)

| Region | Control |
|---|---|
| Header | "Due date" (or "Start date") · "Done" |
| Quick options | Buttons: "Today", "Tomorrow", "Next week" (next Monday), "No date" |
| Calendar | iOS: inline UIDatePicker (calendar style). Android: Material 3 date picker embedded in the sheet |
| Time | Toggle "Add a time" → time wheel/clock. Off by default (date-only due dates, assumption A7) |

Selecting a quick option applies and closes. Start date after due date: inline warning "Start date is after the due date." (allowed, not blocked).

### T6 Priority picker (menu)

Items with icons: "Urgent", "High", "Medium", "Low", "None". Current checked.

### T7 Tag picker (sheet)

Search/create field "Search or create tag" · list of project tags with colour dot, a check on the chosen ones (checkbox rows, as in the other multi-pick lists; KD-10.14) · when the typed text matches no tag: row "Create "{text}"" (default colour = next unused). One filled group with inset hairlines. "Done".

### T8 Full history

Push. Same entries as T3, grouped by day headers ("Today", "Yesterday", "3 Dec"). Filter menu: "All", "Status changes", "Field changes", (M2) "Comments", "People". No editing, no deleting (append-only).

### T9 Description editor

In place. On focus the box shows its formatting bar inside, at the top: "Bold", "Italic", "Bulleted list", "Numbered list", "Heading", "Done" (F-4d x). The box shows at most 6 lines, then scrolls inside. A tap anywhere outside the box, or closing the keyboard, ends editing (F-4d ix b). Light markdown stored; rendered on blur. Links auto-detected and tappable. Max 10,000 characters; counter appears after 9,000.

KD-11 (2026-12-18): "Heading" opens a row "H1" · "H2" · "H3" · "H4" (read "Heading 1"…"Heading 4"; the current line's level is selected; choosing it again removes the heading; the row closes after a choice). Markdown read (decisions-log 2026-12-18 KD-11): headings H1–H4, bold, italic, strikethrough, inline code, code blocks, quotes, lists nested 3 levels, task items (shown, not ticked), [text](url) links, rules. Web: the box grows with the text, from about 8 lines up to 60 % of the window on wide windows (narrow windows as on phones), then scrolls; Ctrl+Enter / Cmd+Enter = Done (Enter stays a new line); Ctrl+Z / Cmd+Z undoes typing and the bar's changes.

KD-8 (2026-12-18): pasting an image or file (with no text next to it) adds it to Attachments and writes nothing into the notes (in browsers photos open the preview first, T24, and the notes go on where they were once it closes); a footnote under the box says "Added to Attachments", or the attachment error lines ("{name} is over 10 MB."). Pasted formatted text becomes markdown. Phones: while the clipboard holds an image the bar shows a "Paste image" button (clipboard icon) before "Done". Not in a new task before it is written. testIDs: `editor.heading-levels`, `editor.heading-level-{1..4}`, `editor.paste-image`, `editor.paste-note`.

### X1 Search

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Header | Large title + avatar | "Search" | Collapses when the field is focused |
| Field | Search / filter / sort bar (9.9, F-6) | Placeholder "Tasks, projects, IDs" · Filter icon · Sort icon | Tapping the Search tab again focuses the box |
| Filter sheet | "Show": "All" · "Not done" (default) · "Done" · "Archived" (radio group, the Completion control plus Archived) · "Project" · "Assignee" (KD-90, see T1) | Footer "Reset" · "Done" | Replaces the former scope chips (`search.scope-*`). With a project picked, PROJECTS lists only picked ones; with a person picked it is empty. "Go to {ID}" ignores the filter. No saved filters on Search |
| Sort sheet | "Sort by": "Best match" (default) · "Recently updated" · "Due date" (no date last) | "Done" in the header | Orders TASKS; PROJECTS keep their order. testIDs `search-sort.{relevance|updated|due}` |
| Before typing | "RECENT" list (max 8) with "Clear", in one rounded group | Recent queries and opened tasks | — |
| Results | Group header "PROJECTS · n" (max 3 rows, then "Show all" as the group's last row) | Project rows in a rounded group, muted folder icon | → J3 |
| Results | Group header "TASKS · n" | 9.2 rows in a rounded group, with project chip; matched text highlighted (bold, not colour only) | → T3 |
| Footnote | Text | "Searching {n} tasks on this phone." | Only when the cache is known to be partial (M2 shared projects not yet synced) |

Exact ID match ("home-12") jumps that task to the top as "Go to HOME-12" (a `Callout` in the primary tone that is one button, §15). Matching: title, description, tags, ID, project name; case- and accent-insensitive; prefix match per word.

| State | Shows |
|---|---|
| Empty query, no recents | "Search your tasks" / "Find tasks and projects on this phone." |
| No results | "No results for "{q}"" / "Check the spelling or try another word." |
| Offline | Normal (on-device) |

---

## 12. M2 screen specs

Same format as sections 10 and 11: regions top to bottom, then states, interactions, platform notes, strings, accessibility and testIDs. Each screen is tagged **M2a** (shared work) or **M2b** (reach), following `engineering/m2-plan.md`. Strings in quotes are final; they are also collected in 16.2 and 16.3.

**M2a/M2b rule.** Inside an M2a section, anything that needs push, the Inbox, T11 Share on WhatsApp or attachments arrives with M2b and is absent before (section 13 rule: no disabled or "coming soon" controls). Concretely in M2a: no paperclip in the composer, no "Open Inbox" or Inbox mentions in copy, no notification priming, and the invite banner uses the system share sheet ("Send invite"). People still see each other's changes live and in History.

testIDs follow `apps/mobile/src/constants/test-ids.ts`: `<screen>.<element>`, kebab-case. Rows take an id that is turned into kebab-case (`inbox.row-<groupKey>`). New names never reuse an M1 name for a different element. Tabs are native and have no testID: e2e taps "Inbox" by its label, like the M1 tabs.

### 12.1 Who can do what (roles and task-only access)  M2a

Three project roles (glossary) plus **task-only access**: a person assigned to a task who is not a project member (decision #5 revised). Since KD-103 they are in the project with **own tasks only** until the Owner removes them or they leave, also without a task: the project stays in their list (12.4.9a) and they are in Members (12.10). It is not a role and gives no right to anything but their tasks. Being assigned gives the "Assignee" rights on that task and all its subtasks, whatever the person's role, so a Viewer assigned to a task can edit it (KD-77). "Assigned to them" below means: this task, or a task above it.

| Action | Owner | Member | Viewer | Assignee only (not a member) |
|---|---|---|---|---|
| See the project and all its tasks | Yes | Yes | Yes | No. Only the tasks assigned to them, with their subtasks |
| Change status; mark own part done | Yes | Yes | Only on tasks assigned to them | Yes |
| Edit title, notes, dates, priority, tags (KD-77) | Yes | Yes | Only on tasks assigned to them | Yes. The due date of a task that repeated before can be changed, not removed |
| Tick, add, edit, delete checklist items (KD-77) | Yes | Yes | Only on tasks assigned to them | Yes |
| Add or remove assignees (KD-77) | Yes | Yes | Only on tasks assigned to them | Yes |
| Change completion mode, set a repeat, custom fields, move to another project | Yes | Yes | No | No |
| Comment, reply, react, attach files in a comment (attach from M2b) | Yes | Yes | Only on tasks assigned to them | Yes |
| Add attachments from "Add details", set the cover | Yes | Yes | No | No |
| Add or remove relations | Yes | Yes | No | No |
| Share on WhatsApp | Yes | Yes | Yes | Yes |
| Create tasks | Yes | Yes | Only subtasks of tasks assigned to them (KD-77) | Only subtasks (KD-77) |
| Archive, unarchive, delete tasks (KD-77) | Yes | Yes | Only tasks assigned to them | Yes, also the task they were given |
| Restore deleted tasks (KD-58) | Yes | Yes | No | No |
| Project settings; tags; statuses | Yes | No | No | No |
| Add people, change roles, remove people | Yes | No | No | No |
| Transfer ownership | Yes | No | No | No |
| Leave the project | After transferring ownership | Yes | Yes | Not a member. "Unassign me" per task |

UI rules:
- A control the person can't use is **hidden**, not disabled, except where hiding would make the screen change shape (property rows): those become read-only (no chevron, no "Add", value only).
- One plain footnote explains a missing ability where people will look for it: J3 Viewer "You can view this project.", T3 Viewer composer "You can view this task.".
- The Personal project (`personal_<pid>`) never has other members: Members is absent from its menus and settings. Its tasks can still be assigned to people, who get task-only access (assumption A21).
- Owner-only project controls are hidden for Members and Viewers in shared projects (12.15, "Members and Viewers" row): status editing on the board, tag creation, project settings edits.
- Rights can change while a screen is open (role changed, removed, unassigned). Screens update live to the new rights without an alert; an edit in progress is kept as a draft only where a draft already exists (composer). See 12.4.10.

### 12.2 S1 changes: the Inbox tab  M2b

| Item | Spec |
|---|---|
| Tabs | "My Tasks" · "Projects" · "Inbox" · "Search". Inbox is inserted third (section 5). |
| Icon | iOS SF Symbol `tray` / `tray.fill` when selected. Android Material Symbol `inbox` (outlined / filled). |
| Badge | Number of unread rows in "For you" (12.3; KD-104): what waits for me, not news. "99+" above 99. No badge at 0, or until the Inbox has loaded. iOS native tab badge; Android Material 3 navigation bar badge. |
| App icon badge | iOS: set by the app to the same number while it runs. A push carries the number counted by the server, which still has all unread items, so the icon can show more until RFC KD-104, slice 6. Android: the launcher shows the system notification dot; no count is set by the app. |
| Before M2b ships | M2a has no Inbox tab (the M1 three tabs stay). The tab appears with push in M2b, so it is never empty for a whole release (verdict change 1). |
| Floating "+" | Hidden on Inbox (nothing to create there). |

Accessibility: tab label "Inbox, 3 for you" (iOS adds the badge value to the label natively; on Android set `tabBarAccessibilityLabel`).

### 12.3 I1 Inbox  M2b

Purpose: what waits for me, then what changed for me, newest first. It records everything sent as a push, plus quieter events that are never pushed. Push toggles (P7) change push only; the Inbox always records.

Entry points: Inbox tab; tapping a push (opens the Inbox tab with the target pushed on top, F6); the dormant welcome card (12.13).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Large title | "Inbox" | — |
| Header | Subtitle line | Empty, or the offline line | 9.7 |
| Header trailing | ⋯ menu | Label "More" | Always there (KD-104): "Mark all as read" (dimmed when nothing is unread) and "Notification settings" (P7) |
| Filter | Segmented control | "All" · "Unread" · "Mentions" | Unread (KD-104) = every unread row, however old, without loading more. Mentions = mentions of you and replies to your comments. Choosing a filter starts its list at the top, without rows read before. At large text it wraps. Remembered per device. Stays above the list, like the bar of My Tasks; at most 420 wide |
| Beside the filter | Button, from 600 wide | "Mark all as read" | As in ⋯; dimmed when nothing is unread, absent when there are no rows |
| Card (conditional) | Notifications-off row | "Notifications are off" · "Turn on" · close "×", in one line (at large text the button goes under the text) | Shown when the system permission is off or was never asked. "Turn on" runs the priming flow (F6). "×" hides it for 30 days |
| List | "For you · 5" (KD-104) | What waits for me, newest first, from any day | Above the days, in every filter; absent when empty. Only this header has a count: its rows. 5 rows, then "Show 12 more", which opens the rest in place. See "For you" below |
| List | Day sections | "Today", "Yesterday", then "Mon 1 Dec" (year when not this year) | The sticky headers of T1, without a count; the rows of a day are one rounded group with inset hairlines |
| List | Rows | See row anatomy | Paginated, 50 at a time, the next page loads on scroll |
| List end | Footnote | "That's everything." | Only after the last page |

**Row anatomy**

| Region | Content |
|---|---|
| Picture | The latest actor, 40 pt, with a 16 pt icon of what they did in the corner (RFC KD-104, 3.4). When no person did it (a rule, an import, a reminder, a summary, a kind this version does not know): a 40 pt tinted icon tile |
| Title | The task's name, `body` 16, at most 2 lines (1 in a wide window); semibold while unread. A row that is not about one task has its 16.3 sentence here ("**Amit** assigned you 4 tasks"): it is never cut, only names in it longer than 60 characters, with "…". The screen-reader label always has the whole name |
| What happened (KD-104) | 16.3, without the task's name: "Asha mentioned you", `subhead`; muted when read. The newest two things, each on its own line, then "and 2 more". The same thing by the same person again counts: "Asha nudged you · 3 times". Wide window: all on one line, with " · " between; only "and 2 more" is never cut |
| Trailing | Relative time ("2m", "3h", "Yesterday", "Mon", "3 Dec"), then the unread dot, 8 pt, `--primary`. Its place stays empty when read |
| Older daily summaries | Every summary but the newest is one grey line: a small sun, the sentence, the time. It never counts as unread: no dot, not in Unread, no "Mark as read" and no swipe |
| Excerpt (comments, mentions, replies) | The newest comment's first 2 lines in quotes, under the line it belongs to (wide window: after it, on the same line), `footnote`, muted. Never under something else that happened after it. Mentions show as "@Name". Plain text: markdown syntax stripped (KD-29) |
| Buttons (KD-104) | "Approve" (filled) and "Send back" (outline), 48 high, only on a row that can be decided: see "Approve and Send back". Under the text, in line with it, and they wrap; from 130% text one under the other at full width. Where the page is 960 wide or more: in the line of the row, before the project |
| Meta line | Project name, one line. Wide window (from 768): project and time are columns of their own. Large text (from 130%): "2m · Home setup", and only the dot stays at the end |

**Grouping (KD-104).** Everything about one task is one row per day section, at the place of the newest thing, in every filter. Rows about several tasks or a project never merge.
- The row is unread while anything in it is. Opening it, "Mark as read" and the swipe mark all of it as read; "Mark as unread" marks its newest thing.
- It opens what its newest thing opens, at the newest comment in the row if there is one.
- The server already merges unread comments, status changes, completions and unassignments about a task on the same day into one item and keeps only the newest event of it, so such an item shows that event and counts the others in "and {n} more". Several people's comments read "Amit and 2 others commented".

**For you (KD-104).** News stays in its day; what somebody waits for, or what stopped working, is on top.

| Row | In "For you" |
|---|---|
| Approval asked, nudge, mention, reply, assigned (also by an import), sent back, "You now approve…", rule paused, import stopped, number changed | While it is unread |
| The newest request to approve a task (approval asked, nudge to approve, "Waiting for your approval") | Also when read, until the task no longer waits for me. Under "All" only |
| Due reminder | While it is unread, on the day it arrives |
| Everything else, and a kind this version does not know | Never: news |

- Unread news about the same task joins the row. Newer news never hides why the row is here: if the newest two things do not say it, it takes the second line. What was read before stays in its day.
- A row that is read keeps its place until you come back to the Inbox, also from a task. Then it is in its day. The same in Unread.
- "Mark all as read" marks every unread row, in any filter, and empties "For you" at once, except for what waits for my approval.
- "Mark as unread" on such a row in a day brings it back to "For you".
- Tasks that wait for my approval and have no row here: the last line, "3 more wait for your approval", opens My Tasks with "Waiting for my approval". It says "3 tasks wait for your approval" when there is no other row, or when a row about several tasks may mean the same ones. A read request counts as having no row when it is not among the newest 50, so that loading more never moves rows.
- It comes from all unread rows (the newest ones loaded, and up to 500 others), not from how far the list is scrolled.

**Approve and Send back (KD-104).** A row in "For you" has them while it holds a request to approve **one** task (approval asked, nudge to approve, "Waiting for your approval") and that task waits for **my** approval now. Under All and Unread. Never in a day, on a row about several tasks, or once the task is decided, also when the row is unread or the decision was somebody else's.
- They do what the same buttons do in T3: Approve asks first when the task is Blocked (12.8); Send back opens "What still needs doing?" with an optional reason. A task that needs a photo waits for approval only once the photo has arrived, so until then there are no buttons and afterwards no question.
- Then everything in the row is read and it leaves "For you" at once, for its day. Cancel changes nothing. As in T3 there is no message and no undo; a screen reader hears "Completed" or "You sent this back".
- Offline it works the same and is sent later.
- Decided by somebody else while the sheet was open: "This is no longer waiting for your approval.", and nothing is written. If that is only known once the device is online, the server refuses the late answer.
- A press never opens the task or changes read and unread otherwise. A second press within 0.6 s does nothing: the next row has moved under the finger.
- On the web the keyboard focus goes on to "Approve" of the next row in "For you", else of the one before; to the row itself when it has no buttons; without rows to the first heading. A key that is still held does not press it.
- Decided, as far as the app knows: "Ravi finished this", without "Approve?", also for a screen reader. As long as the server has not said what waits for me (first start without a connection), the question stays.

**Interactions**

| Gesture | Result |
|---|---|
| Tap row | Marks everything in the row read and pushes the target inside the Inbox stack: task items → T3 (comment items open the Comments segment, scroll to that comment and highlight it with `--primary` 8% for 1 s); "added to project" → J3; number change → P8; removed from project → T3/J3 unavailable state (9.6) |
| Leading swipe | "Read" / "Unread" (toggles) |
| Long-press; on the web also right-click or the menu key | Menu: "Mark as read" / "Mark as unread", "Open project" (only if you are a member) |
| Pull to refresh | As in T1 (KD-74) |
| Tap Inbox tab while on it | Scroll to top, then pop to root |

There is no delete. Rows stay; old ones page in on scroll (retention is forever, decisions-log open 4).

| State | Shows |
|---|---|
| Loading first time | 5 skeleton rows in a group, under the filter; after 10 s "Still loading…". Also while nothing is stored here and the server has not answered |
| Could not load (KD-104) | No rows, and the server never said that there are none: "Can't load your Inbox yet" / "Check your internet connection. It opens by itself once it loads." / "Try again". With saved rows: those rows, without "That's everything." |
| Empty (All) | Only when the server said so. Empty state, tray icon: "Nothing here yet" / "Assignments, mentions and comments on your tasks show up here." No button |
| Empty (Unread, KD-104) | "You're all caught up" / "Updates you have read are under All." / "Show all". Only when the server said so |
| Empty (Mentions) | "No mentions yet" / "When someone @mentions you or replies to you, it shows up here." |
| Offline | List from cache; subtitle offline line; "Mark as read" works, also on the row at once, and syncs later |
| Target gone | Task deleted → 9.6 deleted state. Access lost → "This task isn't available" / "It was removed or you no longer have access." / "Go to Inbox" |

Platform: rows sit in inset rounded groups on both platforms (O1, §15); highlight on press on iOS, ripple on Android. Swipe actions: iOS native swipe; Android the same component with a tinted background and icon.

Accessibility: each row is one element. Label: "Unread. Buy router. Karan assigned you. Home setup. 2 minutes ago." Actions: "Mark as read" / "Mark as unread", "Open project", and "Approve" and "Send back" when the row has those buttons. The buttons are beside the row, not in it, reached with Tab after it, and named with the task: "Approve: Clean the van". "For you" ("For you · 5") and day headers are headings. Filter is a segmented control with selected state. When new items arrive while the Inbox is on screen, nothing is announced (the badge is enough); the list does not jump: a pill "New updates" appears at the top if the user has scrolled, tap scrolls up.

testIDs: `inbox.screen`, `inbox.more`, `inbox.mark-all-read`, `inbox.mark-all-read-button`, `inbox.settings`, `inbox.cant-load`, `inbox.retry`, `inbox.filter-{all|unread|mentions}`, `inbox.notifications-off`, `inbox.notifications-turn-on`, `inbox.notifications-dismiss`, `inbox.section-{for-you|dayKey}`, `inbox.show-more`, `inbox.more-approvals`, `inbox.show-all`, `inbox.row-{groupKey}`, `inbox.row-unread-{groupKey}` (the dot), `inbox.approve-{groupKey}`, `inbox.send-back-{groupKey}`, `inbox.new-updates`, `inbox.skeleton`, `inbox.empty-title`, `inbox.end`.

### 12.4 T3 Task detail: M2 changes

The M1 layout (section 11) stays. M2 adds or changes these regions, in screen order:

| Region | M2 change | Part |
|---|---|---|
| Cover | Hero image above the breadcrumb when a cover is set (12.4.5) | M2b |
| Nav bar trailing | "Share" button before ⋯ (→ T11). ⋯ adds "Unassign me" for assignees | M2a / M2b |
| Title row | Completion circle becomes a progress ring in "Everyone completes" (12.4.2) | M2a |
| Status row | Blocked badge after the status pill (12.4.4) | M2a |
| Properties | "Assignees" row, always shown, after Tags (12.4.2) | M2a |
| Banner | Not-on-Karyavali invite banner at the top with the other banners (12.4.3, KD-28) | M2a |
| Relations | Section with three groups (12.4.4) | M2a |
| Attachments | Grid section (12.4.5) | M2b |
| Add details | Menu adds "Relation" and "Attachment" | M2a / M2b |
| Activity | Segmented "Comments · History" (12.4.6) | M2a |
| Composer | Pinned at the bottom while Comments is selected (12.4.7, KD-38) | M2a |

#### 12.4.1 Order of sections

Breadcrumb → banners (moving, sync error, archived, invite banner) → title → status → properties (Due date, Priority, Tags when set (KD-4), Assignees, Start date) → Add details → Subtasks → Checklist → Relations → Attachments → description (notes) → activity. Relations come before Attachments because a Blocked badge points at them.

KD-28 (owner, 2026-12-18 and 2026-12-19): Add details follows the last property row, so the rows it adds (Tags, Start date, Time spent) appear just above it, and the sections it adds (Subtasks, Checklist, Relations, Attachments) open just below it, the new field focused and scrolled into view. The notes are the last content block, right above Comments / History. The invite banner is a banner, so it sits at the top with the others instead of under Add details. A new task's draft shows properties → Add details → notes; its other sections appear once it is written (T2). Before KD-28 Add details came after Attachments, and the notes came right after Add details.

#### 12.4.2 Assignees and completion mode  M2a

Two modes only (decisions-log 2026-12-05): **"Anyone completes"** (default; the project default from J5 applies to new tasks) and **"Everyone completes"**.

**Assignees row**

| Assignees | Row shows | Second line (button, 44 pt iOS / 48 dp Android) |
|---|---|---|
| 0 | Person icon · "Assignees" · "Add" (muted) | — |
| 1 | Avatar + name ("Amit", or "You") | — |
| 2+ | Facepile (max 3 + "+n") + names, truncated: "Amit, Rajesh +2" | "Anyone completes" or "Everyone completes · 1 of 3 done" + chevron-down |

- Tap the row → T10 in assign mode.
- Tap the second line → mode menu (Owner and Members only; others see plain text):
  - "Anyone completes" / "The first person to mark it done completes it."
  - "Everyone completes" / "Done when every assignee has marked their part."
- Dormant assignees show the dashed ring (9.4); an offline-pending one shows the clock badge (F2).
- The mode menu is shown only with 2+ assignees. With 0–1 assignees the mode is kept but has no visible effect: the circle stays a circle and completing works as in "Anyone completes" (no "Complete for everyone?" alert).

**Per-person list (Everyone completes only).** Under the Assignees row, one indented line per assignee (max 5, then "Show all {n}"):

| Region | Content |
|---|---|
| Leading | Avatar 24 pt |
| Name | "You" or the L2 name |
| Trailing | Done: check icon + "Done". Not done: empty circle icon + "Not done". On your own line: text button "Mark done", or "Mark not done" once your part is done (44 pt / 48 dp target) |

**Completion circle and ring**

| Mode | Who taps | Visual | Result |
|---|---|---|---|
| Anyone completes | Anyone who can change status | Circle (M1) | Completes for everyone: moves to the project's first Done status; `doneBy` records the person. History "**Amit** completed this" |
| Everyone completes | An assignee, part not done | Ring split into one arc per assignee, done arcs filled `--primary`; your own arc is drawn last (clockwise) | Marks your part done: arc fills (180 ms), success haptic. The task stays in its status. History "**Amit** marked their part done (1 of 3)" |
| Everyone completes | An assignee, part done | Ring with your arc filled | Marks your part not done. History "**Amit** marked their part not done (0 of 3)" |
| Everyone completes | Last assignee marks their part | Ring closes into the filled check | Task moves to the first Done status. History "**Amit** marked their part done (3 of 3)" then "**Amit** completed this" |
| Everyone completes | Someone who is not an assignee, or anyone moving the status to a Done status (pill, drag, Move to) | — | Alert: "Complete for everyone?" / "Rajesh hasn't marked their part done." (2+: "2 people haven't marked their part done.") / "Complete for everyone" · "Cancel". History "**Karan** completed this for everyone (1 of 3 had marked their part)" |
| Either | Reopening a done task (circle, swipe, status) | — | Moves to the first In progress status if any part is still marked done, else the first Not started status (M1 rule). `doneBy` is kept in Everyone mode so parts already done stay done |

Edge cases (assumption A23):
- An assignee is removed in Everyone mode and every remaining person is done: the task completes, credited to the person who removed the assignee.
- A person is added to a done Everyone task: it stays done.
- Switching Anyone → Everyone on an open task keeps `doneBy` (usually empty). Switching Everyone → Anyone when at least one part is done: the menu item shows the consequence as its subtitle, "Completes the task now", and choosing it completes the task.

Rows and cards: in Everyone mode with 2+ assignees, the meta row adds a ring icon + "1/3" (screen reader "1 of 3 done").

My Tasks: an open Everyone task where your part is done moves out of your date sections into a collapsed section "Waiting on others · {n}" above Completed (12.15).

#### 12.4.3 Not-on-Karyavali invite banner  M2a

Shown at the top of the task, under the breadcrumb with the other banners (after moving, sync error and archived; KD-28, owner 2026-12-19), when at least one assignee is dormant **and** the viewer has a usable phone number for them (in device contacts or P4 manual contacts). Others see masked numbers (L2), so they could not send anything.

| Region | Content |
|---|---|
| Container | `Callout`, neutral tone (§15): `--card` fill, radius 16, 16 padding, info icon. Not an error colour |
| Text | One person: "Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know." Two: "Rajesh and Priya aren't on Karyavali yet. Send them the task on WhatsApp so they know." Three or more: "3 people aren't on Karyavali yet. Send them the task on WhatsApp so they know." |
| Buttons | "Send on WhatsApp" · "Not now", both text buttons (KD-10.10) |

- "Send on WhatsApp" (M2b) → T11 with only those dormant people ticked. Their message ends with the install line (12.6).
- "Not now" hides the banner for those people on this task, on this device.
- The banner hides by itself when the people join or are unassigned.
- M2a (T11 not shipped yet), or WhatsApp not installed: the button reads "Send invite" and opens the system share sheet with the task invite text (12.13).

testIDs: `task.invite-banner`, `task.invite-send`, `task.invite-not-now`.

#### 12.4.4 Blocked badge and Relations  M2a

**Blocked badge.** Octagon-alert icon + "Blocked", `--blocked` text on `--blocked-tint`, radius 6. Shown on cards, rows and in the T3 status row when `openBlockerCount > 0` and the task is not in a Done status. In T3, tapping the badge scrolls to Relations and highlights the "Blocked by" rows for 1 s. Screen reader: "Blocked by 1 open task. Button." (T3) / part of the card label (9.1).

**Relations section** (shown once any relation exists; one to a deleted task doesn't count):

| Region | Content | Behaviour |
|---|---|---|
| Header | "RELATIONS" | Heading |
| Groups | "Blocked by", "Blocks", "Relates to" (sub-headers, `footnote` muted). Empty groups are omitted | — |
| Row | Status-type icon · title (1 line) · ID · project chip when in another project | Tap → push that task. Done tasks: muted with a check, sorted last |
| Hidden row | Lock icon · "A task you can't see" · subtitle "In another project" only when it is in a different project from this task (a task-only assignee also sees hidden tasks from the same project, with no subtitle) | Not tappable. Still counts towards Blocked. Screen reader: "A task you can't see. Dimmed." |
| Deleted task | Nothing: no row, and no heading or section when it was the only one (KD-85). Not counted towards Blocked | Restoring the task brings the relation back, on both tasks |
| Footer | "+ Add relation" | → T12. Owner and Members only |

Remove: trailing swipe "Remove", or long-press → "Open", "Remove relation". Asks first (D15): "Remove this relation?" / "Both tasks stay. History keeps a record." / "Remove" (red) · "Cancel". Both tasks' History record the removal.

testIDs: `task.blocked-badge`, `task.relations-header`, `task.relation-{relationId}`, `task.relation-remove-{relationId}`, `task.relation-hidden-{relationId}`, `task.add-relation`.

#### 12.4.5 Attachments and cover  M2b

Limits (decisions-log 2026-12-05): 10 MB per file, images compressed on the device before the upload, **location and other metadata removed**, no video yet (KD-87).

Compression (KD-87, 2026-12-31): 1600 px on the long edge, JPEG 0.75, lower (0.65, 0.55) above 400 KB; very long pictures keep 720 px on the short edge, up to 4096 px. Screenshots become JPEG when that is smaller; see-through pictures stay PNG; a small JPEG that fits is not saved again; GIFs keep moving. The same for every way a picture comes in: camera, gallery, "Choose file", paste. Thumbnails 512 px, JPEG 0.6; profile photos 400 px, JPEG 0.7. Files from before stay as they are.

**Attachments section** (shown once any attachment exists, or after "Add details" → "Attachment"):

| Region | Content | Behaviour |
|---|---|---|
| Header | "ATTACHMENTS · {n}" | Heading |
| Voice notes (KD-87) | Under the grid, one row each: play, whose it is, a bar with the position, "0:12 of 0:45", "⋯" | 12.4.17. They are not in the grid, the viewer or its count; the first 3, then the same "Show all ({n})" |
| Grid | 3 columns of square tiles, 8 pt gaps, radius 10 | First 6 tiles, then "Show all ({n})" expands in place |
| Image tile | Thumbnail, cropped to fill. Cover image: small "Cover" label bottom-left | Tap → T14 viewer |
| File tile | File-type icon, name (2 lines, middle-truncated), size ("2.4 MB") on `--muted` | Tap → T14 viewer at its file card; "Open" there → system preview (12.9, KD-33) |
| Add tile | Dashed outline, plus icon, "Add" | Menu: "Take photo", "Choose photos" (both → T24), "Record voice note" (→ T25), "Choose file". Owner and Members only |

Long-press a tile: "Open", "Share", "Set as cover" / "Remove cover" (images; Owner and Members), "Delete" (uploader or Owner; red). Delete alert: "Delete {name}?" / "It will be removed for everyone." / "Delete" · "Cancel".

Upload states on a tile:

| State | Tile |
|---|---|
| Uploading | Thumbnail at 60% opacity with a progress ring; tap → "Cancel upload" |
| Waiting (offline) | Clock badge, "Waiting to upload" under the grid; uploads on reconnect |
| Failed | Alert icon; tap → "Try again" · "Remove" |
| Too big | Not added. Inline line under the grid: "{name} is over 10 MB." |
| Video picked | Not added: "Videos can't be attached." |

The system photo picker is used (no library permission); camera permission is asked only on "Take photo". Camera denied: alert "Camera is off" / "Turn on the camera for Karyavali in Settings to take a photo." / "Open Settings" · "Cancel"; "Choose photos" still works. "Choose photos" allows up to 10 at once; "Choose file" opens the document picker (any type except video).

**Cover.** Set from a tile or the viewer menu (images only; Owner and Members). Not set automatically.
- Card: 96 pt image at the top (9.1), hidden at accessibility text sizes.
- T3: hero image 180 pt high, full width above the breadcrumb, scrolls away with content. Tap → T14. At accessibility text sizes 120 pt.
- Deleting the cover image clears the cover. History "**Karan** set photo.jpg as the cover" / "removed the cover".

Attachments in comments: the composer paperclip (12.4.7) adds files to the comment **and** to this grid (one storage object). Task-only assignees and assigned Viewers can attach this way only, also after KD-77.

testIDs: `task.attachments-header`, `task.attachment-{attachmentId}`, `task.attachments-show-all`, `task.attachment-add`, `task.attachment-add-camera`, `task.attachment-add-photos`, `task.attachment-add-file`, `task.attachment-menu`, `task.attachment-set-cover`, `task.attachment-delete`, `task.attachment-delete-confirm`, `task.attachment-error`, `task.cover`.

#### 12.4.6 Activity: "Comments · History"  M2a

| Region | Content | Behaviour |
|---|---|---|
| Segmented control | "Comments" · "History" | Default: Comments when the task has comments or more than one person involved (assignees other than you, or a shared project); otherwise History. Opening from a comment push or Inbox item selects Comments |
| Comments list | Oldest first (a conversation), newest just above the composer. On one `--card` group, like History's entries (KD-10.11) | Latest 20 top-level comments, then "Show earlier comments ({n})" at the top of the list |
| History list | M1 list, newest first; latest 20, then "Show all history ({n})" → T8 | Comment, people, relation and attachment events appear here too (16.3) |

Opening the task does not scroll to the newest comment; details come first. Comment and mention links do scroll to the comment.

| State (Comments) | Shows |
|---|---|
| No comments | Muted line "No comments yet." above the composer |
| Loading (not cached) | 2 skeleton comment rows |
| Offline | Cached comments; new ones queue (12.4.7) |
| Viewer (not assigned) | Comments readable; reaction chips are read-only (no tap action, still readable); no "Reply"; composer replaced by "You can view this task." |

#### 12.4.7 Comment composer and @mentions  M2a

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Context bar (conditional) | Text + close | "Replying to Amit" / "Editing comment" + "×" | Above the field. "×" cancels reply or edit (an edit restores the original text) |
| Attachment strip (conditional, M2b) | Thumbnails 56 pt with "×" (44 pt / 48 dp hit area, label "Remove {name}") | — | Up to 4 per comment |
| Leading (M2b) | Paperclip button | Label "Attach" | Menu: "Take photo", "Choose photos" (both → T24), "Record voice note" (→ T25), "Choose file". Absent in M2a |
| Field | Multiline | Placeholder "Add a comment" | Grows to 5 lines, then scrolls. Max 4,000 characters; counter "{n} left" after 3,800. Links are detected on send. Markdown is typed by hand or pasted (no formatting bar, KD-29); pasted text keeps its line breaks |
| Trailing, while the field is empty (KD-87) | Microphone button | Label "Record voice note" | Opens T25. What is added stands in the strip as "Voice note · 0:12". Gone as soon as there is text; the paperclip menu still has it |
| Trailing | Send button (circle, arrow up) | Label "Send" (edit mode: check icon, label "Update comment") | Enabled when text is not empty or an attachment is added |

- **Pinned (KD-38).** While Comments is selected the composer is pinned to the bottom of T3 (and of the Linked task screen), under the scrolling task and thread, so you can read a comment higher up and answer it. History and a new task's draft show none. Phones: above the bottom safe area; on the web, at the bottom of the task page (not the browser window). It comes after the thread in screen-reader order, and the thread ends above it, so nothing hides behind it at any text size.
- The composer rides on the keyboard (14.4). When its field opens the keyboard, the content moves up as far as the composer does, so the comments that were just above it stay there. Starting a reply or an edit from a comment moves the content only as far as needed to keep that comment in view between the top of the screen and the composer. While another field (notes, checklist, a subtask) has the keyboard, the composer steps aside so that field gets the room above the keyboard; it comes back when the keyboard closes, keeping its draft. Draft text is kept per task on the device until sent.
- Send: the comment appears at once with a clock and "Sending"; it turns into the relative time when saved. Light haptic. A new comment: the list scrolls to the end, where it is. A reply: the screen stays where it is, since the reply appears in its thread under the comment you were reading (KD-38).
- Offline: "Waiting to send" with a clock; sends on reconnect. Attachments upload after the text is saved; their tiles show "Waiting to upload".
- Rejected (access lost): the text returns to the composer with "Couldn't send. You no longer have access to this project." (F4).

**@mentions**

1. Typing "@" at the start of a word opens a suggestion list above the composer (max 5 rows visible, scrolls). Order: people who can see this task (assignees, then members), then contacts on Karyavali, then "Not on Karyavali yet" contacts (decision #10). Each row: avatar, name, subtitle ("Member", "Assignee", "Not on Karyavali yet"). A task-only assignee can't see the project's member list, so for them the first group is only the people on the task (assignees, the creator, people who commented), subtitled "On this task"; the member list is never revealed through mentions.
2. Letters after "@" filter by name. Space with no match closes the list and leaves plain text.
3. Choosing a row inserts a token "@Amit" (`--primary`, medium weight). Backspace deletes the whole token. Max 10 mentions per comment.
4. On send, if a mentioned person can't see the task, a line appears above the composer instead of sending (replaces A12, see A24):
   - You are the Owner and they could join: "Amit can't see this task." · "Add to project and send" · "Send anyway".
   - Otherwise: "Amit can't see this task, so they won't be notified." · "Send anyway" · "Edit".
   - A task-only assignee mentioning someone not on the task can't know whether that person is a project member, so the line reads "Amit may not be able to see this task." · "Send anyway" · "Edit". Members who can see it are still notified (the server decides).
5. A mention of a dormant person is allowed. They see it in their Inbox when they join; no push is sent.
6. Tokens show each viewer's own L2 name for the person (stored as a person id, see 18).

testIDs: `composer.field`, `composer.send`, `composer.attach`, `composer.attach-camera`, `composer.attach-photos`, `composer.attach-file`, `composer.attachment-{index}`, `composer.attachment-remove-{index}`, `composer.context-bar`, `composer.context-cancel`, `composer.counter`, `composer.error`, `composer.mention-list`, `composer.mention-{personId}`, `composer.mention-warning`, `composer.mention-add-send`, `composer.mention-send-anyway`, `composer.mention-edit`, `composer.viewer-note`.

#### 12.4.8 Comments, threads, reactions, edit and delete  M2a

**Comment row**

| Region | Content |
|---|---|
| Avatar | 32 pt (replies: 24 pt) |
| Header line | Name (`subhead` semibold, "You" for yours) · relative time (`footnote` muted; absolute on long-press of the time) · "Edited" (muted) when edited |
| Body | `body` 17/22, shown as the notes' markdown (KD-29, same subset as T9: headings, bold, italic, strikethrough, inline code and code blocks, quotes, nested lists, task items shown not tickable, links to web and mail only, rules; tables, images and HTML as typed). Headings are scaled down: H1–H2 `headline` (bold), H3–H4 body size bold, so they never outweigh the name line; they are bold lines, not page headings. Mention tokens highlighted inside any of it (also in bold, links and code); links underlined and tappable; long words, addresses and code lines wrap |
| Attachments | Up to 4 thumbnails, 72 pt, in one row; tap → T14 |
| Reactions | Chips "👍 2", wrapping to more lines. Each chip has a 44 pt / 48 dp hit area with 8 pt between chips. Your reaction: chip with a 1.5 pt `--primary` border and semibold count (not colour alone) |
| Footer | Text button "Reply" (top-level comments only, see threads) |

**Threads: one level deep** (assumption A25). A reply belongs to a top-level comment. Replying to a reply adds to the same thread and pre-fills the composer with an @mention of the person you replied to. Replies are indented 40 pt under their comment, oldest first. Threads with more than 3 replies show "Show {n} earlier replies" then the latest 2. There is no separate thread screen.

**Reactions.** A fixed set of six (A26): 👍 Thumbs up, ❤️ Heart, 😂 Laughing, 🎉 Party, 😮 Surprised, 🙏 Thank you. Add one from the long-press menu's reaction bar; tap a chip to add or remove yours; long-press a chip opens a small sheet "Reactions" listing who reacted, grouped by emoji. Reactions are not in History and send no notification (data model: reactions are not audited).

**Long-press menu on a comment.** iOS: native context menu with the reaction bar above the preview (Messages style). Android: modal bottom sheet with the reaction row on top, then the list. Items: "Reply", "Copy text", "Edit" (own), "Delete" (own, red, last).

**Edit.** Own comments, no time limit. The composer switches to edit mode ("Editing comment" bar, text loaded, check button labelled "Update comment"; a comment edit keeps an explicit send because it is a message, D14). Saving shows "Edited" on the comment. Newly added mentions are notified; existing ones are not notified again. History: "**Amit** edited a comment" (tap shows before and after, as plain text with the markdown syntax stripped, KD-29).

**Delete.** Own comments only (assumption A27). Alert: "Delete this comment?" / "It will be removed from Comments for everyone. History keeps a copy of the text." / "Delete" · "Cancel". (The earlier wording "keeps a record that it was deleted" suggested the text goes away; under A27 it stays readable in History, so the alert says so.) A comment with replies leaves a placeholder "This comment was deleted." so the thread still reads; without replies it disappears.

Accessibility: each comment is one element. Label: "Amit, 2 hours ago. Can you check the router? Edited. Reactions: thumbs up 2, including you. 1 reply." The text in the label has the markdown syntax stripped (KD-29: "## Done" reads "Done"). "Copy text" copies the markdown as written, mentions as names. Actions: "Reply", "React" (opens the reaction choices as a menu), "Copy text", "Edit", "Delete". Reaction chip: "Thumbs up, 2 people, including you. Button. Double-tap to remove yours." Mention token reads as "Amit" with no "at sign".

testIDs: `comments.list`, `comments.empty`, `comments.show-earlier`, `comments.row-{commentId}`, `comments.reply-{commentId}`, `comments.show-replies-{commentId}`, `comments.reaction-{commentId}-{emojiKey}`, `comments.menu`, `comments.menu-reply`, `comments.menu-copy`, `comments.menu-edit`, `comments.menu-delete`, `comments.react-{emojiKey}`, `comments.delete-confirm`, `comments.deleted-placeholder-{commentId}`, `comments.reactions-sheet`, `comments.sending-{commentId}`. Emoji keys: `thumbs-up`, `heart`, `laugh`, `party`, `surprised`, `thanks`. Activity: `task.activity-comments`, `task.activity-history`.

#### 12.4.9 Task-only view (assignee who is not a member)  M2a

What they see differs from a Member's T3 as follows. Everything else matches the access table (12.1).

| Region | Task-only assignee |
|---|---|
| Breadcrumb | As for members: opens the project (12.4.9a, KD-79). Plain text when the project or the task is archived |
| Status pill | Works; lists the project's statuses |
| Title, notes, Due date, Priority, Tags | Editable (KD-77). Tags: choose, not create. A repeating task has no Due date row (KD-86). On one that repeated before, T5 has no "No date" and says "Only Owners and Members can remove this date." Repeat is read-only |
| Assignees | Editable (KD-77), see 12.5 "From outside the project". The completion mode is a read-only line; their own line in Everyone mode has "Mark done". Taking yourself off closes the task, as "Unassign me" does |
| Subtasks | All of them, at every level, also those assigned to nobody or to someone else (KD-77). All can be completed, opened and edited, and "Add subtask" works, also offline. See below |
| Checklist | As for members (KD-77) |
| Relations | Rows for tasks they can see; others as "A task you can't see" |
| Attachments | View, share; no Add tile; attach through the composer |
| Comments | Full: comment, reply, react, edit and delete their own |
| History | Full |
| ⋯ menu | "Pin" / "Unpin", "Copy task ID", "Unassign me", "Archive", "Delete" (KD-77). Restoring a deleted task stays with Owners and Members |
| Share | Available |

"Unassign me" (also offered to Members and Viewers who are assigned): alert "Unassign yourself?" / "You'll stop seeing this task. {creator} will be told." (Members: "You'll stay in the project." replaces the first sentence. The second sentence is left out in M2a, where there is no Inbox yet, and when you are the creator.) / "Unassign" · "Cancel". Then T3 pops for task-only people; Members and Viewers stay on the task. From M2b the creator gets an Inbox item (16.3). This lets anyone back out of an unwanted assignment.

Where task-only tasks appear: My Tasks, Search, Inbox, and their project in the Projects tab (12.4.9a). In My Tasks "By project" grouping, the section header shows the project name with the same person icon.

**A subtask seen through the task above it (KD-77).** Someone assigned to a task, but not to its subtask, has the same rights on it as on their own task: edit, comment, complete, assign, archive, delete, Nudge. What is only for the people assigned to the subtask itself is not there: "Unassign me", time entry, "Show in another project" ("Make a copy" stays), and they don't show as "here". A subtask they add themself starts with nobody assigned; as its creator they have it in My Tasks and keep it when they are unassigned above. "Subtask of {ID} {title}" above the title opens the task above. Nothing says why they see it (KD-80). It is not in My Tasks, Search or Inbox and tells them nothing, except when somebody mentions them on it. Unassigned from the task above, they lose it at every level, also while it is open. Someone assigned to both keeps their own rights on the subtask; "Unassign me" there says "You'll still see this task, because a task above it is assigned to you." and leaves it open.

testIDs: `task.menu-unassign-me`, `task.unassign-confirm`.

#### 12.4.9a A project with own tasks only  (KD-79, KD-103)

Whoever is assigned a task in a project without being a member has it in **J1 Projects** with the others, **until the Owner removes them or they leave**, also when no task is left: person icon and "Shared tasks · {n} open" as the subtitle, no facepile. {n} counts the open tasks they can see, subtasks included; it can be 0. Same order, search and filters as other projects ("Shared" under Members); another person's Personal project is not lifted to the top. Long-press menu: "Pin" / "Unpin" and "Leave project". Archived projects are left out. Another person's Personal project has no other people: it is listed only while a task there is assigned, and can't be left.

**Opened:** one list, sections by Status (only those with tasks; a Done one with more than 5 starts folded). Rows are the tasks assigned to them and every subtask below, a task right before its subtasks; a subtask reads "Subtask of {ID} {title}". The circle works on all of them (KD-77). No other views, search bar, selecting, "+", ⋯, facepile, Members, History or settings, and the title is not a button. Without a task: "No tasks for you right now" / "Tasks assigned to you in this project show up here." Added to the project as a Member meanwhile, it changes to the full screen. No line says why they see it (KD-80).

**Leave project:** "Leave {project}?" / "It leaves your Projects until you're assigned a task there again. Tasks assigned to you stay in My Tasks." / "Leave" (red) · "Cancel". The Owner is told, as for Members.

**Removed, or left, while a task is still assigned:** the task stays in My Tasks and the project leaves the list until they are assigned again. The project name on such a task still opens the list of their tasks. Without any task: "This project isn't available" / "Go to Projects".

testIDs: `projects.shared-{projectId}`, `project.shared-list`, `project.shared-empty`, `projects.menu-leave`; rows and circles as in the List view.

#### 12.4.10 New T3 states

| State | Shows |
|---|---|
| Viewer, not assigned | Fields read-only; Share still available; composer replaced with "You can view this task." |
| Viewer, assigned | Assignee rights on this task (12.1): status, own part, checklist ticks, comments |
| Access lost while open | Content replaced: "This task isn't available" / "It was removed or you no longer have access." / "Go back" |
| Removed from the project while open, still assigned | No replacement: the screen switches live to the task-only view (12.4.9). No alert |
| Role changed to Viewer while open | Fields become read-only in place (assignee rights stay if assigned). A title or notes edit in progress is saved if the write is still allowed, else the F8 "Couldn't save your changes" row with "Copy my changes" |
| Deleted while open | Content replaced with the 9.6 deleted state ("This task was deleted" / "{name} deleted it on {date}." / Owner: "Restore"). If the composer held text: an extra "Copy my comment" button |
| Unassigned by someone else while open (task-only) | Same as "Access lost while open" |
| Opened from a push, not cached | M1 skeleton (title + 4 rows) and 2 comment skeletons |
| Assignment pending (offline, dormant) | Clock badge on the avatar; Assignees line "Rajesh · Adds when you're online" (F2) |

#### 12.4.11 T3 testIDs added in M2

`task.share`, `task.cover`, `task.assignees-row`, `task.assignee-{personId}`, `task.completion-mode`, `task.completion-mode-any`, `task.completion-mode-all`, `task.part-row-{personId}`, `task.part-mark-done`, `task.part-mark-not-done`, `task.complete-everyone-confirm`, `task.complete-everyone-cancel`, `task.progress-ring`, plus the ids in 12.4.3 to 12.4.9. Existing `task.circle` stays the id for both the circle and the ring.

#### 12.4.12 Nudge (KD-39)

Purpose: anyone who can change a task's Status, members of the project or not, reminds its assignees to finish it (owner, KD-39; widened from the creator only on 2026-12-24). One nudge per task per day for each person who nudges.

| Aspect | Spec |
|---|---|
| Where | T3 ⋯ menu, first item of the last group: "Nudge" (bell-ring icon), before "Unassign me", "Archive", "Delete". Not on cards, rows or the Linked task screen |
| Who sees it | Anyone who can change the task's Status (12.1 "Change status; mark own part done"): the project's Owner and Members, whether or not they created it, and every assignee whatever their role, members of the project or not (an assigned Viewer, a person with task-only access), also when they are assigned to a task above it (KD-77). Unassigned Viewers don't see it. Shown while the task is open (its Status doesn't count as done), not archived, in an unarchived project, and at least one assignee other than the viewer has not done their part (Everyone completes: people who marked their part done are left out). Not in a new task's draft, never on a Linked task (it has no assignees) |
| A task that waits for approval (KD-91) | The nudge goes to the person who approves, not to the assignees: "Remind {name} to approve it". That person doesn't see the item: they have "Approve". The Inbox row reads "**{task}** · {actor} nudged you to approve this", the push says "Waiting for your approval" after the task. The limit is the same one per task per day: who nudged the assignee in the morning can't nudge the approver that day |
| Second line | "Remind {names} to finish it" (names joined as in Share: "Amit and Priya", "Amit, Priya and Dev"). When every assignee left is not on Karyavali yet: "On WhatsApp: {names} not on Karyavali yet" |
| After a nudge | The item stays, dimmed and not choosable, with the second line "Nudged today. You can nudge again tomorrow." until the next day of the person who nudged (their time zone when they nudged). Each person keeps their own limit: someone else who can change the task's Status may still nudge it that day |
| Tap | Needs a connection ("Connect to the internet to nudge." otherwise). The server sends it (callable `nudgeTask`) and the app shows the toast "Nudged {names}". Assignees not on Karyavali yet can't get it in the app: when some are, an alert follows instead of the toast: "Nudged {names}" / "Not on Karyavali yet: {names}. Send them a reminder on WhatsApp?" / "Send on WhatsApp" · "Not now"; "Send on WhatsApp" opens T11 for just them (12.6, the existing message with the install link). When none is on Karyavali, the tap opens T11 for them directly and nothing is sent |
| Limit | One nudge per task per day for each person who nudges (two people may each nudge the same task the same day; each assignee then gets one row from each), checked by the server (the dimmed item is only a hint). A second try the same day (another phone, the web) shows the toast "You already nudged today. You can nudge again tomorrow." Other failures: "Couldn't nudge. Try again." |
| What they get | Each assignee on Karyavali, other than the person who nudges, who can see the task and has not done their part (the creator too, when they are such an assignee): an Inbox row "**{task}** · {actor} nudged you" (avatar of the person who nudged; tap opens the task) and a push "{actor} nudged you" / "{task} · {project} · Due {date}" on the Reminders channel, sent only while their "Due date reminders" switch is on (16.3). Not mergeable with other rows. Nothing to the person who nudges, nor to the creator, commenters or people who added a Linked task of it unless they are assignees left to finish it (a nudge is a direct reminder, not a change of the task) |
| History | Not recorded: a nudge changes nothing on the task (our call, KD-39) |
| Accessibility | The item's label reads both lines ("Nudge, Remind Amit and Priya to finish it"); dimmed, it is announced as disabled with "Nudged today. You can nudge again tomorrow." The Inbox row's label follows 12.3 ("Unread. Karan nudged you: Buy router. Home. 2 minutes ago.") |
| testIDs | `task.menu-nudge`, `task.nudge-whatsapp` (the alert's "Send on WhatsApp") |

#### 12.4.13 Nudge everyone (KD-49)

Purpose: an Owner or Member reminds everyone with open work in a project at once (owner's ticket KD-49: "Project level nudge all open tickets feature"). Built on a nudge of several tasks of one project (the same checks as 12.4.12 for each task), as is Nudge for selected tasks (KD-61, 9.9a).

| Aspect | Spec |
|---|---|
| Where | J3 ⋯ menu, after "Add a task from another project", before "Project settings": "Nudge everyone" (bell-ring icon), with a second line |
| Who sees it | The project's Owners and Members (owner's default; one shared check, `PROJECT_NUDGE_ROLES`, the owner may change). Not Viewers, not people only assigned to tasks (they don't see J3), not on archived projects, not on the Personal project |
| Which tasks | Open (Status not done), live, unarchived tasks of the project, subtasks included, never Linked tasks, with at least one assignee other than the person who nudges who has not done their part (Everyone completes) and can see the task. Tasks this person already nudged today with T3's Nudge are left out |
| Second line | "Remind {n} people about their open tasks" (1: "Remind 1 person …", people on Karyavali). When everyone left is not on Karyavali yet: "On WhatsApp: {n} people not on Karyavali yet" |
| Dimmed | With the reason as its second line, not choosable: "No open tasks with someone to nudge"; after a nudge, "Nudged everyone today. You can nudge again tomorrow." until the next day of the person who nudged (their time zone when they nudged) |
| Confirm | Alert "Nudge {n} people about {m} open tasks?" ("Nudge 1 person about 1 open task?"), body "Each person gets one reminder in their Inbox for all their tasks.", plus "{k} people not on Karyavali yet can get it on WhatsApp after." when there are some; "Cancel" · "Nudge" (not destructive). Counts are what the app sees; the server checks again |
| Tap Nudge | Needs a connection ("Connect to the internet to nudge."). The server (callable `nudgeProject`) sends it; toast "Nudged {n} people". When some people are not on Karyavali yet, an alert instead: "Nudged {n} people" / "Not on Karyavali yet: {names}. Send them a reminder on WhatsApp?" / "Send on WhatsApp" · "Not now". When nobody left is on Karyavali, the item opens the WhatsApp list directly and nothing is sent. Same day again (another phone, the web): toast "You already nudged everyone today. You can nudge again tomorrow."; other failures "Couldn't nudge. Try again." |
| WhatsApp list | Sheet "Remind on WhatsApp": one row per person not on Karyavali yet (avatar, name, "{n} open tasks"; "No phone number" and disabled without a number). Tapping a row opens WhatsApp to them with "Hi {name}, a reminder about your open tasks in *{project}*:" and one "• {title}" line per task (at most 10, then "…and {n} more"), then the install link; the row then shows a check and "Sent" and the sheet stays open for the next one. "Done" closes it. No History line |
| What they get | ONE Inbox row and ONE push per person, not one per task (16.3): "**{actor}** nudged you about {n} tasks in **{project}**" / push "{actor} nudged you" · "{n} tasks in {project}". With one task: "**{task}** · {actor} nudged you", push like 12.4.12, and the row opens that task. Several tasks: tap opens J3 with the People filter set to them ("Filtered", as J12 "Show their tasks"), or My Tasks for people only assigned to tasks there. Push on the Reminders channel and the "Due date reminders" switch. Not mergeable |
| Tasks that wait for approval (KD-91) | Count for the person who approves them. When all the tasks in someone's reminder wait for their approval it reads "**{actor}** nudged you to approve {n} tasks". A reminder with any of them opens the list of exactly those tasks |
| Limit | Once per project per day for each person who nudges, checked by the server (`people/{pid}/projectNudges/{projectId}`). Every task it covered counts as nudged today for that person (T3's Nudge dims "Nudged today"), so nobody gets the same task twice from one person in a day |
| History | Not recorded (as 12.4.12) |
| Accessibility | The item reads both lines ("Nudge everyone, Remind 6 people about their open tasks"); dimmed, it is announced as disabled with its reason. The alert follows §7. Each WhatsApp row reads "{name}, {n} open tasks", plus ", Sent" after. Works at 200% text (lines wrap) and in dark mode |
| testIDs | `project.menu-nudge-everyone`, `project.nudge-everyone-confirm`, `project.nudge-everyone-cancel`, `project.nudge-everyone-whatsapp` (the alert's "Send on WhatsApp"), `project.nudge-whatsapp-sheet`, `project.nudge-whatsapp-{personId}` |

#### 12.4.14 Approver (KD-94)

Rules and reasons: `../rfcs/KD-91-approval-or-photo.md`, section 3.

| Part | What it shows |
|---|---|
| **Approver row**, after Assignees, once any level names someone (or the task says "No approver") | "Ravi", or "Ravi · from the project"; under it "Ravi can't approve here. Asha does." while they can't. Everyone who sees the task sees it; it opens the menu for who may choose (the project's Owner; the creator while the project names nobody and they aren't assigned) |
| **Add details › Approver** | For who may choose, while there is no row. Not in a new task's draft: chosen once the task exists |
| **Menu** | "Same as the project" (with "Now: Ravi"), "No approver"; "People": Owner and Members, as in J5b. Removing it from a waiting task asks first |
| **Waiting, for the approver** (callout at the top, `--primary-tint`) | "Waiting for approval" / "Asha finished this. Is it done?" / "Approve" (filled) · "Send back" |
| **Waiting, for everyone else** | "Waiting for approval" / "Ravi has been asked to approve." |
| **Send back** (sheet) | "What still needs doing?", an optional text up to 500 characters, "Send back" |
| **Sent back** (callout, until it is finished again) | "Ravi sent this back" and the reason |

The circle of a waiting task is a clock. Rows and cards (Board, List, My Tasks, Search, Subtasks, a project you only have tasks in) also say "Waiting for approval": never the clock alone. My Tasks puts a task that waits for someone else under "Waiting on others".

| Someone who isn't the approver | Result |
|---|---|
| Taps the circle, picks a Done Status, drags to one | Their part is finished; when that finishes the task, "Ravi has been asked to approve." A dragged card goes back to its place |
| Taps the circle again | Takes it back |
| Taps the circle after someone else finished it | "Waiting for Ravi to approve." |
| Isn't assigned, in "Everyone completes" | "Only Ravi can mark this done." There is no "Complete for everyone" |
| Wants to move the task to another project | Not offered, except to the project's Owner |

#### 12.4.15 Needs a photo (KD-91)

Rules and reasons: `../rfcs/KD-91-approval-or-photo.md`, section 4.

| Part | What it shows |
|---|---|
| **Add details › Needs a photo** | For the project's Owner and the creator, while it is off. One tap turns it on. Not in a new task's draft |
| **Needs a photo row**, after Approver, while it is on | A switch with "Whoever finishes this adds a new photo"; read-only "Yes" for everyone else, and for a creator who is assigned to the task |
| **Add a photo to finish** (menu, from the circle, "Mark done", a Done Status or a drag) | "The task is done once your photo has arrived." (with an approver: "The approver is asked once your photo has arrived."); "Take photo", "Choose photo"; "Complete without a photo" for who may go without and could take one. Closing it changes nothing; a dragged card goes back |
| **Photo preview** (T24, 12.4.16) | The photo, with Crop and "Add"; no strip. Closing it changes nothing |
| **Preparing** (toast, from "Add") | "Preparing your photo…", replaced by "Sending your photo. The task is done once it has arrived." or "Your photo couldn't be prepared, so the task isn't finished. Try again." Until then the circle, "Mark done" and a Done Status only say it again |
| **No photo yet** (alert) | "Complete anyway?" "Complete" · "Cancel": for who may go without and doesn't do the work, or completes for everyone |
| **Waiting for the photo** (callout) | "Your photo is being sent. It is saved on this phone until then."; failed: "Your photo didn't upload." with "Try again"; not on this phone: "Your photo hasn't arrived yet. If the phone you took it on no longer has it, add a new one." with "Add a new photo"; for others "Asha finished this. The photo is on its way." |
| **Beside Approve** | The photos, 72 dp, in the "Waiting for approval" callout; tap opens the viewer |
| **"Everyone completes"** | One photo each. "Waiting for the photo" stands under the name; "Mark not done" takes it back |

Rows and cards show the clock with "Waiting for the photo", as for approval. Someone who isn't assigned, in "Everyone completes": "Everyone assigned finishes this with their own photo."

#### 12.4.16 T24 Photo preview (KD-87)

Reasons, sizes and later slices (video): `../rfcs/KD-87-media-before-sending.md`.

"Take photo" and "Choose photos" on a task and on a comment, and the photo that finishes a task (12.4.15), open the photo large before anyone else sees it. Nothing is made smaller or uploaded before "Add". "Choose file" adds directly, as before, and so does "Paste image" on phones.

Container: full screen; on the web a large dialog, full screen in a narrow window. The bars follow the theme; behind the photo it is black in both.

| Region | Content | Behaviour |
|---|---|---|
| Top bar | "Close" (×) · "{n} of {m}" (one photo: "Photo") · "Undo" · "Redo" · "Remove photo" | Undo and Redo are for the photo on screen and dimmed when there is nothing to do. Remove asks only for an edited photo: "Remove this photo?" / "Your changes to it will be lost." / "Remove" · "Keep editing"; removing the last one closes |
| Tools | "Crop" · "Draw" · "Arrow" · "Box" · "Text" · "Hide" (icons with their names) | The one in use is tinted; a second tap leaves it. Scrolls sideways when it doesn't fit. A GIF: dimmed, with "GIFs can't be edited." |
| Photo | Fits the space, with its edits. While a tool is on it has room around it (48 dp at the sides on phones, where Android's back swipe starts) | Swipe left or right pages, unless a tool is on. "This photo can't be shown." when it can't be read |
| Strip | 56 dp thumbnails, the one on screen with a `--primary` edge; "+" ("Add more photos") while there is room (10 on a task, 4 on a comment) | Tap shows that photo. "+" opens "Choose photos". No strip where one photo is wanted |
| "Add" / "Add {n}" | Primary button, always in view | Closes at once. "Preparing…" shows under the grid or above the comment field while the photos are made smaller, and each appears as soon as it is ready. A comment can be sent when all are |

Close, Back or Esc: "Discard changes?" / "Nothing will be added." / "Discard" · "Keep editing", only after an edit; else it just closes.

**Crop editor** (the same window): "Close" · "Crop" · "Undo" · "Done". Drag a corner, or inside the frame to move it. Below: "Rotate" (a quarter turn to the right), "Free", "Original", "Square"; and for each side "Left {n}%" with − and + ("Cut less on the left", "Cut more on the left") in steps of 5%, so nothing needs dragging. A side changed alone makes the shape Free. "Done" is one step for Undo; Close leaves the photo as it was. At least 10% of each side stays.

**Marks (KD-87 slice 3).** Everything but free drawing works by dragging, by buttons and by keys.

| Tool | Drag | Without dragging |
|---|---|---|
| Draw | Draws a line | None: Arrow and Box do the same job |
| Arrow, Box | From start to end | "Add arrow", "Add box": in the middle of the photo, each next one a little lower |
| Text | Move it once it is there | The tool opens the text box ("Text on the photo", up to 200 characters, Close, Done); it lands in the middle, upright, small enough to fit |
| Hide | A solid black block, from corner to corner | "Add block" |

- **Bar under the photo** while a tool is on or a mark is chosen: five colours (Red, Yellow, Blue, White, Black) and three widths (Thin, Medium, Thick line), then "Add …" or the actions. Text has no widths, Hide neither. The colour and width stay for the next mark. Both rows scroll sideways.
- **A chosen mark** has a dashed frame and round handles. Tap a mark to choose it, tap beside it to leave it. Actions: Delete · Edit text · Move left, up, down, right · Narrower, Wider, Less tall, Taller (box, block), Shorter, Longer, Turn arrow (an eighth), Smaller, Larger (text). Its middle stays on the photo.
- **Keys:** Tab reaches every mark, Enter chooses it, arrows move, Shift + arrows resize (an arrow: its tip), Delete removes it, Ctrl/Cmd+Z and Ctrl+Y. Without a chosen mark the arrows page. Delete leaves out the photo only when no tool is on.
- **Back or Esc:** the text box, then the chosen mark, then the tool, then the preview. The × closes at once (and asks after an edit).
- **Screen readers:** "Arrow, 1 of 3", "Text "Torn here", 2 of 3", "Block, 3 of 3", as buttons on the photo.
- Each change is one step for Undo. Marks lie on the photo: crop and rotate take them along, and a crop that is undone brings back what was cut off.
- Each mark has a thin edge of the opposite lightness, so it shows on any photo.
- **The file:** marks are drawn into the picture in its final size, before it is saved, so they are in the file, the thumbnail and the cover. Under a block nothing of the photo is left. If that fails: "{name} couldn't be prepared.", and nothing is uploaded.

testIDs: `media-preview.tool-{draw,arrow,box,text,hide}`, `mark-bar.*`, `mark-text.*`.

**Paste and drag on the web (KD-87 slice 2).** Photos open this preview, documents are added at once, a mix does both (the documents stay when the preview is closed).

| Where | Goes to | Who |
|---|---|---|
| Pasted in the comment field, dropped on the composer | The strip of the comment | Who may attach there; not while editing a comment or on a Linked task |
| Pasted in the notes | Attachments | As the Add tile |
| Pasted elsewhere on the task (title, or no text box has the focus), dropped anywhere else on it | Attachments; "Added to Attachments" is read out | As the Add tile |
| Everywhere else, under an open sheet or dialog, in a new task before it is written, an archived task | Nothing; the browser doesn't open the file | |

- While files are dragged over the window, both places show an edge and their words: "Drop to add to the task", "Drop to add to the comment". The one under the pointer has a solid `--primary` edge and a filled label, and its words are read out. Pictures of the page itself don't count.
- Without a mouse: paste, or the same buttons as before. Nothing can only be dragged.
- Text pastes as text, also when a picture of it comes with it (Word, Excel).
- Limits as everywhere: 10 MB, no videos, 4 files per comment ("Up to 4 files per comment."). At most 10 at once on a task: "Up to 10 files at a time.". A folder: "{name} can't be attached."

Keyboard (web): arrows page, Delete removes, Ctrl+Z and Ctrl+Y undo and redo; in the crop editor arrows move the frame and Shift+arrows resize it.

testIDs: `media-preview.*`, `crop-editor.*`, `task.attachments-drop`, `composer.attach-drop`.

#### 12.4.17 T25 Voice recorder, and voice notes (KD-87 slice 4)

Reasons and sizes: `../rfcs/KD-87-media-before-sending.md`. On phones it needs app version 0.8.0; before that, "Record voice note" is not there and a voice note is a file that opens in the phone's player.

Container: a sheet; on the web a dialog.

| State | Shows | Buttons |
|---|---|---|
| First use | "Karyavali uses the microphone only while you record a voice note." | "Continue" → the question of Android or the browser. Once allowed, later ones record at once |
| Refused | "Microphone is off" / "Turn on the microphone for Karyavali in Settings to record a voice note." | "Open Settings"; in a browser it says how to allow it there ("Blocked in this browser"). Back with it allowed: "Continue" starts it, never by itself |
| Recording | The word "Recording", the time, bars for the loudness, "Up to 5 minutes"; for the last 30 seconds "{n} seconds left" | "Delete" · "Pause" · "Stop" |
| Paused | The word "Paused", the time stands still | "Delete" · "Go on" · "Stop" |
| Interrupted | As Paused, with "Paused because you left the app or had a call. Nothing is lost." It never goes on by itself | as Paused |
| Ready | The player, "Only you can hear it until you add it." After 5 minutes it stops by itself: "It reached 5 minutes, so the recording stopped." | "Delete" · "Record again" · "Add" |
| Didn't work | One line: no microphone, in use by another app, not saved, or under half a second ("That was too short to keep.") | "Try again" |

- Nothing is uploaded before "Add". On a task the voice note is then added; on a comment it goes into the strip and can be sent without text.
- "Delete", "Record again", ×, Back, Esc and a tap beside the sheet pause first and ask: "Delete this recording?" / "It isn't added yet, so it will be gone." / "Delete" · "Keep". Closing the browser tab warns as well.
- A press in the first 600 ms of a step does nothing, so that a double tap on "Stop" is not also "Add".
- The screen stays on while recording and while playing: Android stops both once it goes dark.

**A voice note on the task and in a comment:** play or pause, "Your voice note" or "Voice note from Asha", a bar to tap or drag, "0:12 of 0:45", and on the task "⋯" with "Share", "Save to device" and "Delete" (not "Open": it plays here). Nothing plays by itself. Starting one pauses the other; leaving the task stops it. What is not uploaded yet plays from the device. Offline and not on the device: "Connect to the internet to play this voice note."

**Accessibility:** start, pause, going on and stop are read out, and the time is not, or it would talk into the recording. The bar is a slider: 5 seconds at a time with TalkBack or the arrow keys, Home and End, Space plays. Recording is shown by a word and the time, not only by red. A voice note has no captions; the comment's text can say what is in it.

testIDs: `voice.*`, `task.attachment-add-voice`, `composer.record`, `composer.attach-voice`.

### 12.5 T10 People picker (sheet)  M2a

Purpose: choose people. One component with two modes. @mentions do not use this sheet; they use the inline list in the composer (12.4.7).

| Mode | Entry points | Result |
|---|---|---|
| Assign | T3 Assignees row (also in the T2 draft) | Sets the task's assignees (adds and removes) |
| Add to project | J12 "Add"; J12 own-tasks row → "Make a Member" (skips the sheet) | Adds members with a role |

Container: large sheet (iOS detent large, Android full-height modal bottom sheet). Own navigation stack for P4. It is always at its full height, and the list takes everything between the search field and the bottom bar, also above the keyboard, so several people are visible while searching (KD-102). Add to project: while typing, the role choice and "Add" are hidden until someone is chosen.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading | "Cancel" (iOS) / "×" (Android) | Discards. With changes: "Discard changes?" · "Discard" · "Keep editing" (also on swipe-down) |
| Nav | Title | "People" | Heading |
| Nav | Trailing | "Done" (Assign) / "Add" (Add to project, disabled until someone is chosen) | Applies |
| Search | Field | "Search names or numbers" | Matches name and any part of the number. A full valid number that matches nobody adds a row "Add {number}" → P4 prefilled |
| Selected strip | Chips: avatar 24 + first name + "×" | — | Horizontal scroll. Tap "×" deselects. Hidden when empty |
| Priming card | Same strings and the same `Callout` as P3 (§15) | "See who's on Karyavali" … "Allow contacts" | When contacts access was never asked. Denied and Limited states as P3 |
| Section "You" | Your row | "You" | Assign mode only |
| Section "In this project" | Members and people with own tasks only, then those not on Karyavali yet (dashed) | Subtitle: role for Viewers ("Viewer"), "Own tasks only" (KD-103), "Not on Karyavali yet" for pending | Assign mode only. Personal project: section absent (except from outside, below) |
| Section "On Karyavali" | Contacts on Karyavali not in the project | Subtitle: number label when the contact has several numbers | — |
| Section "Not on Karyavali yet" | Dormant-capable contacts | Subtitle "Not on Karyavali yet" | One row per number |
| Footer row | "Add by phone number" | Person-plus icon | → P4 inside the sheet; the new person returns selected |
| Bottom bar (Assign, conditional) | Toggle row | "Add as a Member" / subtitle off: "{name} will see only their own tasks in {project}."; on: "{name} will see all tasks in {project}." (2+ people: "{n} people will see …") | Only for the Owner, only when someone who is not a member is being added to the task (not for people on it already), never in Personal. Off by default (owner ruling C1). Off or on, they are in the project from then on (KD-103) |
| Bottom bar (Add to project) | Segmented | "Member" · "Viewer" | Role for everyone chosen; default Member. One line under it: "Both see every task in {project}. Members can add and change tasks. Viewers can only look." (the first sentence is the privacy disclosure, as in the Assign toggle) |

Rows: 9.4 person row + trailing check circle (multi-select; filled `--primary` with a check when chosen). Contacts with no number: dimmed, "No phone number", not selectable. iOS: A–Z index scrubber when there are more than 30 contacts. Android: sticky letter headers instead.

Limits: up to 10 assignees per task (A22). Choosing an 11th shows "Up to 10 people can be assigned." under the strip.

**From outside the project (KD-77).** An assignee who is not in the project sees its people by name and photo only: no role and no number. Someone who has no name yet is left out, unless they are in the viewer's own contacts. In somebody's Personal project the section shows its owner. "Add as a Member" is not offered, and who else has own tasks only is not shown. Whoever is assigned gets that task and its subtasks, nothing else, and is in the project from then on (KD-103).

Behaviour on Done (Assign):
- Added people are assigned. Not-yet-members are in the project with own tasks only, unless "Add as a Member" is on.
- Removed people are unassigned (History records both).
- Dormant contacts are created through `ensureDormantPerson`; offline, F2's offline variant applies.
- From M2b: the first time the user assigns someone else, the notification priming card follows (F6).

| State | Shows |
|---|---|
| Loading contacts | Rows from device data at once; "On Karyavali" shows 3 skeleton rows and "Checking who's on Karyavali…" |
| No results | "No one matches "{q}"" + the "Add {number}" row when the text is a number |
| Offline | Lists from cache; card "You're offline. Showing people from the last check." Choosing dormant contacts still works (queued) |
| Matching failed | Row "Couldn't check who's on Karyavali." · "Try again" |

Accessibility: rows have role checkbox with checked state; label "Rajesh, not on Karyavali yet, not selected". The selected strip is announced as "Selected: Amit, Rajesh". Toggle row is a switch with its subtitle as hint. After Done, focus returns to the Assignees row.

testIDs: `people-picker.sheet`, `people-picker.cancel`, `people-picker.done`, `people-picker.search`, `people-picker.selected-{personKey}`, `people-picker.section-{you|project|on-app|not-on-app}`, `people-picker.row-{personKey}`, `people-picker.add-by-number`, `people-picker.add-number-row`, `people-picker.also-add-toggle`, `people-picker.role-{member|viewer}`, `people-picker.limit`, `people-picker.discard-confirm`, `people-picker.priming-card`, `people-picker.allow-contacts`. `personKey` is the personId when known, else the E.164 number (as `people.row-*`).

### 12.6 T11 Share on WhatsApp (sheet)  M2b

Purpose and flow: F5 and `features/whatsapp-share.md`. Entry: T3 nav bar "Share"; T3 invite banner (preselects dormant people); "Share on WhatsApp" with one task ticked (9.9a, which also has the sheet for several tasks).

Container: medium sheet, expands to large.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title | "Cancel" · "Share on WhatsApp" | — |
| Preview | Read-only card, `--muted` surface | The message for the first ticked person (WhatsApp bold shown as bold) | Updates when the ticks change. Max height 8 lines, then a "Show full message" expander |
| Section "SEND TO" | Rows: avatar, name, checkbox | Every assignee except you, ticked by default | People without a usable number: dimmed, "No phone number". Dormant: subtitle "Not on Karyavali yet · Gets the install link" |
| Row | "Send without choosing a person" | WhatsApp icon | Opens WhatsApp's chat picker with the generic message (no greeting) |
| Row | "Copy message" | Copy icon | Copies the generic message; inline "Copied" for 2 s |
| Bottom | Primary button | "Send to {n} people" / "Send to Amit" / disabled "Choose someone" when none ticked | Starts the sequence |

**Message per recipient.** The format in `whatsapp-share.md`, with the last line chosen per person:
- Member or assignee on Karyavali: "Open in Karyavali: {appLink}" (deep link to the task).
- Not on Karyavali yet: "Get Karyavali and sign in with this number to see it: {appLink}" (store link; no token, access comes from their number).

**Sequence** (F5 steps 3–5): WhatsApp opens per person. On return: "Next: Rajesh" with "Open WhatsApp" (primary) and "Skip", progress "1 of 2 sent". Done: "Shared with Amit and Rajesh" + success haptic; closes after 1.2 s, **except** when a screen reader is on, where it stays with a "Done" button (17.1, timing). History records only the people WhatsApp was opened for.

| State | Shows |
|---|---|
| No assignees other than you | Preview + primary "Choose a chat on WhatsApp" |
| WhatsApp not installed | Primary becomes "Share" (system share sheet, generic message). "Copy message" stays |
| Offline | Works (WhatsApp sends later); the History event syncs later |

Platform: iOS opens `https://wa.me/…` with `Linking`; Android the same, which goes to WhatsApp or WhatsApp Business when installed.

testIDs: `share.sheet`, `share.cancel`, `share.preview`, `share.preview-expand`, `share.row-{personId}`, `share.without-person`, `share.copy`, `share.copied`, `share.send`, `share.next`, `share.next-open`, `share.next-skip`, `share.progress`, `share.done`.

### 12.6.1 WhatsApp templates (F-4d ix, D11)

The message comes from a template. Templates and where they are used are personal (only you see them).

| Where | What |
|---|---|
| T11, under the preview | Row "Template · {name}" expands to a radio list (built-ins, then yours), a "Use for this task" switch (KD-10.14; a checkbox before) and "Edit templates" (closes T11, opens P15). Picking one changes only this share; the checkbox saves it for the task (unticking removes it). |
| P1 Settings, General | Row "WhatsApp templates" → P15 |
| P15 WhatsApp templates | "Default · Used when sharing" (picker; footnote explains task > status > project > default), "Built-in" (Detailed, Short, Reminder: open read-only), "Your templates" (open to edit; long-press "Make a copy" / "Delete" with an alert). The floating "+" "New template" (9.8, KD-30; gone at 20, the footnote says why). |
| P16 Template | Built-in: note "Built-in templates can't be changed…", message, preview, "Make a copy". New (also copies, named "{name} (copy)"): name, message, "Cancel" · "New template" · "Create" in the header (D14, §9.7a). Yours: name and message autosave (0.8 s after typing and on leaving a field), "Make a copy", "Delete template" (alert, D15). Under the message: counter (1,000 max), "Insert a field" chips that insert `{field}` at the cursor, a hint for unknown `{names}`. Preview uses the task last opened in T11, else an example task. |
| J5 Project settings | Section "WhatsApp template": "This project" and "Status: {name}" per status, each a picker with "Default ({name})" first. Shown to every member (it is your own choice). |

Built-ins: Detailed (the `whatsapp-share.md` format plus "Checklist: 2 of 5 done" and "Subtasks: Compare prices, Order it", KD-98), Short (bold title, id, link), Reminder ("Just a reminder about *{title}*", due, checklist, subtasks, link). A line whose fields are all empty is left out.

**Open subtasks (KD-98).** The field "Open subtasks" (`{subtasks}`) names the open subtasks directly under the task, in their order, on one line; a long list ends in "and 3 more". When they are not all on this device, sending and "Copy message" wait for the server, at most 5 seconds, not at all offline; if some are still missing the sheet says "Some subtasks couldn't be loaded, so they are not in the message." (testID `share.note`). Details: `../features/whatsapp-share.md`.

testIDs: `profile.share-templates-row`, `share-templates.screen|new|default-row|row-{id}|row-delete-{id}|limit|delete-confirm`, `share-template.screen|name-input|body-input|error|unknown|variable-{name}|preview|builtin-note|create|copy|delete`, `share-template-picker.default|option-{id}`, `project-settings.share-template-row|share-template-status-{statusId}`, `share.template-row|template-{id}|template-use-for-task|template-manage`.

### 12.7 T12 Add relation (sheet)  M2a

Entry: T3 "Add details" → "Relation"; Relations footer "+ Add relation". Owner and Members only.

Container: large sheet, keyboard up.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title | "Cancel" · "Add relation" | — |
| Type | Segmented | "Blocked by" · "Blocks" · "Relates to" | Default "Blocked by". At accessibility text sizes it becomes a vertical radio list so labels never truncate |
| Help line | Text, changes with the type | "This task can't be done until the one you pick is done." / "The task you pick can't be done until this one is done." / "Connected, with no order." | `footnote` muted |
| Search | Field, autofocus | "Search tasks or IDs" | On-device search (X1 rules) over tasks you can see: your projects and tasks assigned to you |
| Before typing | "RECENT" (last 5 opened tasks) and "IN THIS PROJECT" (open tasks, recently updated first) | 9.2 rows with a status-type icon instead of the circle | — |
| Results | 9.2 rows + project chip | Matched text bold | Tap adds and closes |

Unavailable rows (dimmed, not selectable, reason as subtitle): this task ("This task"); already related ("Already related"); would make a loop in Blocked by / Blocks ("{ID} already waits for this task").

After tap: light haptic, sheet closes, the new row in Relations highlights for 1 s, and the Blocked badge appears at once when a "Blocked by" target is open (optimistic; the server count follows).

| State | Shows |
|---|---|
| No results | "No tasks match "{q}"" |
| Offline | Works. The other task's side and the badge count settle after sync |

testIDs: `add-relation.sheet`, `add-relation.cancel`, `add-relation.type-{blocked-by|blocks|relates-to}`, `add-relation.search`, `add-relation.section-{recent|project|results}`, `add-relation.row-{taskId}`, `add-relation.empty`.

### 12.8 T13 Complete while blocked (alert)  M2a

Trigger: moving a task with `openBlockerCount > 0` into a Done status by any path (circle, swipe, status pill, Move to, drag), or the last assignee marking their part done in Everyone mode.

| Part | Content |
|---|---|
| Title | "Complete while blocked?" |
| Body, 1 blocker | "Buy router is blocked by Configure network (HOME-9, Doing)." |
| Body, 2+ | "Buy router is blocked by 2 open tasks: Configure network and Order cable." (3+: "Configure network, Order cable and 1 more.") |
| Body, blocker you can't see | "Buy router is blocked by a task you can't see." |
| Extra line, Everyone mode | "Rajesh hasn't marked their part done." (one alert, never two in a row) |
| Buttons | "Complete anyway" (iOS preferred action, not destructive) · "Cancel" |

Results: F3 steps 4–5. "Cancel" from a drag springs the card back; from the circle, the circle stays empty. "Complete anyway" records `openBlockerIds` (data model) and History "**You** moved this to **Done** while it was blocked by HOME-9". Warning haptic when the alert appears.

Platform: iOS UIAlertController; Android Material 3 dialog, buttons right-aligned, "Complete anyway" as the confirming text button.

testIDs: `complete-blocked.dialog`, `complete-blocked.confirm`, `complete-blocked.cancel`.

### 12.9 T14 Attachment viewer  M2b

Entry: any attachment tile (image or file), comment thumbnail, T3 cover. Opens at the attachment tapped.

Container: full-screen modal (iOS `fullScreenModal`, Android full-screen dialog), black background in both themes.

**Slideshow (KD-33).** The viewer pages through **all** the task's attachments in the grid's order (photos, PDFs and other files alike; comment attachments included, as in the grid), and "{n} of {m}" counts all of them. Before KD-33 it paged through photos only (swipe, and arrow keys on web) and file tiles went straight to the system preview.

| Region | Content | Behaviour |
|---|---|---|
| Top bar (over a photo fades after 3 s, tap the photo to toggle; over a file it stays) | "Close" (×) · "{n} of {m}" · ⋯ | ⋯: "Share", "Save to Photos" (iOS) / "Save to device" (Android) (photos), "Set as cover" / "Remove cover" (photos; Owner and Members), "Delete" (uploader or Owner, red) |
| Previous / Next arrows | 48 pt circles (black 60 %, white chevron) at the left and right edges, vertically centred; shown and hidden with the top bar; absent with one attachment | Page one back / forward. At the first / last attachment that arrow is dimmed (35 %) and does nothing. Labels "Previous attachment" / "Next attachment" |
| Photo | Fit to screen, at its final size from the first frame (see Loading) | Pinch to zoom up to 4×; double-tap zooms to 2× and back; swipe left/right pages; swipe down closes |
| PDF on the web (computers whose browser shows PDFs) | The browser's own PDF view, without its toolbar, between the top bar and the caption; clear of the arrows (72 at the sides) from 768 px wide, full width under them below that. The bars stay. White spinner until it shows | Wheel or trackpad scrolls, Ctrl+wheel zooms, text can be selected. Left / Right, Escape, × and the arrows work before and after a click in the PDF. ⋯ also has "Open" (downloads it). A link in the PDF opens where the browser puts it, which can be this tab |
| File (documents, anything without a photo thumbnail; PDFs on phones and touch browsers) | `--card` group (radius 16, max 360 wide) centred, 72 from the screen sides (clear of the arrows): file-type icon tile, name (wraps, not truncated), size, primary "Open" | "Open" downloads and opens the file as below (spinner on the button meanwhile). Still uploading / waiting / failed: that state ("Waiting to upload"…) replaces "Open". Swipe left/right pages; swipe down closes |
| Bottom caption | "{uploader} · {date}" and, for comment attachments, "In a comment" (tap → closes and scrolls to it) | — |

**Loading (KD-55).** A photo never changes size or place while it loads. Its box is worked out from the stored pixel size before anything is fetched; the 512 px thumbnail (usually on the device already, from the grid) fills that box, and the full file takes its place at the same size, with no animation. Attachments stored without a pixel size (GIFs added as files) are fitted to the screen, thumbnail and full file alike, so they do not jump either. The thumbnails of the next and previous photo are fetched straight away and their full files once the photo on screen has loaded, so paging shows them at once; PDFs and other files are never fetched ahead. While a PDF is on screen (web), the full photos next to it wait until it has loaded. If the full file can't be loaded (offline), the thumbnail stays at the same size.

Web: Left / Right arrow keys page, + / − and the wheel zoom a photo, moving the mouse brings the bars back. Focus and screen-reader order: Close, ⋯, Previous, the photo or file card (and its "Open"), Next, caption.

**PDF on the web (KD-33).** Shown in the browser's PDF view only on a device with a mouse or trackpad whose browser reports one. The file card stays for: phones and tablets, a PDF still uploading, one that can't be loaded (offline), one with a password, and a file that says it is a PDF but isn't. The keyboard stays with the viewer after a click in the PDF, so keys do not type into a PDF form; Tab goes into the PDF (arrows and Page Down then scroll it) and Tab again leaves it.

Files (documents, and PDFs outside the browser's PDF view): no in-app file viewer; the card's "Open" downloads the file to the app cache, then opens iOS Quick Look or the Android "Open with" chooser (web: the browser downloads it). No app can open it: "No app on this phone can open this file." · "Share" (a toast inside the viewer). Offline and not downloaded before: "Connect to the internet to open this file." under the card and on the tile.

Saving: iOS asks for add-only Photos access the first time; Android 10+ saves to Pictures/Karyavali without a permission. iOS access denied: alert "Photos access is off" / "Turn on Photos access for Karyavali in Settings to save." / "Open Settings" · "Cancel".

Deleted while open (by someone else): the viewer moves to the next photo, or closes if it was the last, and the grid no longer shows it. No alert.

Accessibility: image label "Photo, added by Amit on 3 Dec, 2 of 5"; file card label "invoice.pdf, 2.4 MB, added by Amit on 3 Dec, 3 of 5", also the name of the PDF's frame on the web. With a screen reader, the top bar and arrows stay visible (no auto-fade); the arrow buttons replace swiping. Zoom is available through the actions "Zoom in" / "Zoom out".

testIDs: `viewer.screen`, `viewer.close`, `viewer.counter`, `viewer.more`, `viewer.share`, `viewer.save`, `viewer.set-cover`, `viewer.delete`, `viewer.caption`, `viewer.previous`, `viewer.next`, `viewer.photo`, `viewer.file`, `viewer.open`, `viewer.pdf`, `viewer.menu-open`.

### 12.10 J12 Members  M2a

Purpose: who is in this project, and their roles. Entry: J3 facepile; J5 "Members" (F-5r: not in J3 ⋯). Not available on the Personal project. Push.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | "Members" | — |
| Floating | "+" (9.8, KD-30) | "Add people" | → T10 Add to project. Owner only |
| Section "MEMBERS · {n}" | Rows | You first, then Owner, Members, Viewers, Pending; A–Z within each | — |
| Row | Avatar · name · subtitle · trailing role | Subtitle: pending "Not on Karyavali yet". Trailing: "Owner", "Member", "Viewer", or "Pending" | Tap → row menu (below). No chevron on either platform: rows open a menu, not a screen (a chevron promises navigation). At accessibility text sizes the role moves under the name |
| Section "OWN TASKS ONLY · {n}" (KD-103) | Rows | Subtitle "{n} tasks", or "No tasks right now"; before it "Not on Karyavali yet" when they aren't. Someone who was removed or left and still has tasks comes last: "No longer in the project · {n} tasks" | Everyone in the project with own tasks only, seen by Owner, Members and Viewers. Shown when there is someone. Tap → menu |
| Section | "Transfer ownership" | — | Owner only, when another active member exists |
| Section "HISTORY" | Last 5 member events (16.3), then "Show all" | — | → J13 Member history (T8 layout, day groups, no filters) |
| Footer | Text | "Members can add and change tasks. Viewers can only look. People with own tasks only see just the tasks assigned to them and the subtasks." | — |

**Row menus**

| Viewer of the screen | Row | Menu |
|---|---|---|
| Owner | Member or Viewer | "Member" ✓ / "Viewer" (role, takes effect at once) · "Remove from project" (red) |
| Owner | Pending | Same, plus "Send invite" (system share sheet, 12.13) |
| Owner | Own-tasks row | "Make a Member", "Make a Viewer", "Show their tasks" (with tasks) · "Remove from project" (red; not for someone removed already) |
| Anyone else | Own-tasks row | "Show their tasks"; no menu without tasks |
| Anyone else | Other members | No menu |
| Anyone | Own row | No menu ("Leave project" is in J5 › Danger, F-5o) |

"Show their tasks" opens J3 List view filtered by that assignee (J4 People filter).

**Alerts**

| Action | Alert |
|---|---|
| Remove | "Remove Amit from Home setup?" / "Amit stays assigned to 3 tasks and can still see those." (no assignments: "Amit won't see its tasks anymore."; with own tasks only: "Amit won't see this project anymore.") / "Remove" (red) · "Remove and unassign" (red; only when they have assignments) · "Cancel" |
| Leave (Member, Viewer) | "Leave Home setup?" / "You'll stop seeing its tasks, except ones assigned to you." / "Leave" (red) · "Cancel". Then J3 and J12 pop to Projects |
| Leave (Owner, others exist) | "Choose a new owner first" / "Home setup needs an owner. Transfer ownership, then leave." / "Transfer ownership" · "Cancel" |
| Leave (Owner, alone) | "You're the last member" / "Add another member to Home setup before you leave." / "Add member" (opens J12 with Add people) · "Cancel". Archive project stays a separate J5 Danger row (F-7b) |
| Transfer | "Transfer ownership" pushes a single-choice list of active members ("Choose the new owner"; pending people are not listed). Choosing → "Make Amit the owner?" / "Amit will manage members and settings. You'll become a Member." / "Make owner" · "Cancel" |

Transfer needs a connection (server callable, so two owners can never race): offline shows "Connect to the internet to transfer ownership." Role changes, removal, adding and leaving work offline and queue like any write; the affected row shows a clock until saved.

| State | Shows |
|---|---|
| Loading | 4 skeleton rows |
| Only you | Members section with your row; a hint row "Add people to share this project." with "Add people" (Owner), in place of the floating "+" (9.8) |
| Offline | Cached list; subtitle offline line not shown (not a tab root); pending rows show the clock |
| Rejected write | Inline row under the affected person: "Couldn't save this change." · "Try again" |
| Removed while open | 9.6 unavailable project state |

Platform: inset rounded group on both platforms (O1, §15) with trailing role in `--muted-foreground`. Row menu: UIMenu from the row on iOS, a dropdown anchored to the row on Android.

Accessibility: row label "Amit, Member" / "Rajesh, not on Karyavali yet, Pending". Rows with a menu have the hint "Double-tap for options". Section headers are headings.

testIDs: `members.screen`, `members.add`, `members.section-{members|task-only|history}`, `members.row-{personId}`, `members.role-{personId}`, `members.menu`, `members.menu-role-{member|viewer}`, `members.menu-remove`, `members.menu-send-invite`, `members.menu-add-member`, `members.menu-add-viewer`, `members.menu-show-tasks`, `members.menu-leave`, `members.remove-confirm`, `members.remove-unassign`, `members.leave`, `members.leave-confirm`, `members.transfer`, `members.transfer-row-{personId}`, `members.transfer-confirm`, `members.transfer-offline`, `members.history-show-all`, `members.pending-{personId}`, `members.error-{personId}`. J13: `member-history.screen`, `member-history.entry-{key}`.

### 12.11 P7 Notifications  M2b

Purpose: choose which updates send a push. Entry: P1 "Notifications". Push. Settings are per account (synced to all your phones).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Card (conditional) | Permission card | Never asked: "Get notified" / "Hear about assignments, mentions and replies." / "Turn on notifications". Denied: "Notifications are off" / "Turn them on in Settings to hear about assignments and mentions." / "Open Settings" | Top of the screen. Hidden when allowed |
| Section "PUSH NOTIFICATIONS" | Switch | "Assignments" / "When someone assigns you a task or adds you to a project" | Default on |
| | Switch | "Mentions and replies" / "When someone @mentions you or replies to your comment" | Default on |
| | Switch | "Comments" / "New comments on tasks you're assigned to, created or commented on" | Default on |
| | Switch | "Status changes" / "When tasks you're assigned to, created or commented on move to another status" | Default on. (Each subtitle stands alone: screen readers read rows one at a time) |
| | Switch | "Due date reminders" / "And when someone nudges you about a task" (KD-39) | Default on |
| Section "REMINDERS" | Row | "Remind me" · value | Menu: "At due time", "1 hour before", "1 day before". Default "At due time". Hidden when reminders are off |
| Reminders footnote | Text | "Tasks without a time are reminded at 9:00 on the due date (the day before with "1 day before")." | Time in the device's 12/24-hour format ("9:00 AM") |
| Android only | Row | "More settings" | Opens the system notification settings for Karyavali (channels: sound, vibration, lock screen) |
| Footer | Text | "Everything still shows up in your Inbox." | — |

Switches stay usable when the system permission is off (the choice is kept for when it is turned on). Changes save at once; offline they save on the phone and sync.

Who gets what is fixed by decision #7 (16.3, recipients); there are no per-project or per-task settings (I3 OUT; challenge C3 rejected). "Daily summary" arrives in M3 and is not shown before.

Accessibility: each row is a switch with label and the subtitle as hint. The permission card's button is the first focus after the title.

testIDs: `notifications.screen`, `notifications.permission-card`, `notifications.turn-on`, `notifications.open-settings`, `notifications.toggle-{assignments|mentions|comments|status|reminders}`, `notifications.remind-me`, `notifications.remind-{at-time|1h|1d}`, `notifications.more-settings`. P1 row: `profile.notifications-row`.

### 12.12 P8 Number changed (sheet)  M2b

Flow, trigger and strings: F9. Medium sheet, not swipe-dismissable (iOS `isModalInPresentation`, Android `cancelable=false`; system back = "Decide later").

| Region | Control | Label / content |
|---|---|---|
| Title | Text | "Rajesh has a new number" |
| Numbers | Text | "+91 98765 43210 → +91 91234 56789" (screen reader: "Old number plus 91 98765 43210. New number plus 91 91234 56789.") |
| Question | Text | "What should happen to tasks you created that are assigned to the old number?" |
| Option 1 (selected) | Radio card | "Keep as is" / "Past tasks stay with the old number. New tasks use the new number." |
| Option 2 | Radio card | "Move my tasks to the new number" / "{open} open and {done} done tasks will move to the new number." (+ "Rajesh is on Karyavali with this number." when true) |
| Bottom | Primary / text | "Confirm" · "Decide later" |

States: "Moving 13 tasks…" (button spinner, sheet locked) → success line "Moved 13 tasks to Rajesh's new number." then closes after 1.2 s (stays with "Done" when a screen reader is on). Offline: closes with "Will finish when you're online."; the Inbox item stays until done. Failure: "Couldn't move the tasks. Try again." with the button re-enabled. Several changed contacts: one sheet per person, in a row, with "1 of 2" under the title.

testIDs: `number-changed.sheet`, `number-changed.option-keep`, `number-changed.option-move`, `number-changed.confirm`, `number-changed.later`, `number-changed.progress`, `number-changed.result`, `number-changed.step`.

### 12.13 Invites and a dormant person's first sign-in  M2a (welcome card and Inbox parts M2b)

**Invite messages** (decisions-log 2026-12-05: system share sheet, sent from the user's phone, no server SMS). The text is prefilled; the user picks the app and the chat. `{appLink}` is the store landing link (A29); it carries no token, because access comes from the phone number.

| Where | Message |
|---|---|
| J12 Pending row → "Send invite" | I've added you to "{project}" on Karyavali, where we keep our shared tasks. Get the app and sign in with this number to see it: {appLink} |
| T3 invite banner when WhatsApp is not installed | I've assigned you "{task title}" on Karyavali. Get the app and sign in with this number to see it: {appLink} |
| P3 "Not on Karyavali yet" row → "Invite" | I'm using Karyavali to plan tasks with people in my contacts. Get it here: {appLink} |

No greeting (contact names like "Plumber Rajesh" read badly in a greeting; T11 keeps its own greeting rule). Nothing is logged in History for share-sheet invites, because the app can't know whether they were sent (A30).

**First sign-in of a dormant person.** Onboarding is unchanged (O1 → O2 → O4 → O5): `beforeUserCreated` activates the existing record, so memberships and assignments are already theirs. After "Done" on O5:

1. The Personal project is created as for anyone (F1 step 6).
2. **My Tasks** opens with their assigned tasks in the usual sections (not the first-run empty state).
3. **From M2b** (it is built from Inbox items, E31), at the top of My Tasks a one-time **welcome card** (not a screen). In M2a there is no card: steps 1, 2 and 4 are the whole experience, and each task's History shows who assigned it.
   - A `Callout` (§15): people icon · title: one person "Karan shared work with you" / several "{n} people shared work with you".
   - Up to 3 lines, newest first: "Karan added you to Home setup" · "Amit assigned you Buy router" · "Karan mentioned you on Fix tap". More: "and {n} more in your Inbox".
   - Buttons: "Open Inbox" · "Got it", both text buttons (KD-10.10). Either dismisses it for good.
   - Names use L2. Contacts aren't loaded yet on a fresh install, so profile names show until contacts are allowed.
4. **Projects** lists the projects they were added to (now active) next to Personal.
5. (M2b) **Inbox** holds every item created while they were dormant, unread, with the badge. None of these were pushed (they had no device), and no catch-up push is sent.
6. (M2b) The notification priming card appears the first time they open the Inbox (F6 rule: first time an item reaches the Inbox).
7. (M2b) The people who added or assigned them get "**Rajesh** joined Karyavali and can now see **Buy router**" (or "…and joined **Home setup**"). In both parts, their dashed rings become normal avatars everywhere.

There is no accept or decline step: being added makes you a member (decision #5); "Leave project" and "Unassign me" undo it (A31).

testIDs: `welcome-card.card`, `welcome-card.title`, `welcome-card.line-{index}`, `welcome-card.open-inbox`, `welcome-card.dismiss`; `people.invite-{personKey}` on P3 rows.

### 12.14 Saved filters (J3, J4, My Tasks)  M2b

Saved filters are personal (`people/{pid}/savedFilters`) and belong to one place: a project, My Tasks (A32), or the Projects list (saved views, F-5k). Max 10 per place. Each has an `order` in its place (D12/D13); ones saved before have none and come first, oldest first.

**Saving**
- J4 footer gets a text button "Save filter" (enabled when any filter, sort or group differs from the default).
- My Tasks: Filter sheet footer "Save filter" (F-4b; was View options → "Save current view").
- Both open a text-input dialog: title "Save filter", field placeholder "Name", prefilled with a summary such as "High priority · Mine", buttons "Save" · "Cancel". iOS: UIAlertController with a text field. Android: Material 3 dialog with an outlined field. Duplicate name: "You already have a filter called "{name}"."

**Using**

| Place | Where saved filters show | Behaviour |
|---|---|---|
| J3 | Top of the Filter sheet, section "Saved filters" (a filled group, 9.9): one row each, bookmark icon + name, in `--primary` with a check when on; "Move up", "Move down", ⋯ beside it (under it at large text) | Tap applies it (replaces the current filters, sort and group) and selects it; tap the selected one again to clear it (back to the default view, F-5e). Changing any filter afterwards deselects it. Move up / Move down change the order (no drag, F-5d) |
| My Tasks | Top of the Filter sheet, as J3 (F-4b) | Same as J3 |

Manage: a saved row's ⋯: "Rename", "Update with current filters", "Delete" (alert "Delete "{name}"?" / "Delete" · "Cancel", D15).

**J4 additions in M2**

| Section | Controls |
|---|---|
| People | "Assignee" (people chips + "Add" → T10 in a single-list variant of project people and task-only assignees), "Creator" (same), quick toggle "Mine" |
| More | Switch "Blocked only" |
| Footer | "Save filter" |

**My Tasks filter.** View options gets "Filter…", which opens J4 in a My Tasks variant: Projects (multi-select of projects that have your tasks), Priority, Due, "Blocked only". No Tags (tags are per project) and no Group by (My Tasks has its own grouping).

testIDs: `filters.save`, `filters.people-assignee`, `filters.people-creator`, `filters.mine`, `filters.blocked-only`, `filters.project-{projectId}`, `save-filter.dialog`, `save-filter.name-input`, `save-filter.save`, `save-filter.cancel`, `save-filter.error`, `saved-filter.item-{filterId}` (9.9), `saved-filter.rename`, `saved-filter.update`, `saved-filter.delete`, `saved-filter.delete-confirm`.

### 12.15 Other M2 changes to M0/M1 screens

| Screen | Change | Part |
|---|---|---|
| 9.1 Card / 9.2 Row | Facepile trailing; Blocked badge; ring "1/3" in Everyone mode; cover (cards). Screen reader label adds "Assigned to Amit and Rajesh" and "1 of 3 done" | M2a / M2b |
| T1 My Tasks | Includes task-only tasks. New collapsed section "Waiting on others · {n}" (Everyone tasks where your part is done) above Completed, rows show the ring. View options: "Blocked only" under Show; "Filter…"; "Saved filters"; "Save current view". Dormant welcome card (12.13) | M2a / M2b |
| J1 Projects | Projects shared with you appear in the list. Shared projects show a facepile trailing (max 3). Long-press menu adds "Members" (shared projects) and "Leave project" (non-owners) | M2a |
| J3 Project screen | Facepile (max 3, + "+n") in the nav bar before ⋯ (F-5f), when the project has 2+ members; label "Members, 4 people"; tap → J12. Members is in J5, not ⋯ (F-5r). Assignee "Me" in J4 when the project has 2+ people (members or task-only assignees; was the "Mine" chip, F-5h). Saved filters (12.14) | M2a / M2b |
| J4 | People, "Blocked only", "Save filter" (12.14) | M2a / M2b |
| J5 Project settings | Section "People": "Members ({n})" → J12; "Default completion" menu "Anyone completes" / "Everyone completes" with footnote "Applies to new tasks. Each task can change it." (Owner only); "Default assignee" menu (J5a, KD-41, Owner only). Hidden on Personal | M2a |
| T2 New task | The T3 Assignees row works in the draft (T10 Assign mode); picks are applied when the task is written | M2a |
| T8 Full history | Filters "Comments" and "People" go live (M1 list already names them); "People" covers assignee, completion, membership and number events | M2a |
| X1 Search | See below | M2b |
| P1 | "Notifications" row → P7, value "On" / "Off" (system permission) | M2b |
| P3 People | "Invite" text button on "Not on Karyavali yet" rows (system share sheet, 12.13). Sentence "None of your contacts…" gets its M2 ending | M2a |
| Members and Viewers in a shared project | J3 Board: column ⋯ shows only "Archive all done tasks" (Done columns, Members); no ghost "+ Add status"; no reorder of statuses. J5: details as read-only values, "Members" row, "Archived tasks", "Deleted tasks" (Members restore, Viewers read-only; KD-58); Statuses, Tags, Default completion, Default assignee and Archive project hidden; footnote "Only the owner can change project settings." T7 Tag picker (Members): same as the Owner, including the "Create" row (E40); renaming and deleting tags stays in J8 (Owner only). Viewers never reach T7 | M2a |

**X1 Search in M2.** Global search covers: every project you belong to, and tasks assigned to you in projects you are not a member of (task-only). Both are on-device, from the cached My Tasks and project listeners (m2-plan decision on search scaling).
- Task-only results show the project chip with the small person icon; tapping opens T3 (task-only view). They never appear in the "PROJECTS" section.
- Matching adds assignee names (L2 as you see them) to title, description, tags, ID and project name. Comments are not searched (not cached).
- "Go to {ID}" also works for task-only tasks.
- The "Searching {n} tasks on this phone." footnote shows while shared projects are still loading their first sync.
- Empty-state body changes to "Find tasks and projects, including tasks shared with you."

testIDs: `search.task-only-chip-{taskId}`; J3 `project.facepile`, `filters.assignee-{myPid}` ("Me"); J1 `projects.facepile-{projectId}`; T1 `my-tasks.section-waiting`; J5 `project-settings.members-row`, `project-settings.default-completion`.

### 12.16 Push notifications  M2b

| Aspect | Spec |
|---|---|
| Content | Title and body per 16.3. Comment excerpts: first 100 characters, markdown syntax stripped (KD-29: "## Done" → "Done", "**x**" → "x", "- item" → "item"), mentions as "@Name" with the sender's profile name (the server can't know the recipient's contact names) |
| Grouping | iOS `threadIdentifier` = task id, summary "{n} more updates on {task}". Android: one group per task with a summary notification |
| Android channels | "Assignments", "Mentions and replies", "Comments", "Status changes", "Reminders" (match the P7 switches; turning a P7 switch off stops the server sending, the channel remains for system control) |
| Icon and colour | Android: monochrome small icon, brand primary accent |
| Foreground | No banner; Inbox badge increments; light haptic (F6). iOS presentation options: badge only |
| Tap | Opens the app on the Inbox tab with the target pushed (12.3 tap rules) and marks that Inbox row read. Cold start: shell → Inbox → target, with the T3 skeleton while loading |
| Lock screen | Follows the system preview setting (iOS "Show Previews", Android "Sensitive content") |
| Actions | None in v1 (no inline reply) (A33) |
| Dedup | One push per person per event. When one event qualifies several ways, the strongest wins: mention > reply > assignment > comment > status. A move into a Done status sends "Completed", never also "Status moved" |
| Collapse (overload guard) | Status and Completed pushes for the same task replace each other on the device instead of stacking: iOS `apns-collapse-id` = `status-{taskId}`, Android notification tag = `status-{taskId}`. Dragging a card To do → Doing → Done leaves one notification showing the latest move. Inbox grouping (12.3) does the same in the list. Recipients are unchanged (decision #7) |
| Never pushed | Reactions; relations; attachments added outside a comment; role changes; removal; unassignment; someone leaving; part done in Everyone mode. These either go to the Inbox only or nowhere (16.3) |
| Badge | iOS app badge = all unread Inbox items, counted by the server and sent in the payload. In the app it is then the number on the tab (12.2) |

### 12.17 P18 Update ready (sheet)  KD-67

Over-the-air updates stay silent: downloaded at start, used the next time the app is opened. Only an update marked **critical** (`process/play-store.md`, Release track) asks. Android app only.

```
  Update ready
  This update fixes an important problem. Restarting takes a few seconds.

  [ Restart now ]
      Later
```

| Aspect | Spec |
|---|---|
| Which updates | The downloaded update's `extra.criticalUpdate` is higher than the running one's. So a normal update that follows a missed critical one asks too |
| Looking for one | At app start (3 seconds after the first screen, so it never slows it) and on each return from the background, at most every 15 minutes. The sheet comes only after the whole download, so the restart is quick and works offline. A failed check or download shows nothing; the next check tries again |
| Restart now | Restarts the app on the update. Never without this tap |
| Later | Also the scrim and Android's Back. The sheet comes back when the app returns from the background an hour or more after it, until the update is used. Closing and opening the app uses it as well |
| Waits while | A text box has the focus or the keyboard is up; a sheet, menu or dialog is open; a form is open (new project, new task before its first title, edit rule, own WhatsApp template, import, add by phone number, edit profile, delete account), also one left open in another tab; files are picked but not sent, or a comment is being answered or edited; a card is dragged; an export is prepared; an attachment uploads. It shows about two seconds after the last of these ends |
| Never | On sign-in and first-time setup, when signed out, on the web |
| Preview | Dev app only: any page opened with `?preview=update-ready` shows the sheet without an update, for the screen tour and the accessibility check. Its buttons only close it |

---

## 12A. M3 screen specs

Milestone M3, "Connect and see" (`product/milestones.md`). Same format as section 12: purpose, entry points, regions top to bottom, states, interactions, platform notes, strings, accessibility and testIDs. Strings in quotes are final; they are also collected in 16.2 and 16.3.

**M3 rule.** Nothing in this section exists before M3, and every feature extends a place that already exists (section 13). No disabled or "coming soon" controls before then. The five T3 ⋯ and "Add details" items, the "More" segment, the "Repeat" row, the "Groups" row and the "Daily summary" section simply appear in M3.

**Words.** "Linked task" is the card in your project that shows a task from another project; the task it shows is "the original". "Clones" and "Cloned by" are Relations. Never say "link", "mirror" or "source" on screen (glossary watch-outs).

testIDs follow `apps/mobile/src/constants/test-ids.ts` (`<screen>.<element>`, kebab-case, dynamic ids slugged). Existing ids keep their meaning: a Linked task card is still `board.card-{taskId}`, a clone relation row is still `task.relation-{relationId}`.

### 12A.1 Who can do what in M3

Extends the 12.1 table. "Target" is the project a task is added, moved or copied into.

| Action | Owner | Member | Viewer | Assignee only (not a member) |
|---|---|---|---|---|
| Add this task to another project (Linked task) | Yes, into projects where they are Owner or Member | Same | Same: allowed from a project they only view, into a project where they are Owner or Member | Same. This is the core case: a task someone assigned you appears on your own board |
| Add a task from another project into this one (J3 ⋯) | Yes | Yes | No | Not a member |
| Move a Linked task between statuses, archive it, remove it | Yes | Yes | No | Linked tasks can't be assigned |
| Comment on a Linked task | Yes | Yes | Read only | — |
| Move to project | Yes, when Owner or Member of the target too | Same | No | No |
| Make a copy | Yes, into a project where they are Owner or Member | Same | Same | Same |
| Log time spent | Yes | Yes | Only on tasks assigned to them | Yes |
| Edit or delete a time entry | Own entries | Own entries | Own entries | Own entries |
| Set, change or stop a repeat | Yes | Yes | No | No |
| Switch views (Table, Calendar, Swimlanes) | Yes | Yes | Yes, read-only (no cell edits, no drag) | Not a member |
| Groups | Personal to each person; anyone can make them | | | |

### 12A.2 Linked task: the rules

Purpose: "one person's task appears on another's board without cloning" (M3 exit). This settles the two open questions in `process/open-questions.md` ("Linked-mirror semantics" and "Audit trail for linked mirrors") within the logged decisions (#1 category sync; open 1 privacy; the 2026-11-29 data-model entries). Each call is recorded in section 19 (A43–A53).

| Topic | Rule |
|---|---|
| What the Linked task shows | The original's title, its status name and type, its due date (with time when set), its short ID, and its project's name and colour. Nothing else: no notes, priority, tags, assignees, subtasks, checklist, comments, attachments or time spent (decisions-log open 1: "title, status and due date"; A43) |
| Who sees it | Everyone who can see the project it was added to, Viewers included. Never task-only people of that project (a Linked task can't be assigned) |
| Where it sits | In a status of your project that has the same type as the original's status (category sync, decision #1). If your project has no status of that type (no In progress status), it sits in the first Not started status (A44) |
| When the original changes | Title, status name and due date update live. When the original's status **type** changes, the Linked task moves to the first status of the new type in your project. A move within the same type (Doing → Review) does not move it |
| Who changes what | Nobody changes the shared values here: only the original's own project can. Owner and Members of your project: move it between allowed statuses, reorder it, archive it, remove it, comment. Viewers: read it and its comments. Pin is personal, as everywhere |
| Comments | A separate thread on the Linked task, seen only in your project. Never copied to the original, and the original's comments are never shown here |
| "Open original" | Shown to anyone who can see the original (member of its project, or assigned to it). Opens the original's T3 |
| How long it stays up to date | As long as **the person who added it** can see the original (A46). Whether that person stays in your project does not matter |
| Original archived (or its project archived) | Stays up to date; card and T3 say "Archived in {project}" (A50) |
| Original deleted | Stops updating ("frozen"): last values kept, card greyed, "No longer updated". Updates again if the original is restored |
| The adder loses access (removed, unassigned, left the project) | Stops updating, as above. Updates again if they regain access |
| While stopped | Can sit in any status (nothing to follow), comments still work, "Remove from {project}" is offered in the header note |
| Original moved to another project | Follows it (12A.7) and stays up to date if the adder can see it there (A51) |
| Original repeats | When the original is completed and the next one is created, the Linked task follows the next one (12A.14; A51) |
| Linked task of a Linked task | Not possible. Picking a Linked task in T17 uses its original when you can see it; otherwise the row is dimmed "You can't see the original" |
| Duplicates | One Linked task per original per project ("Already here"). Never into the original's own project (not listed) |
| Personal project | Allowed. No privacy warning there: only you see it |
| My Tasks | Never listed (the original is, when it's yours). No due reminders or daily summary for Linked tasks (A52) |
| Search (X1) | A Linked task appears only when you can't see its original; otherwise the original appears. Inside J3, the project search finds Linked tasks by title |
| Filters and chips (J3, J4) | Due filters use the shared due date. Priority counts as "No priority". Tag, Assignee, Creator, "Mine" and "Blocked only" never match a Linked task |
| History on the original | "**Karan** added this to another project" / "…removed this from another project". The other project is never named, in either direction (A48). The original's T3 footer shows "Also shown in {n} other projects" (count only, A53) |
| History on the Linked task | Its own events only: added, moves (yours and the ones that follow the original), comments, stopped and resumed updating, followed the next repeat. Full History of the original: "Open original" |
| Notifications | Comments on the Linked task notify within your project: the person who added it, people who commented on it, and @mentioned people who can see it. Status moves and completion of the original notify the person who added each up-to-date Linked task (decision #7, read as in A49). Nothing reaches the original's people from a Linked task. Stopping updating sends the adder an Inbox row |
| Offline | Adding works offline, with the values on your phone. Access is checked on sync; if refused, the card shows the sync-failed state and T3 says "Couldn't add this Linked task. You can't see the original anymore." with "Dismiss" (removes it) |

### 12A.3 T15 Project picker (sheet)

Purpose: choose another project, to add a Linked task or to move the task. One sheet, two modes.

| Mode | Entry | Result |
|---|---|---|
| Add to another project | T3 ⋯ → "Show in another project" | Adds a Linked task to each project you tick |
| Move to project | T3 ⋯ → "Move to project" | Opens T19 for the project you tap |

For several ticked tasks see 9.9a: Move mode in the plural, and for "Show in another project" the same list with the title "Show in another project", the help line "They show there and stay up to date. Only their own project can change them." and the footnote in the plural. Their own project is left out when they all have the same one (KD-63).

"Show in another project" is shown when you can see the task and are Owner or Member of at least one other unarchived project (Personal counts). "Move to project" is shown to the Owner and Members of the task's project. Neither appears on a Linked task, an archived or deleted task, or a task in an archived project.

Container: medium sheet, expands to large on scroll (iOS detents; Android modal bottom sheet).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading | Move mode: "Cancel" (iOS) / "×" (Android). Add mode: none on iOS; "×" on Android | Closes. Add mode has no "Cancel" because each tick adds at once; a "Cancel" that keeps what you ticked would mislead |
| Nav | Title | "Add to another project" / "Move to project" | Heading |
| Nav | Trailing (Add mode) | "Done" | Closes (as do swipe down and Android back) |
| Context line | Text, `footnote` muted | "{task title} · {ID}" | What you are acting on |
| Help line (Add) | Text, `footnote` muted | "It shows there and stays up to date. Only its own project can change it." | Tells Add apart from "Make a copy" (same sentence as T17) |
| Search | Field | "Search projects" | Only when you have more than 8 eligible projects |
| List | Project rows | J1 order: pinned first, then recent activity | — |
| Row | 32 pt project icon · name · subtitle · trailing | Subtitle: "Only you" or "{n} people" (members) | See row states |
| Footnote (Add) | Text | "Everyone in the project you pick sees this task's title, status, due date and project name." | Under the list. Matches what T18 discloses (A43) |
| Footnote (Move) | Text | "Comments, History, attachments and time spent move with it." | Under the list |

Row states:

| State | Add mode | Move mode |
|---|---|---|
| Eligible (Owner or Member, unarchived) | Empty check circle | Chevron (iOS) / none (Android) |
| Ticked in this sheet | Filled check, subtitle "Added" | — |
| Already had this task before the sheet opened | Dimmed, filled check, "Already here", not tappable | — |
| You only view that project | Dimmed, "You can view this project", not tappable | Same |
| The task's own project | Not listed | First row, checked, "This task is here now", not tappable (KD-2) |

Interactions (Add mode):
- Tap an eligible row: if this is your first Linked task into a project with other people, T18 opens first. Then the row ticks, light haptic, announcement "Added to Home setup". The Linked task goes to the first status of the original's type in that project.
- Tap a row ticked in this sheet: removes it again (announcement "Removed from Home setup"). This is the only undo, and it lasts while the sheet is open (A67). No toast.
- Several projects can be ticked in one visit. "Done" (or "×", swipe down, back) closes.

Interactions (Move mode): tap a row → T19. Offline: the tapped row shows an inline line "Connect to the internet to move this task." and nothing else happens.

| State | Shows |
|---|---|
| Loading | Rows from cache at once (projects are always cached); placeholder rows until the first answer, never the empty state (KD-2) |
| Move mode, no eligible project | Under the task's own project, the empty state: "No other projects" / "Make another project to move tasks into it." No button |
| Offline (Add) | Works; the new card shows "Pending" |
| Offline (Move) | Inline line on the tapped row (above) |

Accessibility: Add-mode rows are checkboxes with state: "Home setup, 4 people, not selected" / "…, added" / "Work, already here, dimmed". Move-mode rows are buttons. After closing, focus returns to the ⋯ button.

testIDs: `project-picker.sheet`, `project-picker.cancel`, `project-picker.done`, `project-picker.search`, `project-picker.row-{projectId}`, `project-picker.added-{projectId}`, `project-picker.offline`, `project-picker.empty`, `project-picker.current`, `project-picker.loading`. T3 menu: `task.menu-add-to-project`, `task.menu-move`.

### 12A.4 T18 Linked task privacy warning (alert)

Trigger: the first time you add a Linked task (from T15 or T17) into a project that has other people (2 or more members, pending included). Shown **once per account**, never again in any project (decisions-log open 1, "one-time warning"; A45). Never for the Personal project.

| Part | Content |
|---|---|
| Title | "Show this task in {project}?" (never "Share": that word means WhatsApp, glossary watch-outs) |
| Body | "Everyone in {project} will see this task's title, status and due date, and the name of its project. Its notes, comments and people stay private." |
| Buttons | "Add" (preferred, not destructive) · "Cancel" |

For several tasks at once (KD-63): "Show these tasks in {project}?" and "Everyone in {project} will see these tasks' titles, status and due dates, and the names of their projects. Their notes, comments and people stay private." Seen once in either form, it is not shown again.

"Cancel" adds nothing and the warning will show again next time. "Add" adds the task and records that the warning was seen.

Platform: iOS UIAlertController; Android Material 3 dialog.

testIDs: `linked-warning.dialog`, `linked-warning.add`, `linked-warning.cancel`.

### 12A.5 T17 Task picker: "Add a task from another project"

Purpose: bring a task you can see elsewhere onto this project's view. Entry: J3 ⋯ → "Add a task from another project" (Owner and Members; not on archived projects).

Container: large sheet; the search field is focused and the keyboard is up.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title / trailing | iOS: none · "Add a task" · "Done". Android: "×" · "Add a task" · "Done" | No "Cancel": each tick adds at once (as T15 Add mode) |
| Help line | Text, `footnote` muted | "It shows here and stays up to date. Only its own project can change it." | — |
| Footnote | Text, `footnote` muted, under the results | "Everyone in {project} sees its title, status, due date and project name." | Only when this project has other people. T18 shows once per account, so this line keeps the disclosure in view every time |
| Search | Field | "Search tasks or IDs" | X1 rules, over tasks you can see in other projects (member projects and task-only tasks). Tasks in this project and archived tasks are excluded |
| Before typing | Section "ASSIGNED TO YOU" | Your open tasks from other projects, overdue and due first, then by priority (max 20) | — |
| Before typing | Section "RECENT" | The last 5 tasks from other projects that you opened | — |
| Results | Section "TASKS" | 9.2 rows with project chip; a status-type icon replaces the circle; matched text bold | — |

Rows: tap → T18 when it applies, then the row ticks "Added" (light haptic, announcement). Tap again → removed. Dimmed rows with reason: "Already here"; "You can't see the original" (a Linked task whose original you can't see). Done tasks are allowed.

After "Done": the new cards appear in this project with the new-card highlight (14.3), in the first status of each original's type.

| State | Shows |
|---|---|
| Nothing to suggest before typing | "Search for a task in your other projects." |
| No results | "No tasks match "{q}"" |
| Offline | Works (on-device search); new cards show "Pending" |

Accessibility: rows are checkboxes ("Buy router, Work, Review, not selected"). Result count is announced after typing settles ("4 tasks").

testIDs: `task-picker.sheet`, `task-picker.cancel`, `task-picker.done`, `task-picker.search`, `task-picker.section-{assigned|recent|results}`, `task-picker.row-{taskId}`, `task-picker.added-{taskId}`, `task-picker.empty`. J3 menu: `project.menu-add-linked`.

### 12A.6 Linked task on cards, rows and in T3

**Card (9.1)**

| Region | Linked task |
|---|---|
| Cover, facepile, priority, tags, Blocked badge, progress | None (not shared) |
| Title | Original's title |
| Meta row | Layers icon + "{project} · {original status}" (e.g. "Work · Review") · due date. Archived original: "Archived in {project}" |
| Stopped updating | 60% opacity; meta row: layers icon + "No longer updated" |

Drag: a Linked task can be dropped only in statuses of the original's type. While it is lifted, other columns dim to 40% and show "Follows its original" at the top; their status-strip items dim too. Dropping there springs it back with a warning haptic. A stopped Linked task drags anywhere.

Context menu: "Open", "Move to" (allowed statuses only, under the header "Follows the original: {status}", the original's status name), "Open original" (when you can see it), "Pin" / "Unpin", "Archive", "Remove from {project}" (red, last). No "Complete", no "Delete".

**Row (9.2, List view, J9, J10).** A 24 pt layers icon tile replaces the completion circle and is not a button. Leading swipe: none. Trailing swipe: "Pin" and "Remove" (alert).

Screen reader label: "Linked task from Work. Buy router. Review in Work. Doing here. Due Friday." Stopped: "… No longer updated." Actions: Open, Move to {status} (allowed ones), Open original, Pin, Remove.

**T3 for a Linked task**

| Region | Content | Behaviour |
|---|---|---|
| Nav bar trailing | Presence pill (12A.16), ⋯ | No Share button (Share is for the original) |
| ⋯ menu | "Open original" (when visible), "Pin" / "Unpin", "Copy task ID" (the original's ID), "Remove from {project}" (Owner and Members, red) | — |
| Breadcrumb | Your project (button) · layers icon + the original's ID ("WORK-4", not a button) | — |
| Header note | `Callout`, neutral tone (§15), layers icon: "Linked from **Work**. Only its project can change it." + text button "Open original" (only when you can see it) | Replaces the 11 T3 one-line note |
| Title row | 24 pt layers icon tile in place of the circle · title (read-only) | — |
| Status row | Placement pill "Doing ▾" (Owner and Members; menu as the card's "Move to") and under it a read-only line (no icon, D5): "In Work: Review" | Viewers: pill read-only |
| Properties | "Due date" only, read-only ("None" when unset) | Other rows are absent because nothing else is shared (A47) |
| Description, Subtasks, Checklist, Relations, Attachments, Time spent, Add details | Absent | — |
| Activity | "Comments · History", Comments selected by default | 12.4.6 rules; composer pinned at the bottom while Comments is selected (KD-38) for Owner and Members; Viewers see "You can view this task." there |
| Footer | None (F-4d viii); History records who added it | — |

| State | Shows |
|---|---|
| Stopped: original deleted | Header note: "This stopped updating on {date} because the original was deleted." + "Remove from {project}" (Owner and Members). Placement pill lists every status |
| Stopped: no access | "This stopped updating on {date} because you can no longer see the original." (the adder) / "…because {name} can no longer see the original." (others) + "Remove from {project}" |
| Original archived | Header note gains a second line: "The original is archived." |
| Added offline | "Pending" chip instead of the ID; header note as usual |
| Refused on sync | `Callout`, destructive tone (§15), under the breadcrumb: "Couldn't add this Linked task. You can't see the original anymore." · "Dismiss" |
| Removed while open | 9.6 deleted state with "This Linked task was removed" / "{name} removed it from {project} on {date}." Owner: "Restore" |
| Loading (not cached) | Title skeleton + 2 property skeletons |

Remove alert: "Remove from {project}?" / "The original stays in {original project}. Comments here are removed too." / "Remove" (red) · "Cancel". It goes to Deleted tasks (J10, restorable by Owners and Members; a restored Linked task checks access again).

**The original's T3.** (F-4d viii: the "Also shown in {n} other projects" footer line is removed; History shows "added this to another project".) Its delete alert adds: "It's also shown in {n} other projects. It will stop updating there."

testIDs: `task.linked-note`, `task.open-original`, `task.original-status` (the read-only "In Work: Review" line; the placement pill keeps the existing `task.status-pill`), `task.linked-frozen`, `task.linked-refused`, `task.menu-open-original`, `task.menu-remove-linked`, `task.remove-linked-confirm`, `task.mirror-count`, `board.card-linked-{taskId}` (the layers meta item), `board.follows-original-{columnId}`, `task-menu.open-original`, `task-menu.remove-linked`.

### 12A.7 Move to project (C11)

Flow: T3 ⋯ → "Move to project" → T15 Move mode → tap a project → **T19 alert** → "Move" → T3 stays open and shows the task in its new home.

**T19 Move confirmation (alert).** Body lines appear only when they apply, in this order:

| Part | Content |
|---|---|
| Title | "Move to {project}?" |
| Line 1 (always) | "It goes to {status} with a new ID." (status = first status of the same type there) |
| Subtasks | "Its {n} subtasks move with it." |
| Subtask moved alone | "It will no longer be a subtask of {ID}." (it becomes a top-level task there; A55) |
| Tags | "Tags {project} doesn't have are removed: {tags}." (tags are matched by name, ignoring case) |
| Assignees not in the target | "{name} isn't a Member of {project} and will see only their own tasks there." / "{n} assignees aren't Members of {project} and will see only their own tasks there." |
| Linked tasks | "Its Linked tasks in other projects keep following it." |
| Buttons | "Move" (preferred) · "Cancel" |

After "Move": T3 shows a line under the breadcrumb, "Moving to {project}…" with a small spinner; fields are read-only until it finishes (usually under 2 s). Then the breadcrumb and ID crossfade to the new ones, light success haptic, announcement "Moved to Home setup. New ID HOME-13." Failure: the line becomes "Couldn't move this task." · "Try again"; nothing has changed.

What moves with it: comments, History (plus a new entry), attachments, time spent, relations (both sides keep pointing at it), assignees and their parts, repeat, pin, and every subtask. Linked tasks elsewhere follow it. The old ID keeps working: Search "Go to WORK-4", old Inbox rows and relation rows all open the moved task (Search shows the subtitle "Now HOME-13").

Others who have the task open when it moves: if they can see it in its new project (member there, or assigned), T3 updates in place (breadcrumb and ID crossfade, announcement "Moved to Home setup"). If they can't, T3 shows the 9.6 screen-level state "This task was moved" / "{name} moved it to a project you can't see." / "Go back". A Linked task of it keeps working (12A.2). Edits someone made offline before the move are applied to the moved task when they sync, if that person can still see it; otherwise the edit shows the 9.1 "Not saved" state.

Who is told: the task's assignees and creator, except you, get an Inbox row (no push): "**Buy router** · Karan moved this to Home setup" (16.3).

Needs a connection (it rewrites the task across projects in one step; A54). Offline: T15 shows the inline line (12A.3).

testIDs: `move-confirm.dialog`, `move-confirm.move`, `move-confirm.cancel`, `task.moving`, `task.move-error`, `task.move-retry`, `search.moved-subtitle-{taskId}`.

### 12A.8 T16 Make a copy (sheet) and the Clones relation (C12, C5)

Purpose: start a new task from an existing one, in this project or another. Entry: T3 ⋯ → "Make a copy" (anyone who can see the task and is Owner or Member of an unarchived project). Not on Linked tasks: use "Open original" first. Several tasks at once: 9.9a (KD-63).

Container: medium sheet; keyboard down until the title is tapped.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title / trailing | "Cancel" · "Make a copy" · "Copy" | "Copy" disabled while the title is empty, and while the subtasks load (KD-65) |
| Field | Text | "Title", prefilled with the original's title | Max as T3 title |
| Row | "Project" · project name ▾ | Defaults to the task's project if you are Owner or Member there, else your Default project | Menu of projects where you are Owner or Member (unarchived) |
| Section "INCLUDE" | Switch | "Subtasks ({n})", on | Only when the task has subtasks |
| | Row while loading | "Loading subtasks…" with a spinner, in place of the Subtasks switch | Until the server has answered; not once offline with the stored tasks at hand, not when loading fails, 10 seconds at most |
| | Switch | "Checklist ({n})" / "Items start unchecked.", on | Only when it, or a subtask while "Subtasks" is on, has items; {n} counts them all |
| | Switch | "Assignees", off | Only when it, or a subtask while "Subtasks" is on, has assignees. Subtitle when some aren't in the chosen project: "People who aren't Members of {project} see only their own tasks there." |
| Note | Text | "Some subtasks may not have loaded. Those are left out of the copy." | After loading ended without an answer, when the counts say some are missing or nothing could be read. Someone with access to this task only: "Subtasks are left out: you only have access to this task." |
| Footnote | Text | "Notes, priority, tags, dates and repeat are copied. Comments, History, attachments and time spent are not. The copy and the original show each other under Relations." | Adds "Tags not in {project} are left out: {tags}." and "Fields {project} doesn't have are left out: {fields}." when they apply; the tags and fields of the subtasks count while "Subtasks" is on. Custom field values are copied, to another project by name and type (E68) |

On "Copy": the sheet closes, success haptic, and the copy's T3 is pushed on top of the original (Back returns to the original). The copy starts in the first Not started status of its project, with you as creator, and its own History. Subtasks are copied (with their checklists when that switch is on) but get no relation of their own. Works offline (the copy shows "Pending").

**Clones relation.** The Relations section (12.4.4) gains two groups, after "Relates to":

| On | Group | Row |
|---|---|---|
| The copy | "Clones" | The original (or "A task you can't see") |
| The original | "Cloned by" | Each copy |

Rows behave like other relations: tap pushes, Owner and Members can remove them (trailing swipe "Remove"). "Clones" is created only by "Make a copy"; T12 still offers only Blocked by, Blocks and Relates to (A57). A clone relation never blocks anything.

Accessibility: the switches carry their subtitles as hints. Focus lands on the copy's title after the push.

testIDs: `task.menu-copy`, `copy.sheet`, `copy.cancel`, `copy.create`, `copy.title-input`, `copy.project`, `copy.project-option-{projectId}`, `copy.include-subtasks`, `copy.include-checklist`, `copy.include-assignees`, `copy.tags-note`; relation group headers `task.relations-group-{clones|cloned-by}`.

### 12A.9 J3 view choice: the ⋯ menu "View" group (F-5f)

| Item | Spec |
|---|---|
| Where | Top of the J3 ⋯ menu, section "View": "Board" (columns icon), "List" (list icon), "Table" (table icon), "Calendar" (calendar icon), "Swimlanes" (rows icon), the current one checked. No segmented control or row on the screen (F-5f, 2026-12-12) |
| Remembered | Last view per project, on this device (E11). A project with no stored pick opens in List (F-5a); a stored "Board" from builds before F-5a counts as no pick |
| Narrow widths | Same menu at every width and text size |
| Chips and filters | The chips row and J4 filters apply to every view. J4 adapts: Table hides Group by; Calendar hides Sort by and Group by; Swimlanes replaces Group by with "Lanes" |
| Floating "+" | Board and Swimlanes: status of the column in view. List and Table: first Not started status. Calendar: due date = the selected day |
| Facepile | In the nav bar, before ⋯ (12.15; the sub-header row is gone, F-5f) |

My Tasks has the same group in its own ⋯ menu, without Swimlanes (KD-68, T1).

Accessibility: menu items are radio items with checked state.

testIDs (menu rows): `project.view-board`, `project.view-list`, `project.view-table`, `project.view-calendar`, `project.view-swimlanes`.

### 12A.10 J14 Table view

Purpose: scan many tasks field by field, compare dates and owners, and fix values quickly.

| Region | Content | Behaviour |
|---|---|---|
| Header row (sticky) | Frozen first cell "Task" + a columns button (sliders icon, label "Columns"); then one header per visible column | Header tap sorts (below). Columns button → J17 |
| Frozen column | Completion circle (24 pt visual, 44 pt target) + title, 1 line (2 at large text). Width 45% of the screen, min 160 pt | Tap title → T3 |
| Columns, default | "Status" · "Due date" · "Priority" · "Assignees" (only in projects with 2+ people) | Scroll horizontally together, header included |
| Columns, optional (J17) | "Tags", "Start date", "Time spent", "Subtasks" ("1/3"), "Created", "Updated", "ID" | — |
| Cells | Status: type icon + name. Due: date (overdue in `--destructive` + icon); a repeating task has the repeat icon and "Every day" there, and tapping it opens the task (KD-86). Priority: icon + word. Assignees: facepile max 2 + "+n". Tags: first tag + "+n". Time spent: "2h 30m". Created/Updated: "3 Dec". Empty cell: "—" | — |
| Rows | Top-level tasks, 48 pt min height, hairline separators | Same set as Board (subtasks excluded) |
| Footer | "{n} tasks" muted; "+ Add task" (Owner and Members) | "+ Add task" → T2 New task with the first Not started status |

**Sorting.** Tap a header: ascending; again: descending; a third time: back to Manual. The header shows an arrow and is the same setting as J4 "Sort by" (one sort per project). "Task" sorts by title.

**Editing cells** (Owner and Members; assignees for Status on their own tasks): Status → T4; Due date → T5; Priority → T6; Assignees → T10; Tags → T7; any other cell opens T3. Viewers: any tap opens T3. Linked tasks: the layers tile (12A.6) replaces the completion circle; only Status (placement, allowed statuses only, 12A.6) is editable; the Due date cell is read-only; unshared cells show "—". Their row label and actions follow 12A.6 (no "Complete", no "Change due date").

**Scrolling.** Vertical and horizontal, axis-locked per gesture. Header and frozen column stay pinned. A short fade at the trailing edge shows there are more columns.

**J17 Columns (sheet).** Medium sheet "Columns": optional columns with switches and drag handles to reorder ("Task" is fixed first), "Reset" (text, leading) and "Done". Saved per project, on this device. Reorder has a non-drag path (2.5.7): each row has "Move up" / "Move down" in its long-press menu and as screen reader actions.

| State | Shows |
|---|---|
| New project, no tasks | Empty state as List view: "No tasks yet" / "Add a task to get started." / "Add task" |
| Filter or search with no results | J3 "No matching tasks" state |
| Loading first time | 6 skeleton rows |
| Viewer, archived project, offline | J3 rules (footnotes, read-only, Pending chips) |

Large text: the frozen column widens to 60%; cells and headers wrap to 2 lines.

Platform: iOS plain list look with hairline separators and highlight on press; Android full-bleed with ripple. Both are one custom component (virtualised rows with a shared horizontal offset).

Accessibility: each row is one element with every visible column in its label, including the ones scrolled off screen: "Buy router. Status Doing. Due Friday, overdue. Priority High. Assigned to Amit." Actions: "Open", "Complete", "Change status", "Change due date", "Change priority", "Change assignees". Header cells are buttons: "Sort by Due date. Sorted ascending." Horizontal scrolling is never needed to reach information.

testIDs: `table.view`, `table.columns-button`, `table.header-{columnKey}`, `table.row-{taskId}`, `table.circle-{taskId}`, `table.cell-{taskId}-{columnKey}`, `table.add-task`, `table.count`, `table.skeleton`, `table-columns.sheet`, `table-columns.toggle-{columnKey}`, `table-columns.reset`, `table-columns.done`. Column keys: `status`, `due`, `priority`, `assignees`, `tags`, `start`, `time`, `subtasks`, `created`, `updated`, `id`.

### 12A.11 J15 Calendar view

Purpose: see tasks by due date, spot busy and overdue days, and reschedule.

| Region | Content | Behaviour |
|---|---|---|
| Month header | Chevrons "Previous month" / "Next month" around "December 2026"; trailing text button "Today" | "Today" hidden when today is visible and selected |
| Weekday row | Short weekday names; first day of the week from the device locale | — |
| Month grid | 5–6 week rows; cell = day number + number of tasks due that day (`caption`). Today: number in a filled `--primary` circle. Selected: 1.5 pt ring. Past days with open tasks: the count in `--destructive` with a small alert icon. Days of other months: muted | Tap selects. Swipe left/right changes month |
| Agenda | Group header (9.2) "{WEEKDAY D MONTH} · n"; rows for tasks due that day in an inset rounded group (design-tokens §7.1): timed ones first by time (time shown first in the meta row), then date-only by priority | Tap row → T3 |
| Agenda, empty day | One inset rounded group: an empty row (9.5) "Nothing due.", then "+ Add task" as its last row (Owner and Members; plus icon in the column of the rows' status icons) | → T2 New task with that due date |
| Agenda footer | Folding group header (9.2) "NO DUE DATE · {n}" with chevron, collapsed | Expands the undated tasks in place, in their own rounded group |

**Collapsing grid.** Scrolling the agenda up shrinks the grid to the selected week (as iOS Calendar does); scrolling back to the top (or a pull at the top, or tapping the month title) expands it. It collapses only when the agenda is long enough to stay scrollable with the smaller grid, and expands whenever the agenda cannot scroll. While dragging, the grid is always expanded.

**Reschedule by drag.** Long-press an agenda row (or an undated row) to lift it; drop it on a day in the grid to set the due date (a set time is kept). Holding near the grid's left or right edge for 400 ms pages the month. Medium haptic on drop; History records the date change as usual. Releasing without moving opens the row menu, which adds "Change due date" (→ T5): the non-drag path.

Which tasks: top-level and subtasks with a due date that pass the filters, shown on their due date only (start dates are not drawn; A60). Done tasks follow the J4 status-type filter and show muted with a check. A repeating task has no due date: it is under "No due date", with the repeat icon and "Every day", can't be lifted and has no "Change due date" (KD-86). Linked tasks use the shared due date and can't be rescheduled here: no drag, and their row menu has no "Change due date" (only the original's project changes it).

Time zones: a date-only due date is a calendar day and sits on that day in every time zone. A timed due date is drawn on the day of its local time on this phone, so it can sit on a different day for someone in another zone.

Opening: the view opens on today, selected, each time; the selected day is not remembered.

| State | Shows |
|---|---|
| No task has a due date | Grid without counts; agenda empty state (9.5, calendar icon): "No due dates yet" / "Tasks with a due date show up on the calendar." The "No due date · {n}" footer stays below it, so undated tasks can be opened or dragged onto a day |
| Filters hide everything | J3 "No matching tasks" state in the agenda |
| Loading first time | Grid with skeleton counts, 3 skeleton agenda rows |
| Viewer | No drag, no "+ Add task" |
| Offline | Normal; moves save on the phone |

Large text (accessibility sizes): the month grid becomes a week strip (7 days with numbers and counts) with "Previous week" / "Next week" buttons; the agenda is unchanged.

Platform: one custom component. iOS follows the Calendar app's month view (brand primary for today); Android follows the Material 3 date grid. Week start: iOS `Calendar.current.firstWeekday`, Android the locale's first day of week.

Accessibility: each day is a button: "Friday 5 December, 3 tasks, 1 overdue, selected". The grid has actions "Next month" / "Previous month"; changing month announces "January 2027". Rows use the 9.2 label plus action "Change due date". Drag has the menu alternative (2.5.7).

testIDs: `calendar.view`, `calendar.month-title`, `calendar.prev`, `calendar.next`, `calendar.today`, `calendar.day-{yyyy-mm-dd}`, `calendar.agenda`, `calendar.agenda-title`, `calendar.row-{taskId}`, `calendar.add-task`, `calendar.nothing-due`, `calendar.no-date`, `calendar.no-date-row-{taskId}`, `calendar.empty`, `calendar.week-prev`, `calendar.week-next`. Row menu: `task-menu.change-due`.

### 12A.12 J16 Swimlanes view

Purpose: the board split by person, priority or tag, to see who has what in each status.

| Region | Content | Behaviour |
|---|---|---|
| Status strip, columns, paging | As Board view (section 11) | — |
| Lane header (inside each column, sticky while the column scrolls) | Group header (9.2, column placement): avatar, priority icon or tag dot · "NAME · n" · collapse chevron | Tap toggles collapse. Long-press: "Collapse all lanes", "Expand all lanes" |
| Lane body | Cards (9.1) | — |
| Column footer | "+ Add task" | → T2 New task with the column's status |

**Lanes by** (J4 section "Lanes", replacing Group by): "Assignee" (default when the project has 2 or more people), "Priority" (default otherwise), "Tag". Remembered per project, on this device.

| Lanes by | Order |
|---|---|
| Assignee | You, then others A–Z, "Unassigned", "Linked tasks" |
| Priority | Urgent, High, Medium, Low, No priority (Linked tasks fall in No priority) |
| Tag | The project's tag order, "No tag", "Linked tasks" |

Rules (A61):
- Lanes appear in the same order in every column, and collapsing a lane collapses it in every column, so lanes stay aligned while paging.
- A lane with no cards in this column keeps its header ("· 0", no body); lanes empty in every column are hidden.
- A task with several assignees or tags appears in each of their lanes. Status-strip counts count each task once.
- Drag moves a card between statuses within its lane, and reorders it in Manual sort. A card can't be dropped in another lane: other lanes dim while dragging. To change the assignee, priority or tag, open the task. Linked tasks keep their limits (12A.6): only statuses of the original's type.
- "Collapse all lanes" / "Expand all lanes" are also screen reader actions on every lane header, not only a long-press.

States: as Board view. Large text: columns full width, lane headers wrap.

Accessibility: lane headers are headings and buttons: "Amit, 3 tasks, expanded. Double-tap to collapse." Card labels start with the lane: "Lane Amit. Buy router…". Reading order: column header, then lanes in order, then "Add task".

testIDs: `swimlanes.view`, `swimlanes.lane-{columnId}-{laneKey}`, `swimlanes.lane-toggle-{laneKey}`, `swimlanes.lane-menu`, `swimlanes.collapse-all`, `swimlanes.expand-all`, `filters.lanes-{assignee|priority|tag}`. Lane keys: person id, priority level, tag id, `unassigned`, `no-priority`, `no-tag`, `linked`.

### 12A.13 T20 Time spent (sheet)

Purpose: log time spent on a task. No estimates and no remaining time (decision #8).

Entry: T3 "Add details" → "Time spent" (opens the sheet with Hours focused). Once any time is logged, T3 Properties shows a row after Start date: clock icon · "Time spent" · "4h 15m" → the sheet. Table column "Time spent".

Who: Owner, Members and assignees log (12A.1). Others see the row and the sheet without the log form.

Container: medium sheet, large when the list is long.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title / trailing | "Time spent" · "Done" | — |
| Log form | Three number fields side by side | "Days" · "Hours" · "Minutes" | Number pad; any may be empty (0). Hours 0–23, minutes 0–59; 1 day = 24 h (D10). No quick-add chips |
| | Field | "Note (optional)" / placeholder "What did you work on?" | Max 200 characters |
| | Primary button | "Log time" | Disabled until the duration is above 0 |
| Total | Header | "TOTAL · 4h 15m" | — |
| | Per person (2+ people only) | "You · 3h" · "Amit · 1h 15m", largest first | — |
| Entries | Header | "ENTRIES" | Newest work date first |
| | Row | Avatar 24 · duration (semibold) · date ("Today", "Wed 3 Dec") · note (2 lines) | Own entries: trailing swipe and long-press "Edit", "Delete" |

- No date field (D10): a new entry's work date is today; an edited entry keeps its date. Durations read "45m", "2h", "2h 30m", "1d 2h 30m" (days from 24 h), the same on the T3 row, the Table column and History.
- After "Log time": the fields clear, the entry appears at the top with the new-item highlight, the total updates, light haptic, announcement "Logged 1h 30m. Total 5h 45m."
- Edit loads the entry into the form with the bar "Editing entry" + "×" and the button "Done editing". No Save (D14): the change saves after a typing pause, on "Done editing", "×", "Done" and when the sheet closes; an entry that isn't valid (0 or over 7 days) is not saved.
- Over 7 days in one entry (D10b, 10,080 min): "Log up to 7 days at a time." under the fields.
- Delete alert: "Delete this time entry?" / "{duration} on {date} will be removed. History keeps a record." / "Delete" · "Cancel".

| State | Shows |
|---|---|
| No entries yet (opened from Add details) | Form only; total hidden |
| Loading entries | 2 skeleton rows |
| Offline | Works; new entries show a clock and "Waiting to sync" |
| Rejected | Under the entry: "Couldn't save this entry." · "Try again" |
| Archived task | Read-only, no form |
| Linked task | No row and no "Time spent" in Add details |

Time is not rolled up from subtasks and has no timer (A62). Logging time sends no notification.

Accessibility: the three fields are labelled "Days", "Hours" and "Minutes"; the total row reads "Total time spent, 4 hours 15 minutes". Entries are one element each with "Edit" and "Delete" actions on your own.

testIDs: `task.time-row`, `time.sheet`, `time.done`, `time.days-input`, `time.hours-input`, `time.minutes-input`, `time.note-input`, `time.log`, `time.limit-error`, `time.total`, `time.person-{personId}`, `time.entry-{logId}`, `time.entry-edit`, `time.entry-delete`, `time.delete-confirm`, `time.editing-bar`, `time.editing-cancel`, `time.error-{logId}`, `time.skeleton`. Add details item: `task.add-details-time`.

### 12A.14 Recurring tasks: T21 Repeat, T22 Custom repeat

**A repeating task has no due date** (KD-86, owner 2026-12-30). Choosing a repeat takes the due date off in the same change, and the Due date row is hidden while the task repeats. Such a task is under "No due date" everywhere, is never overdue, and has no reminder. Its schedule keeps its days: due on a Friday and then "Every week" means Fridays. "Repeats" means that finishing the task brings a next one; a task whose next one is there, or that was the last one, doesn't repeat any more, also when it is reopened.

Entry (KD-86, 2026-12-26): the "Repeat" row of T3, right under Due date or in its place, opens T21 as a sheet of its own. Before, Repeat was a row in the Due date sheet and an item of "Add details"; both are gone. Choosing an option applies it and closes the sheet; "Count from" applies and stays; "Done" closes. "Custom" replaces the content with T22, with a back arrow (section 7 rule); its "Done" applies and closes.

**T21 Repeat** (single choice, labels built from the due date, else from the day the repeat stands for, else from today):

| Option | Example label |
|---|---|
| Never | "Never" |
| Daily | "Every day" |
| Weekdays | "Every weekday" with subtitle "Monday to Friday" |
| Weekly | "Every week on Friday" |
| Monthly | "Every month on the 5th" |
| Yearly | "Every year on 5 December" |
| Custom | "Custom" → T22 (shows the custom summary when one is set) |

Section "COUNT FROM" (when not Never): "Fixed schedule" ✓ / "Completion date", footnote "Fixed schedule keeps the same days. Completion date starts the next one from the day you finish it." Changing it, or tapping the option that is set, leaves the days as they are. When the task has a due date: footnote under the list "Choosing a repeat removes the due date.".

**T22 Custom repeat**

| Region | Control |
|---|---|
| Summary (top) | "Repeats every 2 weeks on Monday and Thursday" (live) |
| Every | Stepper 1–99 + unit menu "days" / "weeks" / "months" / "years" (plural form follows the number) |
| On (weeks) | Weekday chips, multi-select, at least one; default the due date's weekday. Order follows the locale's first day of week. Chips keep 44 pt / 48 dp with 8 pt gaps, so on narrow phones and at large text they wrap to two rows instead of shrinking |
| On (months) | Segmented "On day 5" · "On the first Friday" ("last" when it is the 5th of its kind) |
| Ends | "Never" ✓ · "On a date" (date row) · "After a number of times" (stepper "{n} times"; this task counts as the first) |
| Nav | Back · "Done" |

**On T3, cards and rows.** The Repeat row reads "Every week on Friday" or "Never" (screen reader "Repeat, Every week on Friday"). Cards, rows and the Table's Due cell show the repeat icon with "Every week on Friday" where others have the due date (screen reader "Repeats every week on Friday"). A repeating task that still has a due date, from before KD-86 or from an older app, keeps it until it is taken off: the row shows it read-only, and cards show the icon alone after the date (screen reader "Repeats weekly").

**Completing a repeating task** (any path: circle, status, drag, last part in Everyone completes):
1. It completes as usual.
2. The next task appears on its next day, not at once: the first day of the schedule after both the day it stands for and the day it was finished (Completion basis: counted from the completion day). It is created that day within 15 minutes after midnight, in the time zone of the repeat, in the same project's first Not started status with the title, notes, priority, tags, assignees, completion mode, checklist (unchecked) and repeat. Not copied: subtasks, relations, comments, attachments, time spent (A63).
3. It has no due date. Missed days are skipped, nothing piles up. A start date moves with the schedule.
4. The completed task loses its repeat icon in lists. Its page keeps the Repeat row, where "Never" stops the repeat, and a line reads "Next one appears tomorrow" ("today", "on Friday", "on Mon 8 Feb"). Before sync: "Next one is planned when you're online." Once it is there: "Next one: {ID}" (button → pushes it), and the Repeat row goes.
5. The new card appears with the new-card highlight. It is a separate task with its own ID and History. Up-to-date Linked tasks follow it.

Edge rules:
- Reopening a completed task before the next one appears cancels it; completing it again plans it anew. Once it is there, reopening does not delete it, and completing again does not create another. Setting a repeat on such a task starts a new series.
- When the end is reached, nothing is created and History says "This was the last one."
- Changing or stopping the repeat on an open task affects what happens when it completes; tasks already created stay.
- Delete alert on a repeating task adds: "It won't repeat anymore."
- Assignees are not notified that the next one exists (no "assigned you" either); due reminders work as usual.
- Month end: a day the month doesn't have uses that month's last day ("Every month on the 31st" → 30 Apr, 28 Feb), and the next month returns to the 31st. "Every year on 29 February" uses 28 February in other years (A68).
- Time zones and clock changes: dates are counted in the time zone saved with the repeat (the phone that set it). A timed task keeps its clock time, so 9:00 stays 9:00 across daylight saving changes (A68).
- On a task that repeated before, an assignee who is not an Owner or Member has no "No date" in T5; the footnote says why (12.4.9).
- History says "Next one created: {ID}", without "due".
- Completion basis keeps the task's time of day, if it has one.

Accessibility: T21 options are radio items; the T22 stepper is adjustable ("Every 2 weeks, adjustable"); weekday chips are checkboxes with full day names.

testIDs: `task.repeat-row`, `date-picker.keep-date-note`, `repeat.screen`, `repeat.done`, `repeat.option-{never|daily|weekdays|weekly|monthly|yearly|custom}`, `repeat.basis-{due|completion}`, `repeat.removes-due-note`, `repeat-custom.screen`, `repeat-custom.summary`, `repeat-custom.interval`, `repeat-custom.unit`, `repeat-custom.unit-{day|week|month|year}`, `repeat-custom.weekday-{mon|tue|wed|thu|fri|sat|sun}`, `repeat-custom.month-{day|weekday}`, `repeat-custom.end-{never|date|count}`, `repeat-custom.end-date`, `repeat-custom.end-count`, `repeat-custom.done`, `task.next-repeat`, `task.next-occurrence`.

### 12A.15 Daily summary (I7)

Purpose: one quiet morning note of what needs you today.

**P7 additions.** A section after "REMINDERS":

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Section "DAILY SUMMARY" | Switch | "Daily summary" / "Each morning: what's due, what's overdue and what changed yesterday" | Default on (A64, KD-42): on for everyone who never set it; turning it off is kept |
| | Row | "Time" · "8:00 AM" | Only when on. iOS: compact time picker in a menu-style popover; Android: Material 3 time picker dialog. Device 12/24-hour format |
| | Footnote | "Skipped on days with nothing due, nothing to approve and no updates." | — |

The switch controls the summary entirely: when off, no Inbox row and no push are made. Unlike the other P7 switches it is not "push only" (A64).

On by default (KD-42): a new account is scheduled at sign-up for 8:00 in its time zone; people who had the app before KD-42 and never touched the switch get their first summary on the morning after the release (one-time backfill, `functions/scripts/digest-backfill.mjs`). Anyone who turned it off stays off. It stays quiet and skipped on empty days; Settings › Notifications turns it off or moves it.

**What it holds** (computed at your time, in your time zone): open tasks due today and overdue among your tasks (assigned to you, or unassigned in your Personal project, KD-99; a due subtask counts on its own; task-only tasks included; Linked tasks excluded), the finished tasks that wait for **your** approval (KD-91; due or not, in projects that aren't archived; never what someone else approves), and the number of Inbox rows from yesterday that are still unread (rows you already read are not "updates" to catch up on).

**Inbox row.** System row with a sun icon tile. Sentence: "**Your day**: 3 due today, 2 overdue" (+ ", 1 to approve" and ", 5 updates yesterday"; parts at zero are left out). Excerpt, up to 3 lines: "Overdue: Pay rent" / "Today: Buy router, Call electrician and 1 more" / "To approve: Paint the wall". Each may wrap once, so a long one never pushes out the next. Meta line: "Daily summary · 8:00". Never merges with other rows.

| Interaction | Result |
|---|---|
| Tap the row or the push | Marks it read. When anything is due or overdue: switches to My Tasks, scrolled to the top. Only things to approve: My Tasks on "Waiting for my approval". Only updates: stays in Inbox, scrolled to "Yesterday" |
| Long-press | "Mark as unread", "Notification settings" (→ P7) |

**Push.** Title "3 due today, 2 overdue" (or "5 updates yesterday"); body "Buy router, Call electrician and 2 more" (or "Open your Inbox to catch up."). Quiet by design: iOS `interruption-level: passive`, Android channel "Daily summary" with low importance (no sound). Sent only while the system permission is on; the Inbox row is written either way.

Accessibility: the switch has its subtitle as hint; the Time row reads "Daily summary time, 8:00 AM". The Inbox row label: "Unread. Your day: 3 due today, 2 overdue. Overdue: Pay rent. Today: Buy router, Call electrician and 1 more."

testIDs: `notifications.toggle-digest`, `notifications.digest-time`, `notifications.digest-footnote`; the row uses `inbox.row-{groupKey}` with group key `digest-{yyyy-mm-dd}`.

### 12A.16 Presence on T3 (F9)

Purpose: see who else has this task open right now, so two people don't change the same thing at once.

Where: T3 nav bar title area (iOS centred title view; Android top app bar title area after "←"). Only on tasks other people can see: a project with 2 or more people, assignees other than you, or a Linked task in such a project. Never on a task only you can see.

| Element | Spec |
|---|---|
| Pill | Facepile, 24 pt avatars (max 3, then "+n") + text: "Amit is here" / "Amit and Priya are here" / "{n} people are here". At large text or narrow widths the text drops and only avatars remain |
| Alone | Nothing (no "Only you") |
| Tap | Menu titled "Here now" listing each person (avatar + name), not tappable |
| Arrive / leave | Fade 200 ms (Reduce Motion: instant). A person leaves when they close T3, put the app in the background, or lose connection (gone within about a minute) |
| Same person on two phones | Shown once. You never see yourself |
| Offline | Pill hidden |

No typing indicators and no field locks: the last write wins (A9, A65). The app connects for presence only while T3 of a shared task is open.

Linked tasks: presence is per task, so a Linked task's pill shows only people in your project who have that Linked task open. People viewing the original are never shown there, and people on a Linked task are never shown on the original (12A.2 privacy). Who can see presence follows the task's access list (decisions-log 2026-12-05, E55): someone who loses access stops seeing the pill and stops appearing in it.

Accessibility: one element, role button: "Amit is viewing this task" / "Amit and Priya are viewing this task". Arrivals and departures are never announced.

testIDs: `task.presence`, `task.presence-menu`, `task.presence-person-{personId}`.

### 12A.17 Groups (G4)

Purpose: named sets of people you add often ("Family", "Flatmates"). Groups are private to you. Adding a group adds each person in it at that moment; a group is never itself a member or assignee, and later changes to the group change nothing in projects or tasks (A66).

**P3 change.** A row above the search field: people icon · "Groups" · count · chevron → P9. Shown in M3 even with 0 groups (it is where groups are made).

**P9 Groups** (push)

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | "Groups" | — |
| Floating | "+" (9.8, KD-30) | "New group" | → T10 in Group mode |
| List | Rows | Two overlapped 28 pt avatars · name · "{n} people" · chevron (iOS) | Tap → P10. Trailing swipe "Delete". Long-press "Rename" (sheet "Rename group" with the name and "Done"; no Save, D14: the name autosaves), "Delete" |
| Empty | Empty state | "No groups yet" / "Make a group like Family or Flatmates to add everyone at once." / "New group" | — |

**P10 Group** (push)

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | Group name | — |
| Floating | "+" (9.8, KD-30) | "Add people" (while the group is empty, a row instead) | → T10 Group mode (adding) |
| Field | Text | "Name" | Inline edit, max 40, autosaves (D14: typing pause, blur, leaving). Empty name restores the old one with "A group needs a name." |
| Section "PEOPLE · {n}" | 9.4 rows | — | Trailing swipe "Remove"; long-press "Remove from group". Asks first (D15): "Remove {name} from this group?" / "They stay in your projects and tasks." / "Remove" (red) · "Cancel" |
| Empty people | Line + button | "No one in this group yet." · "Add people" | — |
| Footnote | Text | "Only you see this group. Adding it to a task or project adds each person." | — |
| Footer | Destructive text button | "Delete group" | Alert: "Delete {group}?" / "People stay in your projects and tasks." / "Delete" (red) · "Cancel" |

**T10 Group mode** (new third mode of the People picker): title "New group" (creating) or "Add people" (P10). Creating adds a field "Group name" above the search. Sections: "On Karyavali", "Not on Karyavali yet", "Add by phone number" (no "You", "In this project" or "Groups"). Trailing "Create" (enabled with a name and at least one person) or "Add". Max 50 people: "Up to 50 people in a group."

**T10 "Groups" section** (Assign and Add to project modes). Hidden when you have no groups. Position: after "In this project" in Assign mode; first in Add to project mode. Up to 3 rows, then "Show all {n}".

| Part | Spec |
|---|---|
| Row | Overlapped avatars · group name · "{n} people" · trailing check with three states: none, some ("–"), all |
| Tap | Selects everyone in the group who isn't selected (chips appear). If all are already selected, deselects them |
| Search | Group names match; results show a "Groups" section first |
| Assign limit | If selecting would pass 10 assignees, nothing is added and the limit line reads "{group} has {n} people. Up to 10 people can be assigned." |
| Add as a Member | Works as before for the people added |

Groups are not offered in the @mention list (A66). Dormant contacts can be in groups (dashed ring); offline, a new dormant person is queued as in F2.

Accessibility: picker group rows are checkboxes with a mixed state: "Family, 4 people, 2 selected". P9 rows: "Family, 4 people". The Name field in P10 is labelled "Group name".

testIDs: `people.groups-row`, `groups.screen`, `groups.new`, `groups.row-{groupId}`, `groups.row-delete-{groupId}`, `groups.rename`, `groups.empty-title`, `groups.empty-new`, `group.screen`, `group.name-input`, `group.name-error`, `group.add-people`, `group.member-{personId}`, `group.member-remove-{personId}`, `group.empty-people`, `group.delete`, `group.delete-confirm`, `people-picker.section-groups`, `people-picker.group-{groupId}`, `people-picker.groups-show-all`, `people-picker.group-name-input`, `people-picker.create`, `people-picker.group-limit`.

### 12A.18 Other M3 changes to existing screens

| Screen | Change |
|---|---|
| 9.1 Card / 9.2 Row | Linked task variant (12A.6). Repeat icon and "Every day" in place of the due date (12A.14) |
| T1 My Tasks | Repeat icons. Linked tasks never appear. A daily summary tap lands here (12A.15) |
| J3 Project screen | Views in the ⋯ menu "View" group (12A.9, F-5f). ⋯ adds "Add a task from another project" (Owner and Members; not on archived projects) |
| J4 Filter and sort | "Lanes" section in Swimlanes; Group by hidden in Table and Calendar; Sort by hidden in Calendar |
| J9 / J10 | Linked tasks listed with the layers tile; restoring a Linked task checks access again |
| T3 Task detail | ⋯ order: "Pin", "Copy task ID", "Move to project", "Make a copy", "Show in another project", "Unassign me" (when assigned), "Archive", "Delete". The three M3 items form their own menu section (iOS inline UIMenu section; Android divider) so the menu stays scannable. "Add details" adds "Time spent". Properties: "Time spent" row after Start date; "Repeat" row under Due date (KD-86). Relations: "Clones", "Cloned by" groups. (Footer removed in F-4d viii.) Presence pill in the nav bar |
| T5 Date picker | Not for repeating tasks: they have no due date (12A.14) |
| T8 Full history | New events (16.3) appear under "All"; time entries and repeat changes also under "Field changes"; Linked-task, move and copy events under "All" only |
| T10 People picker | "Groups" section and Group mode (12A.17) |
| P3 People | "Groups" row (12A.17) |
| P7 Notifications | "Daily summary" section; Android channel "Daily summary" (12A.15) |
| I1 Inbox | New rows: daily summary, task moved, Linked task stopped updating; status rows for originals of your Linked tasks (16.3) |
| X1 Search | Linked tasks only when the original isn't visible; old IDs of moved tasks still match ("Go to WORK-4", subtitle "Now HOME-13") |

## 12B. M4 screen specs

Milestone M4, "Power" (`product/milestones.md`): custom fields (B17), automation rules (J1, E3), import and export (J6, J7) and project templates (A6). Exit: a Jira export imports into a project; a simple rule runs. Same format as sections 12 and 12A: purpose, entry points, regions top to bottom, states, interactions, platform notes, strings, accessibility and testIDs. Strings in quotes are final; they are also collected in 16.2 and 16.3.

**M4 rule.** Nothing in this section exists before M4, and every feature extends a place that already exists (section 13). No disabled or "coming soon" controls before then. Power stays out of sight until someone asks for it (milestones risk table):
- A new blank project shows nothing from M4 in J3 or T3. Field rows appear in T3 only after the Owner adds a field; rules show only through their effects (History).
- "Fields" and "Rules" live in one "Advanced" section near the bottom of J5, shown to the Owner only.
- Import and export sit in P1 under "Data" and in J5 under "Data". Templates are one row in J2.

**Words.** "Field" is a custom field (an owner-made detail such as Cost). The built-in ones (Status, Due date, Priority, Tags, Assignees, Start date) are not called fields on screen. "Rule" is one automation rule; "Automation" is only the actor name in History and Inbox. Never say "workflow", "transition", "trigger", "post-function", "issue" or "custom field" on screen (glossary dropped words, 16.1). Inside the rule editor the three parts are "When", "Only if" and "Then".

testIDs follow `apps/mobile/src/constants/test-ids.ts` (`<screen>.<element>`, kebab-case, dynamic ids slugged). Existing ids keep their meaning. Custom field Table columns use the column key `field-{fieldId}`.

### 12B.1 Who can do what in M4

Extends the 12.1 and 12A.1 tables.

| Action | Owner | Member | Viewer | Assignee only (not a member) |
|---|---|---|---|---|
| Add, rename, reorder and delete fields and options | Yes | No | No | No |
| Set field values on a task | Yes | Yes | No (read only) | No (read only) |
| Filter, sort, group and show Table columns by field | Yes | Yes | Yes | Not a member (sees values in T3) |
| See, add, edit, turn on/off and delete rules | Yes | No | No | No |
| Their changes start rules | Yes | Yes | Yes (on tasks assigned to them) | Yes |
| Export a project | Yes | Yes | Yes | No. Task-only tasks are never exported |
| Export everything | Projects where you are Owner, Member or Viewer | | | |
| Import into a new project | Anyone (you become its Owner) | | | |
| Import into an existing project | Yes | No | No | No |
| Save the project as a template | Yes | No | No | No |
| Start a project from a template | Anyone (J2) | | | |

Members and Viewers see rule effects only as History entries ("Automation "{rule}"") and Inbox rows. Rules and fields follow 12.1's live-rights rule: if ownership moves while J18–J21 are open, those screens pop back to J5 in its non-owner form, without an alert.

### 12B.2 Custom fields: the rules

Purpose: let a project add the one or two details its tasks need (Cost, Room, Booking reference, Paid) without turning every task into a form. This settles the open question "Custom fields: types supported and whether they appear on cards" (`process/open-questions.md`; A71–A75).

**Types (five, final):**

| Type | Holds | T3 editor | Empty state | Why it is in |
|---|---|---|---|---|
| Text | One line of text, up to 500 characters; wraps when shown. Web addresses are tappable, as in notes | In place | "Add" | Booking references, addresses, sizes |
| Number | A whole number or decimal, up to 15 digits and 4 decimal places, in the phone's number format | In place, decimal keypad | "Add" | Cost, quantity, distance |
| Date | A calendar day (no time) | T5 sheet, date only | "Add" | Dates that are not due or start: "Delivery", "Warranty ends" |
| Select | One option from a list of up to 20 | Menu (8 options or fewer), else T23 sheet | "Add" | Room, Platform, Size |
| Yes or no | On or off | Switch | Off ("No"); there is no empty state | Paid, Approved, Needs ladder |

**Left out on purpose:**

| Type | Why not |
|---|---|
| Multi-select | Tags already are a coloured multi-select per project. Two ways to do one thing is the Jira weight we drop |
| Person | Assignees exist. A second person field raises questions with no simple answer: does it give access, does it notify, does it count for My Tasks |
| URL / link | Web-URL links are OUT (C8). A Text field shows a typed web address as tappable text, which covers the need |
| Long text, rich text | That is the task's notes |
| Formula, rollup, currency, rating, time | Reports and estimates are OUT (J5, B12). Currency is a Number named "Cost (₹)" |

**Limits and rules:**

| Topic | Rule |
|---|---|
| Fields per project | Up to 10 |
| Field name | 1–24 characters, unique in the project ignoring case. Not one of the built-in names: Title, Notes, Status, Priority, Tags, Assignees, Due date, Start date, Time spent, Creator, ID |
| Select options | 1–20 per field; option name 1–30 characters, unique in the field ignoring case. Options have an order and no colour |
| Type | Chosen when the field is made; never changes afterwards (no conversion rules to explain) |
| Required, default value, help text, per-status fields | None. Required fields are OUT (E4); the rest add weight for little gain |
| Shown in T3 | Every field of the project, on every task, always (empty ones show "Add"), so T3 keeps one shape per project (verdict change 6). Order = the J18 order |
| Shown on cards and rows | **Never.** Card layout customisation is OUT (D12), and a card that grows with every field is the clutter M4 must avoid. Fields are reachable in T3, the Table view and filters |
| Linked tasks | Never shared (A43): no field rows, no field cells, filters by field never match a Linked task |
| New task (T2) | Custom fields appear once the task is written (T3) or in the Table |
| Who | Owner defines (J18); Owner and Members set values; Viewers and task-only assignees read them in T3 |
| Rename a field or option | Applies everywhere at once; History shows the new name; no per-task History entry |
| Delete a field | Its values are cleared from every task; each task that had a value gets a History entry; rules that use it pause (12B.7) |
| Delete an option | Tasks with that option become empty, each with a History entry; rules that use it pause |
| Move to project, Make a copy, Repeat, Templates | Values carry over to a field with the same name and type in the target (ignoring case). Others are left out and the T19 alert / T16 footnote names them. Repeat copies every value (same project) |
| Search | Text values and Select option names are searched (X1 and the J3 search button) |
| Offline | Values edit offline like any field. Field definitions edit offline too and apply when they sync |

### 12B.3 J18 Fields

Purpose: the Owner's list of the project's fields. Entry: J5 → "Advanced" → "Fields". Container: push.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | "Fields" | — |
| Floating | "+" (9.8, KD-30) | "Add field" | → J19 new. Hidden at 10 fields |
| Intro | Footnote, muted | "Fields add your own details to every task in {project}, like Cost or Room. They show in each task, after Assignees." | — |
| List | Rows, J18 order | Drag handle (iOS Edit mode; Android always visible) · type icon · name · trailing type label, muted: "Text", "Number", "Date", "Select · {n} options", "Yes or no" | Tap → J19 edit. Trailing swipe "Delete". Long-press: "Edit", "Move up", "Move down", "Delete" |
| List end | Row | "+ Add field" | → J19 new. Hidden at 10 |
| Footnote | Text | "Up to 10 fields. Fields don't show on cards." | — |

Type icons (Lucide): Text `type`, Number `hash`, Date `calendar-days`, Select `circle-dot`, Yes or no `toggle-left`. The same icon leads each T3 row.

Delete alert: "Delete the field {field}?" / "It's removed from {n} tasks. History keeps a record." (0 tasks: "No tasks use it yet.") + when rules use it: "{n} rules use it. They'll be paused." / "Delete" (red) · "Cancel".

| State | Shows |
|---|---|
| No fields | Empty state (9.5), icon `list-plus`: "No fields yet" / "Add your own details to tasks, like Cost or Room." / "Add field" |
| 10 fields | The floating "+" and "+ Add field" hidden; footnote stays |
| Loading | Never (fields live on the project, which is always cached) |
| Offline | Works; changes save on the phone and apply when they sync |
| Not the Owner (ownership moved while open) | Pops to J5 (12B.1) |
| Archived project | Read-only: no "Add", no swipe, rows open J19 read-only |

Reorder: drag, or "Move up" / "Move down" (menu and screen reader actions, 2.5.7). The order is the T3 row order and the Table column order.

Accessibility: rows read "Cost, Number field. Double-tap to edit." with actions Move up, Move down, Delete.

testIDs: `project-settings.fields-row`, `fields.screen`, `fields.add`, `fields.add-row`, `fields.row-{fieldId}`, `fields.row-delete-{fieldId}`, `fields.move-up`, `fields.move-down`, `fields.delete-confirm`, `fields.empty-title`, `fields.empty-add`, `fields.limit-note`.

### 12B.4 J19 Edit field (sheet)

Container: medium sheet; large for Select (the options list). Android: modal bottom sheet, full-screen dialog when the options list is long (J2 rule).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title / trailing | New: "Cancel" · "New field" · "Add". Edit: — · "Edit field" · "Done" | "Add" disabled until valid. Edit has no Save (D14): valid changes save after a pause and when the sheet closes; an emptied name goes back on blur with "A field needs a name. It's back to {name}." |
| Field | Text | "Name", placeholder "Cost" | Autofocus on new; max 24 |
| Section "TYPE" (new field) | Radio list, each with a subtitle | "Text" / "A line of words or numbers" · "Number" / "Amounts, counts and sizes" · "Date" / "A day on the calendar" · "Select" / "One choice from a list" · "Yes or no" / "A switch that's on or off" | Default none; "Add" needs a type |
| Type (existing field) | Read-only row | "Type" · "Number" | Footnote: "A field's type can't change. Add a new field instead." |
| Section "OPTIONS" (Select only) | Rows: drag handle · inline text field · trailing swipe "Delete" | — | Return adds the next option row. "Move up" / "Move down" in the long-press menu |
| | Row | "+ Add option" | Hidden at 20 |
| Footnote (Select) | Text | "Up to 20 options." | — |
| Footer (existing field) | Destructive text button | "Delete field" | J18 delete alert |

Validation (inline, under the field, icon + text):
- "Give the field a name."
- "There's already a field called "{name}"."
- "Karyavali already uses "{name}". Try another name."
- "Add at least one option."
- "Each option needs a name."
- ""{option}" is already in the list."

Deleting a saved option always asks (D15): "Delete the option "{option}"?" / "{field} is cleared on {n} tasks. History keeps a record." (only when tasks use it; + "{n} rules use it. They'll be paused.") / "Delete" (red) · "Cancel". A blank option row just added goes without an alert. Renaming an option needs no alert.

Discard (new field only): "Cancel" or swipe down with changes → "Discard changes?" / "Discard" · "Keep editing" (T10 pattern).

On "Add": the sheet closes, the new row appears in J18 with the new-item highlight (14.3), and every task in the project shows the new row in T3 (empty, "Add").

Accessibility: type options are radio items with the subtitle as hint. Option rows are text fields labelled "Option {n}"; delete and reorder are screen reader actions.

testIDs: `edit-field.sheet`, `edit-field.cancel`, `edit-field.save`, `edit-field.name-input`, `edit-field.name-error`, `edit-field.type-{text|number|date|select|yesno}`, `edit-field.type-locked`, `edit-field.option-{optionId}`, `edit-field.option-input-{optionId}`, `edit-field.option-delete-{optionId}`, `edit-field.add-option`, `edit-field.options-error`, `edit-field.option-delete-confirm`, `edit-field.delete`, `edit-field.discard-confirm`.

### 12B.5 Fields in T3, and T23 Field options (sheet)

**Placement.** Field rows join the Properties group after Assignees and before Start date and Time spent: always-shown rows first, then rows that appear only when set, so the top of T3 keeps its shape (verdict change 6). 12.4.1 order becomes: Due date, Priority, Tags, Assignees, **fields (J18 order)**, Start date, Time spent.

**Row anatomy.** Type icon · field name · value (trailing on iOS, under the name on Android and at large text). Empty: "Add" in `--muted-foreground`. Rows have no section header: they are properties like the others.

| Type | Shows | Tap (Owner and Members) |
|---|---|---|
| Text | The text, wrapped, up to 3 lines, then "more" (expands in place) | The value turns into an inline field (up to 500 characters; Return ends editing, no newlines). A counter appears after 450. Saves on blur |
| Number | "1,250.5" in the phone's number format | Inline field with a decimal keypad. An unreadable value restores the old one with "Enter a number." Emptying it clears the field |
| Date | "Fri 5 Dec" (date rules from 16.1; never red, it isn't a due date) | T5 with the field name as the header, quick options "Today", "Tomorrow", "Next week", "No date", the calendar; no "Add a time", no "Repeat" |
| Select | The option name | 8 options or fewer: menu with "None" then the options, current checked. More than 8: T23 |
| Yes or no | Native switch, trailing | The whole row toggles it (switch role); selection haptic |

Read-only (Viewers, task-only assignees, archived tasks): value only, no chevron, no "Add" (empty shows "None"); Yes or no shows the word "Yes" or "No" instead of a switch, so it doesn't look tappable.

**T23 Field options (sheet).** Medium sheet: title = field name, "Done"; a search field when there are more than 12 options ("Search options"); radio list "None", then the options in order. Tap selects and closes.

| State | Shows |
|---|---|
| Field added while T3 is open | Row fades in with the new-item highlight |
| Field deleted while T3 is open | Row fades out; an inline edit in progress is dropped (the value no longer exists) |
| Option deleted while selected | Value becomes empty ("Add") |
| Pending sync | Value shows at once; History "Waiting to sync" |
| Rejected on sync (field deleted before the edit synced) | The 11 T3 sync-failed row: "Couldn't save your changes." with the reason "That field was deleted." |
| Linked task | No field rows (12A.6) |

History entries are in 16.3 (M4). Field edits are never notified (like priority and tags).

Accessibility: each row is one element, "Cost, 1,250.5. Button." / "Room, empty. Button." / Yes or no: "Paid, switch, on". The inline Number field has the label "{field}, number". Read-only rows drop the button role.

testIDs: `task.field-row-{fieldId}`, `task.field-input-{fieldId}`, `task.field-error-{fieldId}`, `task.field-switch-{fieldId}`, `task.field-menu-{fieldId}`, `task.field-option-{fieldId}-{optionId}` (menu items, `none` for None), `field-picker.sheet`, `field-picker.search`, `field-picker.done`, `field-picker.option-{optionId}`, `field-picker.none`.

### 12B.6 Fields in views, filters, sort and search

| Place | Change |
|---|---|
| J4 Filter and sort, after Tags (only when the project has fields) | One section per field, in J18 order, headed by the field name (KD-10.7: no separate "FIELDS" heading; the group keeps `filters.section-fields`). Select: multi-select option chips + "Empty". Yes or no: single choice "Any" · "Yes" · "No". Date: single choice "Any" · "Before today" · "Today" · "This week" · "Later" · "Empty". Number: single choice "Any" · "Has a value" · "Empty". Text: single choice "Any" · "Has a value" · "Empty" (the search button finds words) |
| J4 "Sort by" | Adds Number, Date and Select fields by name, after "Last updated" (Select sorts by option order). Text and Yes or no are not sortable. Empty values sort last in both directions |
| J4 "Group by" (List) | Adds Select fields by name. Sections in option order, then "No {field}" |
| J4 "Lanes" (Swimlanes) | Adds Select fields after "Tag". Lanes in option order, then "No {field}" (lane key `field-{optionId}`, `field-none`). Drag never changes the lane (A61) |
| J14 Table / J17 Columns | Each field is an optional column, off by default, listed after the built-in columns in J18 order. J17 is show/hide only with a fixed order (decisions-log 2026-12-05, M3 challenge 5) |
| J14 cells | Text: first line. Number: formatted. Date: "5 Dec". Select: option name. Yes or no: "Yes" / "No". Empty: "—". Linked tasks: "—" |
| J14 cell editing (Owner and Members) | Select → menu or T23; Date → T5 (field variant); Yes or no → menu "Yes" · "No" (a tap never flips it by accident); Text and Number → T3, scrolled to that row with its field focused |
| J14 header sort | Number, Date and Select headers sort (same setting as J4). Text and Yes or no headers are not buttons |
| J3 bar (9.9) | No quick filters for fields (the filter icon count includes field filters) |
| My Tasks filter | Unchanged. Fields are per project, like tags |
| Saved filters (12.14) | Field filters are saved with the rest. If a field or option is deleted later, that part of the saved filter is dropped quietly and the rest still applies |
| X1 Search and J3 search | Also match Text values and Select option names |
| Calendar (J15) | Plots due dates only (A60). Date fields are not drawn |

Accessibility: J4 field controls use the same chip and radio roles as the built-in sections, with the field name as the group label (single choices are radio groups of rows, as Due; Select options are chips). Table rows add visible field columns to their label ("Cost 1,250"), as 12A.10 requires.

testIDs: `filters.section-fields`, `filters.field-{fieldId}-{optionId|empty|any|yes|no|has-value|before-today|today|this-week|later}`, `filters.sort-field-{fieldId}`, `filters.group-field-{fieldId}`, `filters.lanes-field-{fieldId}`, `table-columns.toggle-field-{fieldId}`; Table header and cells use the existing patterns with column key `field-{fieldId}`.

### 12B.7 Automation rules: the rules

Purpose: let the Owner hand off the small repeated moves ("when all subtasks are done, move it to Done"), with a builder simple enough to read as one sentence. Each rule is **one "When", up to three "Only if" conditions (all must match), and one to three "Then" actions**. No branches, no "or", no scheduled rules, no rules that start other rules.

**When (one per rule)**

| Option | Picks | Starts when |
|---|---|---|
| "A task is created" | — | A person creates a task or subtask here (New task, T3 subtask, Make a copy into this project). Not imported tasks, the next one of a repeat, tasks moved in, starter tasks from a template, or Linked tasks |
| "A task moves to a status" | A status | A person moves a task into that status from another one (drag, picker, circle, Table) |
| "A task is completed" | — | A task enters any Done status from a status that isn't Done (in "Everyone completes", when the task completes) |
| "All subtasks of a task are done" | — | A person completes the last open direct subtask of a task that isn't done. Actions apply to the **parent** |
| "A field changes" | Priority, Due date, Tags, Assignees, or a custom field | A person changes that value (set, change or clear) |

**Only if (0–3; all must match; checked on the task as it is after the change)**

| Option | Picks |
|---|---|
| "Priority is…" | One or more levels, "None" included |
| "Status is…" | One or more statuses |
| "Has the tag…" / "Doesn't have the tag…" | One tag |
| "Is assigned to…" | One person in the project, or "The person who made the change" |
| "Has no assignees" | — |
| "Is a subtask" / "Isn't a subtask" | — |
| "{field} is…" (custom fields) | Select: one or more options or "Empty". Yes or no: "Yes" / "No". Number: "more than", "less than", "equal to" a number, or "Empty" / "Has a value". Date and Text: "Empty" / "Has a value" |

**Then (1–3; run in order)**

| Option | Picks | Notes |
|---|---|---|
| "Move to a status" | A status | Can't be the status the "When" moves into. Never completes a blocked task (skipped, see failures) |
| "Set priority" | A level or "None" | — |
| "Add a tag" / "Remove a tag" | One tag | — |
| "Assign" | "The person who made the change", "The creator", or a person in the project (Owner, Member or Viewer) | Adds; never removes other assignees. Up to 10 assignees (A22): skipped when full |
| "Set the due date" | "Today", "Tomorrow", "In {n} days" (1–365, stepper), "Remove the due date" | Date only, counted from the day the rule runs in the project Owner's time zone. Keeps an existing time of day if set |
| "Set {field}" (custom fields) | A value of that type, or "Clear" | Text and Number take a typed value |
| "Archive the task" | — | Also archives its subtasks, as by hand |

Not offered, on purpose: sending messages, WhatsApp, email (I2 OUT) or web requests (J2 OUT); creating tasks; comments by a rule; deleting; moving to another project; scheduled or overdue-based rules (no extra scheduler job; A78).

**How rules run**

| Topic | Rule |
|---|---|
| Where | On Karyavali's servers, a few seconds after the person's change syncs. Offline changes start rules when they sync |
| Whose changes start rules | **Only people's changes to one task at a time.** Changes made by rules, by the app itself (repeats, Linked task updates, import, template starter tasks) and by Move to project never start rules. This is the loop protection: a rule can't start itself or another rule, so loops are impossible. Footnote in J20 says so |
| Changes to many tasks at once | **Never start rules**, even though a person made them: deleting a status and moving its tasks (J6), changing a status's type (J7), deleting a tag (J8), field or option (J18, J19), "Remove and unassign" (J12) and moving tasks to a new number (P8). Each still writes its normal History. This keeps one settings change from setting off hundreds of rule runs and pushes |
| Several rules | They run from top to bottom (J20 order). Each checks its "Only if" on the task as the earlier rules left it. If two rules set the same thing, the lower one wins |
| Which tasks | Live, unarchived tasks of this project, any level. Never Linked tasks, archived or deleted tasks, or tasks in an archived project |
| Who it acts as | "Automation "{rule name}"" in History and Inbox. The person whose change started it is treated as the actor for notifications: they get nothing (12B.10) |
| Limits | Up to 10 rules per project (on or off). Name 1–40 characters |
| How often | No limit (KD-56, decisions-log 2026-12-24). A rule never pauses because it ran often |

**Failures**

| Case | What happens | Owner sees |
|---|---|---|
| A status, tag, field or option the rule uses is deleted | The rule pauses at once. The J6/J8/J18/J19 delete alerts warn first ("{n} rules use {status}. They'll be paused.") | J20 row "Paused: the status Review was deleted"; Inbox row (16.3); J21 highlights the broken part |
| A person the rule assigns leaves or is removed from the project | The rule pauses. J12's remove alert warns: "{n} rules assign {name}. They'll be paused." | Same |
| An action can't apply this time (task is blocked and the action completes it; 10 assignees already; task already in that status or already has that value; the task was deleted or archived before the rule ran) | That action is skipped; the others still run. Nothing is written for a skipped action | "RECENT RUNS" in J21: "Skipped: HOME-12 is blocked" |
| The rule came from a saved template and named a person (12B.15) | Starts paused in the new project; no Inbox row (the Owner just made it) | J20 row "Paused: choose a person for it"; J21 highlights the person row ("Choose a person.") |
| A paused rule | Never runs. Turning its switch on opens J21 to fix the broken part first; a rule paused before KD-56 with "it ran too often" can be turned on again directly | — |

### 12B.8 J20 Rules

Purpose: the Owner's list of the project's rules. Entry: J5 → "Advanced" → "Rules". Container: push.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | "Rules" | — |
| Floating | "+" (9.8, KD-30) | "Add rule" | → J21 new. Hidden at 10 rules |
| Intro | Footnote, muted | "Rules make changes for you when something happens to a task in {project}." | — |
| List | Rows, run order | Drag handle (Edit mode / always on Android) · name (`body` semibold) · the rule as a sentence (`subhead`, muted, up to 3 lines) · trailing switch | Tap row → J21. Switch turns the rule on/off at once (selection haptic). Long-press: "Edit", "Move up", "Move down", "Turn off" / "Turn on", "Delete" |
| Row, paused | Under the sentence | Alert-triangle icon + "Paused: {reason}" in `--destructive` | Switch shows off; turning it on opens J21 at the broken part |
| Row, waiting | Under the sentence | Clock icon + "Waiting to sync" | Saved on this phone; runs after it syncs |
| List end | Row | "+ Add rule" | Hidden at 10 |
| Footnote | Text | "Rules run from top to bottom, a few seconds after a change is saved. Changes made by rules, imports and settings don't start rules. Up to 10 rules." | — |

Paused reasons: "the status {status} was deleted" · "the tag {tag} was deleted" · "the field {field} was deleted" · "the option {option} was deleted" · "{name} isn't in the project anymore" · "choose a person for it" (from a saved template, 12B.15). "it ran too often" is no longer a reason (KD-56); the text stays for older rules, History and Inbox rows.

**Empty state** (9.5), icon `zap`: "No rules yet" / "Let Karyavali move, tag or assign tasks for you." / button "Add rule". Below it, a section "EXAMPLES" with up to three rows (zap icon · sentence · chevron); tap opens J21 prefilled and unsaved:

| Example | Shown when |
|---|---|
| "When all subtasks are done, move the task to {first Done status}" | Always |
| "When a task moves to {first In progress status}, assign the person who moved it" | The project has an In progress status |
| "When priority changes to Urgent, set the due date to today" | Always |

Delete (swipe or menu): alert "Delete the rule "{rule}"?" / "Changes it already made stay. History keeps a record." / "Delete" (red) · "Cancel".

| State | Shows |
|---|---|
| Loading first time | 3 skeleton rows (rules are a subcollection, cached after the first open) |
| Offline | Works; edited rows show "Waiting to sync" |
| Archived project | Read-only (no switch, no add); footnote "Rules don't run in archived projects." |
| Not the Owner | Pops to J5 (12B.1) |

Accessibility: each row is one element, "Review handoff. When a task moves to Review, assign Amit. On." with actions "Turn off", "Edit", "Move up", "Move down", "Delete"; the switch is also its own control ("Review handoff, on, switch"). Paused rows add "Paused: the status Review was deleted."

testIDs: `project-settings.rules-row`, `rules.screen`, `rules.add`, `rules.add-row`, `rules.row-{ruleId}`, `rules.toggle-{ruleId}`, `rules.paused-{ruleId}`, `rules.waiting-{ruleId}`, `rules.move-up`, `rules.move-down`, `rules.delete-confirm`, `rules.empty-title`, `rules.empty-add`, `rules.example-{subtasks-done|assign-mover|urgent-due}`, `rules.skeleton`, `rules.archived-note`.

### 12B.9 J21 Edit rule

Purpose: build or change one rule as a sentence. Entry: J20 "Add", a J20 row, an example, a paused-rule Inbox row, or (Owner) a History entry made by the rule.

Container: **push**, for new rules too. The editor goes deeper (When, Only if, Then lists, value pickers) and shows recent runs that open tasks; section 7 gives places you go deeper from to push. Nav has "Cancel" and "Save" like other edit forms; leaving with unsaved changes asks "Discard changes?" / "Discard" · "Keep editing". Sub-choices push further in the same stack, with a back arrow in place of "Cancel" and no "Save" (§9.7a); short value lists (8 or fewer) are menus.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title / trailing | "Cancel" · "New rule" or "Edit rule" · "Save" | "Save" disabled until there is a "When" and at least one valid "Then" |
| Paused banner (paused rules) | `Callout`, destructive tone (§15), alert icon | "Paused: {reason}. Fix the highlighted part, then turn it on." | — |
| Summary | `Callout`, neutral tone (§15), with the Rules (lightning) icon so it does not read as a row | The rule as one sentence, live, picked values bold: "When a task moves to **Review**, if priority is **High or Urgent**, assign **Amit** and set the due date to **in 2 days**." Before a "When": "Choose what starts this rule." | Read by screen readers as plain text |
| Field | Text | "Name", placeholder = the start of the sentence | Max 40. Left empty, the rule is saved with the start of the sentence cut at a whole word with "…", within 40 ("When all subtasks are done, move the…"); the placeholder shows the same |
| Section "WHEN" | One row | Value or "Choose" (muted) | → When list (12B.7). Picking "A task moves to a status" or "A field changes" pushes the second list |
| Section "ONLY IF" | Condition rows ("Priority is High or Urgent") with a trailing remove button (label "Remove condition") | — | Tap a row → its value picker. "+ Add condition" → Only if list; hidden at 3 |
| | Footnote | "Optional. All must match." | — |
| Section "THEN" | Action rows, numbered "1.", "2.", "3.", drag handle | — | Tap → value picker. Trailing remove button. "Move up" / "Move down" in the long-press menu. "+ Add action" → Then list; hidden at 3 |
| | Footnote | "Done in this order." | — |
| Section | Switch | "On" | New rules start on |
| Section "RECENT RUNS" (existing rules) | Up to 20 rows: task ID + title · what it did ("Assigned Amit, set due Fri 5 Dec") or "Skipped: {reason}" · relative time | — | Tap → T3 of that task (push). Empty: "It hasn't run yet." |
| Footer (existing rules) | Destructive text button | "Delete rule" | J20 delete alert |

Value pickers: statuses grouped by type (T4 layout), tags with colour dots (T7 layout without "Create"), people (single list of project people: "The person who made the change", "The creator", then members A–Z with roles; no contacts, no "Add by phone number"), priority levels, field options. Multi-pick lists ("is any of") have checkmarks and a "Done" button; single-pick lists apply and pop.

Validation (shown on the affected row, icon + text, and "Save" stays disabled):
- "Choose a status." / "Choose a tag." / "Choose a person." / "Choose a value." (also how a paused rule's broken part is highlighted)
- "The task is already in {status} when this rule starts. Choose another status." (Then "Move to" = When status)
- "This rule changes {thing} twice. Remove one."
- "Enter a number." (Number values)

After "Save": pops to J20; the row shows with the new-item highlight (or "Waiting to sync" offline). No toast.

| State | Shows |
|---|---|
| New from an example | Prefilled; "Save" enabled; title "New rule" |
| Paused | Banner + the broken row highlighted; the "On" switch can't be turned on until it is fixed ("it ran too often" excepted) |
| Rule deleted elsewhere while open | 9.6 pattern: "This rule was deleted" / "It was deleted on another phone." / "Go back" |
| Offline | Works; saves on the phone |
| Archived project | All rows read-only; no "Save" |

Accessibility: the summary card is a text element labelled "Rule: {sentence}". Section headers are headings. Condition and action rows are buttons with "Remove" and reorder actions. Validation lines are announced when they appear. Multi-pick rows are checkboxes.

Platform: inset rounded groups on both platforms (O1, §15). Menus for short lists are native (UIMenu / dropdown).

testIDs: `edit-rule.screen`, `edit-rule.cancel`, `edit-rule.save`, `edit-rule.discard-confirm`, `edit-rule.paused-banner`, `edit-rule.summary`, `edit-rule.name-input`, `edit-rule.when-row`, `edit-rule.when-{created|moved|completed|subtasks-done|field-changed}`, `edit-rule.condition-{index}`, `edit-rule.condition-remove-{index}`, `edit-rule.add-condition`, `edit-rule.condition-type-{key}`, `edit-rule.action-{index}`, `edit-rule.action-remove-{index}`, `edit-rule.add-action`, `edit-rule.action-type-{key}`, `edit-rule.value-{valueId}`, `edit-rule.value-done`, `edit-rule.due-days`, `edit-rule.error-{index}`, `edit-rule.enabled`, `edit-rule.run-{runId}`, `edit-rule.runs-empty`, `edit-rule.delete`, `edit-rule.delete-confirm`, `edit-rule.deleted-state`. Condition keys: `priority`, `status`, `has-tag`, `no-tag`, `assignee`, `unassigned`, `subtask`, `not-subtask`, `field-{fieldId}`. Action keys: `move`, `priority`, `add-tag`, `remove-tag`, `assign`, `due`, `field-{fieldId}`, `archive`.

### 12B.10 Automation in History, Inbox and push

**History (T3, T8).** A rule's changes are History entries like a person's, with the actor "Automation "{rule}"":

| Part | Spec |
|---|---|
| Avatar | 24 pt rounded tile, `zap` icon, `--primary` at 12% (system-style, never a person's face) |
| Sentence | "**Automation "Review handoff"** assigned **Amit**" (16.3 M4) |
| Second line, muted | "After **Karan** moved this to Review" (the change that started it). "After you …" for your own change |
| Grouping | Entries from one run group under the zap tile; never merged with a person's entries |
| Filters (T8) | Each entry appears under its kind (Status changes, Field changes, People) and under "All" |
| Tap | Owner: opens J21 for that rule. Deleted rule: the name stays as it was ("Automation "Review handoff"") and the entry is not tappable; its screen reader label ends "This rule was deleted." Others: not tappable |

**Notifications.** A rule's change notifies exactly as the same change made by a person would (16.3), with these rules:
- The person whose change started the rule is treated as the actor and gets nothing.
- Assignment by a rule sends the "Assigned" push and Inbox row to the new assignee, worded for a rule (16.3 M4).
- A status move or completion by a rule notifies the #7 set; it collapses with the person's own move on the device (12.16, `status-{taskId}`), so "To do → Review (person) → Done (rule)" leaves one notification.
- Changes never notified when people make them (priority, tags, dates, fields, archive) stay silent.
- The Owner gets an Inbox row (no push) when a rule pauses.

testIDs: History entries keep `history.entry-{eventId}`; the zap tile `history.automation-{eventId}`; the second line `history.automation-cause-{eventId}`.

### 12B.11 Import and export: the rules

Purpose: bring work in from Jira or a spreadsheet, and take it out to keep a copy or use elsewhere. Both are rare, deliberate actions, so they live in P1 "Data" and J5 "Data", never in J3.

| Topic | Import | Export |
|---|---|---|
| Formats | CSV (Jira's "CSV (all fields)" export, Karyavali's own CSV, any spreadsheet saved as CSV: UTF-8, comma or semicolon, first row = headers, quoted line breaks allowed) and Karyavali JSON | CSV (one project, or everything as a .zip with one CSV per project) and Karyavali JSON (one file) |
| Jira | The CSV export is the supported Jira path (every Jira user can make one). Jira headers are recognised and mapped automatically; "Custom field (Name)" is read as "Name". Jira JSON from the REST API is not supported in v1 (A82) | — |
| Size | Up to 5 MB and 2,000 tasks (subtasks count) per import | No limit; up to 10 exports per person per day |
| Where it runs | Reading the file, mapping and preview: on the phone, offline. Writing the tasks: on the server (needs a connection), in the background. The file itself never leaves the phone; only the reviewed tasks are sent, and that upload is deleted when the import ends | On the server (needs a connection, because comments and full History aren't on the phone) |
| At a time | One import per person. While one runs, "Import tasks from a file" opens its progress step instead | Any number, within the daily limit |
| Carried | Tasks, subtasks (up to 3 levels), title, notes, status, priority, tags, assignees, due and start dates, checklist (Karyavali files), custom field values, Blocked by / Blocks / Relates to between tasks in the same file | Everything in Import, plus: creator, created and updated dates, archived state, time spent (total in CSV, entries in JSON), and in JSON: statuses, tags, fields, comments (text, author name, date), History and, when the Owner exports, rules |
| Not carried | Comments, History, attachments, time spent, Linked tasks, original creators and dates (the importer is the creator; History records the original ID) | Attachments (their names are listed in JSON), phone numbers, deleted tasks, Linked tasks, task-only tasks of other people's projects, saved filters, pins |
| People | Matched to people you can see: project members and your contacts, by phone number when the file has one, else by exact name (ignoring case and accents) when exactly one person has that name. Every match is shown for checking; unmatched values are left unassigned. Phone numbers in the file are used only for matching (hashed, as in contact matching) and are never saved on tasks, in History or on the server | Names as they appear on your phone (L2). JSON also carries an internal person id per person (no phone numbers) so a re-import into Karyavali can match the same people |
| Notifications | No push. Each matched assignee gets one Inbox row per import ("imported {n} tasks assigned to you") | None |
| Rules | Never run on imported tasks | — |
| History | Each task starts with "**{actor}** imported this from {file} ({original ID})" | Not written (exports are reads) |
| Short IDs | New IDs in the target project. The original ID (Jira key, or the Karyavali ID in the file) stays searchable: Search "Go to ABC-12" finds the task, subtitle "Imported from ABC-12" | IDs as shown |

### 12B.12 P11 Import and export

Entry: P1 → "Data" → "Import and export". Container: push (inside P1's sheet stack on iOS; push on Android). Because P1 is already a sheet on iOS, P12 and P13 opened from here **push inside P1's stack** on iOS instead of presenting a second sheet (section 7: never stack sheets); on Android they open as described in 12B.13 and 12B.14.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title | "Import and export" | — |
| Section "IMPORT" | Row, icon `file-down` | "Import tasks from a file" | → P13. While an import runs, → its progress step (one at a time, 12B.11) |
| | Row (while an import runs, or for 7 days after) | "Importing into {project}… {n}%" with a progress bar · or "Imported {n} tasks into {project}" + "{n} problems" when any · or "The import stopped. {n} of {m} tasks were added." | Running: → P13 progress step. Done: → J3 of that project. Stopped: → P13 with "Try again" |
| | Footnote | "From Jira (Export → CSV, all fields), a spreadsheet saved as CSV, or a Karyavali JSON file. Up to 2,000 tasks." | — |
| Section "EXPORT" | Row, icon `file-up` | "Export a project" | → P12, project chosen inside |
| | Row | "Export everything" | → P12 with "Everything" |
| | Footnote | "Makes a file you can save or send. Attachments and phone numbers aren't included." | — |

States: offline → rows still open their sheets; each says what needs a connection at the step that needs it. No loading state (nothing to fetch).

testIDs: `profile.import-export-row`, `import-export.screen`, `import-export.import`, `import-export.import-status`, `import-export.export-project`, `import-export.export-all`.

### 12B.13 P12 Export (sheet)

Entry: P11 rows; J5 → "Data" → "Export project" (project fixed); the selection bar → "Export" for the ticked tasks (9.9a, KD-64). Container: medium sheet from J5 and the bar; from P11 on iOS, a push in P1's stack (12B.12).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title | "Cancel" · "Export" | — |
| Row | "Project" · name ▾ | Menu (sheet when more than 8) of projects where you are Owner, Member or Viewer, archived included (marked "Archived"). Fixed (no ▾) from J5. Shows "Everything · {n} projects" from "Export everything" | — |
| Row | "Format" segmented | "CSV" · "JSON" | Help line under it changes: CSV "A spreadsheet of tasks. Opens in Excel, Numbers or Google Sheets." · JSON "A full copy with comments and History, for keeping or moving." |
| Switch | "Include archived tasks" | On | — |
| Switch (JSON only) | "Include comments and History" | On | — |
| Footnote | Text | "Names are shown as they appear on your phone. Phone numbers and attachments aren't included." + (Owner, JSON) "Rules are included." | — |
| Primary button | Full width, bottom | "Export" | — |

**After "Export":** the content becomes "Preparing your file…" with a progress spinner and "Cancel". When ready: a file card (file icon · "HOME-2026-12-05.csv" · "84 KB") and buttons "Share" (both platforms; iOS share sheet includes "Save to Files") and, on Android, "Save to device" (system file picker, `ACTION_CREATE_DOCUMENT`). The file is kept on the phone until the sheet closes. File names: one project "{KEY}-{yyyy-mm-dd}.csv|.json"; everything "karyavali-{yyyy-mm-dd}.zip|.json".

**CSV columns** (fixed order; P13 reads the file back: "Status type" sets the type of new statuses, and "Creator", "Created", "Updated", "Archived" and "Time spent (minutes)" are not imported, 12B.11): "ID", "Title", "Status", "Status type", "Priority", "Tags", "Assignees", "Creator", "Due date", "Start date", "Parent ID", "Checklist", "Time spent (minutes)", "Notes", "Created", "Updated", "Archived", then one column per field. Multiple values join with ", ". Dates as `2026-12-05`, times as `2026-12-05 15:00` in the phone's time zone. Checklist as "[x] Chargers; [ ] Medicines". UTF-8 with a byte-order mark (so Excel reads Indian scripts correctly). A text value (title, notes, tag, option, Text field, name) that starts with "=", "+", "-" or "@" gets a leading apostrophe, so a spreadsheet never runs someone's task title as a formula; P13 removes that apostrophe when it reads a Karyavali CSV.

| State | Shows |
|---|---|
| Offline | Under the button: "Connect to the internet to export." Button disabled |
| Failed | "Couldn't make the file. Try again." + "Try again" |
| Daily limit | "You've made 10 exports today. Try again tomorrow." |
| Large export | After 10 s the line adds "Big projects take a minute." |
| Connection lost while preparing or downloading | "Failed" state. "Try again" within 15 minutes reuses the file already made |
| Closed while preparing | Nothing is saved. The daily count goes up only when a file is ready |

Accessibility: "Preparing your file" and "File ready, HOME-2026-12-05.csv, 84 kilobytes" are announced. The sheet doesn't close itself.

Platform: iOS UIActivityViewController; Android Sharesheet plus Storage Access Framework for "Save to device" (no storage permission).

testIDs: `project-settings.export-row`, `export.sheet`, `export.cancel`, `export.project`, `export.project-option-{projectId}`, `export.format-{csv|json}`, `export.include-archived`, `export.include-activity`, `export.start`, `export.preparing`, `export.file`, `export.share`, `export.save-to-device`, `export.offline`, `export.error`, `export.retry`, `export.limit`.

### 12B.14 P13 Import (wizard)

Entry: P11 "Import tasks from a file". Container: on iOS, pushes inside P1's sheet stack (12B.12; each step pushes; Back returns); Android full-screen dialog with a back arrow (J2 rule for large forms). Each step has a step line under the title, `footnote` muted: "Step {n} of {m}", counting only the steps this file needs up to Review ({m} = 3 to 6; steps 1, 2 and 6 always show, 3 to 5 only when needed, and the shown numbers close up, so Review can be "Step 4 of 4"). Before a file is chosen the total is not known, so step 1 reads "Step 1" alone; from then on every step shows the same total (KD-10). Step 7, Importing, has no step line. Leaving after a file is chosen asks "Discard this import?" / "Discard" · "Keep going".

**Step 1 · Choose a file**

| Region | Content | Behaviour |
|---|---|---|
| Nav | "Cancel" · "Import" | Steps 2 to 6: back arrow · "Import" · "Cancel"; step 7: "Close" · "Import" (§9.7a) |
| Body | Icon tile `file-down` · "Bring tasks into Karyavali" / "Choose a CSV file from Jira or a spreadsheet, or a Karyavali JSON file." | — |
| Button | "Choose a file" | System document picker (iOS UIDocumentPicker, Android Storage Access Framework), types `.csv`, `.json` |
| Disclosure row | "How to export from Jira" (expands in place) | "1. In Jira, search for the tasks you want, or open your project's list. 2. Choose Export, then CSV (all fields). 3. Save the file to your phone and choose it here." |
| After choosing | "Reading {file}…" | Then step 2 |

Errors (inline under the button): "This file is empty." · "This file is over 5 MB. Split it and import each part." · "This file has {n} tasks. Import up to 2,000 at a time." · "This doesn't look like a CSV or Karyavali JSON file." · "This Karyavali file is from a newer version. Update Karyavali, then try again." · "Couldn't read this file. Save it again as CSV (UTF-8) and try again."

**Step 2 · Where to**

| Region | Content |
|---|---|
| Detected line | "Jira CSV · 480 tasks" · "CSV · 120 rows" · "Karyavali JSON · {project}, 85 tasks" · "Karyavali JSON · {n} projects" |
| Radio | "A new project" (default) with Name (prefilled: Jira "Project name" column, the JSON project name, or the file name) and Key (derived, J2 rules and errors) |
| Radio | "An existing project" → project row ▾ (projects where you are Owner, unarchived; Personal included, unless it is archived, A2) |
| Footnote | "A new project is the easiest to undo: you can archive it." |
| JSON with several projects | Instead of the radios: a list of the file's projects with checkboxes (all on), each "becomes a new project"; keys are derived and deduplicated |
| Button | "Next" |

**Step 3 · Columns** (CSV only)

| Region | Content | Behaviour |
|---|---|---|
| Intro | "Choose where each column goes." | — |
| Rows | File column name (semibold) · sample "e.g. Fix login button" (muted, 1 line) · trailing target ▾ | Menu: "Title", "Notes", "Status", "Priority", "Tags", "Assignees", "Due date", "Start date", "ID", "Parent ID", "Checklist" (offered only for a column in Karyavali's checklist format), existing fields by name, "New field" (→ type menu: Text, Number, Date, Select, Yes or no; types the column's values can't fill are dimmed with the reason, e.g. "Select" with "More than 20 different values"), "Don't import" |
| Rules | — | Title is required. Several columns may go to Tags (merged). Every other target takes one column: picking a taken target moves it here and sets the other column to "Don't import" (announced: "Status moved from State to Column B"). New fields count toward the 10-field limit ("This project can have 10 fields. Pick fewer new fields.") |
| Section "DATES" (only when dates are ambiguous) | "Dates like 03/04/2026 mean:" segmented "3 April" · "March 4" | Default from the phone's region |
| Footnote | "Columns set to Don't import are left out." | — |
| Button | "Next" | Disabled with "Choose a column for Title." until Title is set |

Automatic mapping (all editable):

| Source header (ignoring case) | Goes to |
|---|---|
| Summary, Title, Name, Task | Title |
| Description, Notes, Details | Notes |
| Status, State, Column, List | Status |
| Priority | Priority |
| Labels (each repeated column), Tags | Tags |
| Assignee, Assignees, Owner, Person | Assignees |
| Due date, Due, Deadline | Due date |
| Start date, Start, "Custom field (Start date)" | Start date |
| Issue key, ID, Key | ID |
| Parent, Parent id, Parent ID, Parent key | Parent ID (matched against the ID column, or Jira's "Issue id") |
| Inward/Outward issue link (Blocks), (Relates) | Relations (not a menu choice; listed in step 6) |
| Checklist (values like "[x] Chargers; [ ] Medicines") | Checklist |
| Status type (Karyavali CSV) | Not a menu choice; used silently, like Jira's "Status Category", to set the types of new statuses in step 4 |
| A column matching an existing field's name | That field |
| Everything else (Issue Type, Reporter, Sprint, Story Points, Comment, Time Spent, Status Category, Created, Updated…) | "Don't import". "Issue Type" offers Tags in its menu first ("Bug", "Story" become tags). "Status Category" is used silently to guess status types in step 4 |

**Step 4 · Values** (when there is a Status or Priority column, or a JSON file goes into an existing project)

| Section | Rows | Default |
|---|---|---|
| "STATUSES" | Each distinct value + count ("In Review · 14 tasks") · trailing target ▾ | New project: "New status", typed silently from Jira's Status Category (To Do → Not started, In Progress → In progress, Done → Done) or from words ("done", "closed", "complete" → Done; "progress", "doing", "review" → In progress; else Not started). Under each value mapped to a new status: a "Counts as done" switch (D5, as J7: on → Done; off → In progress, a guessed Not started is kept); values sharing one new status change together. A value over the 12-status cap reads "New status: {name}". Existing project: the status with the same name (ignoring case), else the first Not started status. Menu: the project's statuses in board order (no type groups), then "New status". Rows without a status go to the first Not started status |
| | Footnote | "Up to 12 new statuses. A new project also gets a "To do" or "Done" status when it needs one." (J6 rule; at 12 the rest must map to existing ones. When no value maps to a Done or Not started status, a "Done" or "To do" status is added and listed here as "Added: Done") |
| "PRIORITIES" (only for values not recognised) | Each value + count · target ▾ "Urgent", "High", "Medium", "Low", "None" | Recognised without asking: Highest, Critical, Blocker → Urgent; High, Major → High; Medium, Normal → Medium; Low, Lowest, Minor, Trivial → Low |
| "OPTIONS" (new Select fields) | Read-only list of the options that will be made, in first-seen order | — |

**Step 5 · People** (when Assignees is mapped or the JSON has assignees)

| Region | Content | Behaviour |
|---|---|---|
| Intro | "Check who each name is." | — |
| Rows | Name as in the file + "{n} tasks" · matched person (avatar 32 + L2 name) with a muted reason "Matched by phone number" / "Matched by name" / "Matched by account" (JSON) · or "Leave unassigned" (muted) | Tap → T10 single-select variant: "Leave unassigned", then "In this project", "On Karyavali", "Not on Karyavali yet" (phone contacts), "Add by phone number". Choosing someone not on Karyavali works as in F2 (task-only access, they see it on sign-up) |
| Switch | "Add these people to {project}" | Off: matched people get task-only access to their tasks (decision #5 revised). On: they join as Members. Hidden for Personal (A21) |
| Footnote | "People get one note in their Inbox about their imported tasks. No push notifications." | — |
| Offline | Line on top: "Connect to the internet to match phone numbers." Name matching still works | — |

Names that look like email addresses never match (Karyavali has no email); they start as "Leave unassigned". A name that fits more than one person (two contacts called Amit) never matches on its own: the row starts as "Leave unassigned" with the muted reason "{n} people are called {name}. Choose one." and the tap opens T10 as usual.

**Step 6 · Review**

| Region | Content |
|---|---|
| Summary card | "{n} tasks · {n} subtasks" / "Into {project}" (or "Into a new project, {name}") / lines only when non-zero: "{n} new statuses", "{n} new tags", "{n} new fields", "{n} relations", "{n} people assigned" |
| Section "FIRST TASKS" | The first 5 tasks as 9.2 rows (status icon instead of circle, priority, tags, facepile, due date) |
| Section "PROBLEMS · {n}" (when any) | Up to 100 lines, then "and {n} more". Each: alert icon + sentence (below) |
| Footnote | "Rules don't run on imported tasks. Comments, attachments, History and time spent aren't imported." |
| Button | "Import {n} tasks" (primary). Offline: disabled, with "Connect to the internet to import." |

Problem sentences: "Row {n} has no title and is skipped." · "Row {n} couldn't be read and is skipped. Check its quotes." · "Row {n}: "{value}" isn't a date. {target} is left empty." · "Row {n}: "{value}" isn't a number. {field} is left empty." · "Row {n}: the title was shortened to 200 characters." · "Row {n}: notes were shortened to 10,000 characters." · "Row {n}: parent {ID} isn't in the file, so it's a top-level task." · "Row {n} is more than 3 levels deep, so it's a subtask of {ID}." · "Row {n}: {n} assignees. Only the first 10 are kept." · "Row {n}: relation to {ID} skipped. That task isn't in the file."

**Step 7 · Importing**

| Region | Content |
|---|---|
| Progress | Linear bar + "Importing… {n} of {m}" |
| Line | "You can close this. Your Inbox will say when it's done." Nav shows "Close" instead of "Cancel" (closing doesn't stop it; there is no cancel once started, because tasks are already arriving) |
| Done | Success icon tile · "Imported {n} tasks" / "Into {project}." + "{n} rows were skipped." when any · buttons "Open project" (primary, closes the sheet and pushes J3) and "Done". Success haptic |
| Stopped (rare; the server retries on its own first) | "Couldn't finish the import." / "{n} of {m} tasks were added." · "Try again" (continues where it stopped, never duplicates) · "Done" |

Accessibility: each step title is a heading and announces "Step 3 of 6, Columns". Column rows read "Summary, example Fix login button, goes to Title. Button." Progress is announced at 25%, 50%, 75% and done, not continuously. Problems are a list. The done state doesn't close itself.

Platform: iOS steps push in P1's sheet stack; once a file is chosen, P1 becomes `isModalInPresentation` and Back from step 2 or swiping the sheet asks to discard. Android full-screen dialog; system back goes to the previous step, and from step 1 closes.

testIDs: `import.sheet`, `import.cancel`, `import.close`, `import.step`, `import.choose-file`, `import.jira-help`, `import.reading`, `import.file-error`, `import.detected`, `import.target-new`, `import.target-existing`, `import.new-name-input`, `import.existing-project`, `import.existing-option-{projectId}`, `import.json-project-{index}`, `import.next`, `import.column-{index}`, `import.column-target-{index}`, `import.target-option-{key}`, `import.new-field-type-{type}`, `import.title-required`, `import.date-order-{day-first|month-first}`, `import.status-{index}`, `import.status-target-{index}`, `import.status-done-{index}`, `import.status-new`, `import.priority-{index}`, `import.person-{index}`, `import.add-people`, `import.phone-offline`, `import.summary`, `import.preview-row-{index}`, `import.problems`, `import.problem-{index}`, `import.start`, `import.offline`, `import.progress`, `import.done`, `import.open-project`, `import.stopped`, `import.retry`, `import.discard-confirm`.

### 12B.15 Templates: the rules

Purpose: start a project already shaped for its job, or reuse the shape of one you made. A template is a project's **structure**, never its people or history.

| Carried | Never carried |
|---|---|
| Statuses (names, types, order), tags (names, colours), fields (names, types, options), rules (a rule that names a specific person, in "Assign" or "Is assigned to…", starts paused until a person is chosen, 12B.7), default completion mode, icon and colour, and optional starter tasks (title, notes, priority, tags, field values, checklist unchecked, subtasks up to 3 levels) | Members, assignees, dates, repeats, comments, History, attachments, time spent, relations, Linked tasks, archived or deleted tasks, pins, saved filters, the key |

**Built-in templates** (in the app, kept with the other i18n-ready strings; localisation itself is OUT, K6; not editable):

| Template | Subtitle | Statuses (type) | Tags | Fields | Starter tasks |
|---|---|---|---|---|---|
| "Home" | "Errands, repairs and bills" | To do (Not started) · In progress (In progress) · Done (Done) | Groceries, Repairs, Bills, Cleaning | — | — |
| "Trip" | "Travel, stays and bookings" | Ideas (Not started) · Planning (In progress) · Booked (Done) | Travel, Stay, Food, Documents | Cost (Number), Booking reference (Text) | "Book travel" · "Book a place to stay" · "Check passports and visas" · "Make a packing list" (checklist: Chargers, Medicines, Documents) · "Plan the first day" |
| "Event" | "Weddings, parties and get-togethers" | To do · In progress · Waiting on others (In progress) · Done | Venue, Food, Guests, Decor | Budget (Number), Vendor (Text), Paid (Yes or no) | "Fix the date" · "Book the venue" · "Make the guest list" · "Send invitations" · "Order food" |
| "Software project" | "Build and ship an app or website" | To do · In progress · Review (In progress) · Done | Bug, Feature, Chore | Platform (Select: Android, iOS, Web) | — |

Built-ins carry no rules (power stays hidden until asked for). Saved templates:

| Topic | Rule |
|---|---|
| Who saves | The project's Owner (J5 → "Data" → "Save as template") |
| Who sees | Only the person who saved it (personal, like Groups). No sharing in v1 |
| Limits | Up to 20 saved templates; name 1–40 characters, unique among yours; up to 50 starter tasks |
| Edit | No editor. Saving again under the same name replaces it (alert). Rename and delete from J22 |
| Using | Creates a normal project; later changes to the template never change projects made from it, and the reverse |
| Offline | Saving and using work offline (starter tasks show "Pending" until sync numbers them) |

### 12B.16 J22 Templates and J23 Template preview (inside J2)

Entry: J2 row "Start from a template" (under Description, above the footnote) → J22 pushes inside the J2 sheet's stack (iOS) or replaces the full-screen dialog's content with a back arrow (Android; section 7).

**J22 Templates**

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Back, title | Back arrow · "Templates" (§9.7a) | — |
| Row | "Blank project" / "To do, In progress and Done." | Check when chosen (default) | Tap: selects and pops |
| Section "STARTERS" | Rows: 40 pt icon (template colour) · name · subtitle · chevron | Built-ins | Tap → J23 |
| Section "YOUR TEMPLATES" (when any) | Same rows; subtitle "{n} statuses · {n} tasks" | Newest first | Tap → J23. Trailing swipe "Delete"; long-press "Rename", "Delete" |

Rename: text-input dialog "Rename template" (12.14 dialog pattern) with one "Done" (no Save, D14: the name autosaves; a taken or empty name never saves), errors "You already have a template called "{name}"." Delete alert: "Delete "{template}"?" / "Projects made from it don't change." / "Delete" (red) · "Cancel".

**J23 Template preview**

| Region | Content |
|---|---|
| Nav | Back · template name |
| Header | 56 pt icon · name · subtitle |
| Section "STATUSES" | Name rows, in order (D5: no type icon) |
| Section "TAGS" | Colour dot chips (when any) |
| Section "FIELDS" | Type icon + name + type label (when any) |
| Section "RULES" (saved templates with rules) | Sentences; footnote "Rules that name a person start paused until you choose one." |
| Section "STARTER TASKS · {n}" (when any) | Titles (with "{n} subtasks" / checklist counts), and a switch "Add starter tasks" (on) |
| Button | "Use template" (primary, bottom) → pops to J2 with the template chosen |

**J2 with a template chosen**

| Region | Change |
|---|---|
| Template row | "Template" · "{template}" with a clear "×" (label "Use a blank project") |
| Name | Filled with the template name only if still empty ("Trip"); the key follows (J2 derivation) |
| Icon and colour | The template's, unless the user already changed them |
| Footnote | Replaced: "Starts with {status list}, {n} tags, {n} fields and {n} starter tasks." (parts at zero left out) |
| Create | One step (works offline): the project, its statuses, tags, fields, rules and starter tasks. J3 pushes; starter tasks appear in the first Not started status with "Pending" IDs until sync. History of each starter task: "**{actor}** created this from the template {template}" |

Accessibility: template rows read "Trip, travel, stays and bookings. Button."; J23 sections are headings; the starter-tasks switch reads its count. "Use template" announces "Trip template chosen" back in J2.

testIDs: `new-project.template-row`, `new-project.template-clear`, `new-project.template-footnote`, `templates.screen`, `templates.blank`, `templates.row-{templateKey}` (built-ins `home`, `trip`, `event`, `software`; saved ones by id), `templates.row-delete-{templateId}`, `templates.rename`, `templates.rename-input`, `templates.rename-error`, `templates.delete-confirm`, `template-preview.screen`, `template-preview.starter-switch`, `template-preview.use`.

### 12B.17 J24 Save as template (sheet)

Entry: J5 → "Data" → "Save as template" (Owner). Container: medium sheet.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading / title / trailing | "Cancel" · "Save as Template" · "Create" (D14: the one Create) | Disabled while the name is empty |
| Field | Text | "Name", prefilled with the project name | Max 40 |
| Section "INCLUDES" | Read-only lines | "Statuses: To do, In progress, Done" · "{n} tags" · "{n} fields" · "{n} rules" (lines at zero left out) | — |
| Switch | "Open tasks as starter tasks ({n})" / "Titles, notes, subtasks, checklists, priority, tags and fields. No people or dates." | Off | Over 50 open top-level tasks: subtitle adds "Only the first 50 are saved." |
| Footnote | Text | "Only you see your templates. People, dates, comments and History are never included." | — |

Save: closes the sheet, success haptic, announcement "Saved as a template". Same name as an existing template: alert "Replace "{name}"?" / "Your old template with this name will be replaced." / "Replace" (red, D15) · "Cancel". 20 templates: inline "You have 20 templates. Delete one in New project → Templates first."

testIDs: `project-settings.save-template-row`, `save-template.sheet`, `save-template.cancel`, `save-template.save`, `save-template.name-input`, `save-template.name-error`, `save-template.include-tasks`, `save-template.replace-confirm`, `save-template.limit`.

### 12B.18 Other M4 changes to existing screens

| Screen | Change |
|---|---|
| J5 Project settings | Owner only, new section "Advanced" before "Tasks": "Fields" (value "{n}" or "None") → J18; "Rules" (value "{n} on" or "None"; "{n} paused" in `--destructive` with icon when any) → J20. New section "Data" after "Tasks": "Export project" (everyone who can see the project) → P12; "Save as template" (Owner) → J24. Hidden on Personal: nothing (Personal can have fields, rules, export and templates) |
| J2 New project | Row "Start from a template" (12B.16) |
| P1 | "Data" → "Import and export" → P11 (already listed in 10 P1 as M4) |
| T3 Task detail | Field rows after Assignees (12B.5). History: automation entries (12B.10), field entries, "imported this from…", "created this from the template…" (16.3) |
| T5 Date picker | Field variant: header = field name, no time, no Repeat (12B.5) |
| T8 Full history | Field entries under "Field changes"; automation entries under their kind and "All" |
| J4 Filter and sort | "Fields" section; field sorts; Select fields in Group by and Lanes (12B.6) |
| J14 / J17 | Field columns (12B.6) |
| J16 Swimlanes | Lanes by a Select field (12B.6) |
| J6 Statuses | Delete alert adds "{n} rules use {status}. They'll be paused." |
| J8 Tags | Delete alert adds "{n} rules use this tag. They'll be paused." |
| J12 Members | Remove alert adds "{n} rules assign {name}. They'll be paused." |
| J13 Member history | Owner sees a filter menu "All" · "People" · "Fields and rules"; field and rule definition events (16.3 M4) show under the last two |
| T16 Make a copy | Footnote adds "Fields {project} doesn't have are left out: {fields}." |
| T19 Move confirmation | Line after Tags: "Fields {project} doesn't have are removed: {fields}." |
| Repeat (12A.14) | The next task also copies field values |
| X1 Search | Matches Text field values, Select option names and imported original IDs ("Imported from ABC-12") |
| I1 Inbox | New rows: assigned or moved by a rule, rule paused, imported tasks assigned to you, import finished or stopped (16.3) |
| P7 Notifications | No new switches. Rule-made assignments and status moves use "Assignments" and "Status changes" |
| 9.1 Card / 9.2 Row | No change (fields never on cards, D12) |

---

## 13. Where M2–M4 features will live

Rule: a feature appears only in the milestone that ships it. No disabled "coming soon" controls, no empty sections. Each feature extends a place that already exists.

| Feature | Milestone | Entry point | What appears |
|---|---|---|---|
| Members and roles | M2 | J5 People section → "Members"; facepile in the J3 nav bar once 2+ members (12.15) | J12 |
| Invite / dormant assignee | M2 | People picker; inline banner on task | F2 |
| Multi-assignee and completion mode | M2 | Assignees row in T3 (and the new-task draft); J5 default | Second line under Assignees; per-person lines with "Mark done" in "Everyone completes"; the circle becomes a progress ring (12.4.2) |
| Task-only access, "Unassign me" | M2 | Automatic when assigning a non-member; T3 ⋯ → "Unassign me" | Header note in T3; task-only tasks in My Tasks, Search, Inbox (12.4.9) |
| Comments, mentions, threads, reactions | M2 | T3 activity becomes "Comments · History" | Composer, long-press menu |
| Relations, Blocked badge | M2 | T3 "Add details" → "Relation"; card meta row | T12, badge, T13 |
| Attachments, cover | M2 | "Add details" → "Attachment"; composer paperclip; attachment menu "Set as cover" | Thumbnail grid; T14 viewer; card cover and T3 hero |
| Push, Inbox, reminders | M2 (M2b) | Inbox tab; P7 | I1 |
| Share on WhatsApp | M2 (M2b) | T3 nav bar "Share"; invite banner | T11 |
| Number change prompt | M2 | Automatic on contacts refresh; Inbox item | P8 |
| Saved filters | M2 | J4 "Save filter"; My Tasks view menu "Save current view" | Named chips at the start of the J3 chips row; "Saved filters" section in the My Tasks menu |
| Global search | M2 | Search tab (unchanged place) | Adds tasks assigned to you in other people's projects, and assignee names (12.15) |
| Dormant first sign-in | M2 | My Tasks after O5 | One-time welcome card; pre-filled Inbox (12.13) |
| Linked task | M3 (12A.2–12A.6) | T3 ⋯ → "Show in another project"; J3 ⋯ → "Add a task from another project" | T15 / T17, one-time T18 warning; card with layers icon and "{project} · {status}"; Linked task T3 with "Open original"; "Also shown in {n} other projects" on the original |
| Move, Copy (+ Clones relation) | M3 (12A.7, 12A.8) | T3 ⋯ → "Move to project", "Make a copy" | T15 Move mode + T19 alert; T16 sheet; "Clones" / "Cloned by" groups in Relations |
| Table, Calendar, Swimlanes | M3 (12A.9–12A.12) | Segmented becomes "Board · List · More ▾" | J14, J15, J16 inside J3; last view remembered per project; J4 "Lanes" |
| Time spent | M3 (12A.13) | "Add details" → "Time spent" | Row "Time spent · 2h 30m" → T20 sheet; Table column |
| Recurring tasks | M3 (12A.14) | T3 "Repeat" row (KD-86) | T21 / T22; repeat icon in card meta; "Next one" line on completed tasks |
| Daily digest | M3 (12A.15) | P7 "Daily summary" + "Time" | Inbox row each morning (push optional, quiet); tap lands on My Tasks |
| Presence | M3 (12A.16) | T3 nav bar: small facepile "Amit is here" | Live avatars, "Here now" menu, no extra screen |
| Groups | M3 (12A.17) | People picker section "Groups"; P1 → People → "Groups" | P9 / P10; group rows that add several people at once; T10 Group mode |
| Custom fields | M4 (12B.2–12B.6) | J5 "Advanced" → "Fields" (Owner) | J18 / J19; rows in T3 Properties after Tags and Assignees (before Start date); J4 "Fields" section and field sorts; optional Table columns; Select fields as Group by and Lanes. Never on cards |
| Automation rules | M4 (12B.7–12B.10) | J5 "Advanced" → "Rules" (Owner) | J20 / J21 (When → Only if → Then); History entries with the "Automation "{rule}"" actor and a zap tile; rule-made assignments and moves notify as usual; Owner's Inbox row when a rule pauses |
| Import, export | M4 (12B.11–12B.14) | P1 "Data" → "Import and export"; J5 "Data" → "Export project" | P11; P12 export sheet → system share sheet / "Save to device"; P13 import wizard (file, where to, columns, values, people, review) |
| Templates | M4 (12B.15–12B.17) | J2 → "Start from a template"; J5 "Data" → "Save as template" (Owner) | J22 list (Blank, 4 starters, your templates) → J23 preview → back to J2; J24 save sheet |

---

## 14. Interaction details

### 14.1 Gestures

| Gesture | Where | Result |
|---|---|---|
| Tap | Card / row | Open task (push) |
| Long-press (300 ms) then move | Card / row (Manual sort) | Drag |
| Long-press and release | Task card / task row | Selects it (9.9a). Calendar rows keep their menu |
| Long-press and release | Project row | Context menu (iOS: native context menu with preview; Android: popup menu anchored to the item) |
| Swipe left/right on board content | Board | Page between columns (snap) |
| Swipe on row | List view, My Tasks, Projects | Swipe actions (9.2) |
| Edge swipe / back gesture | Everywhere pushed | Back. Android 14+: predictive back animation supported; sheets close with predictive back too |
| Swipe down on sheet | Sheets | Dismiss (drafts kept) |
| Tap active tab | Tab bar | Scroll to top, then pop to root |
| Pinch | T14 Attachment viewer only | Zoom (double-tap also zooms; actions for screen readers) |
| Pull to refresh | — | Not used (data is live). Exception: P3 People ("Refresh contacts" also as a button) |
| Two-axis scroll (M3) | J14 Table | Vertical and horizontal, axis-locked per gesture; header row and Task column stay pinned |
| Swipe left/right on the grid (M3) | J15 Calendar | Previous / next month (week strip at accessibility text sizes) |
| Scroll agenda up (M3) | J15 Calendar | Month grid collapses to the selected week; back to top expands it |
| Long-press row, drag onto a day (M3) | J15 Calendar | Sets the due date; release without moving opens the row menu with "Change due date" |
| Tap lane header (M3) | J16 Swimlanes | Collapse / expand that lane in every column |
| Long-press and drag a row (M4) | J18 Fields, J19 options, J20 Rules, J21 actions | Reorder; "Move up" / "Move down" in the long-press menu and as screen reader actions |
| Tap a Yes or no row (M4) | T3 | Toggles the switch (whole row is the target) |

Drag details: auto-scroll vertically within 48 pt of the column's top/bottom edge; auto-page horizontally within 24 pt of the screen edge after 400 ms dwell; dropping outside any column cancels and springs back.

### 14.2 Haptics

Use expo-haptics; respect the system setting (iOS "System Haptics", Android "Touch feedback").

| Moment | iOS | Android |
|---|---|---|
| Card lifted for drag | Impact light | `LONG_PRESS` / `GESTURE_START` |
| Target column changes while dragging | Selection | `SEGMENT_TICK` / `CLOCK_TICK` |
| Card dropped | Impact medium | `GESTURE_END` |
| Task completed | Notification success | `CONFIRM` |
| Blocked warning, wrong OTP | Notification warning / error | `REJECT` |
| (Quick add removed, D7/D8: a new task has no haptic) | — | — |
| Toggle, segmented change | Selection | `CLOCK_TICK` |
| Linked task dropped where it can't go; card dropped in another lane (M3) | Notification warning | `REJECT` |
| Task dropped on a calendar day (M3) | Impact medium | `GESTURE_END` |
| Project ticked in T15 / task ticked in T17, time logged (M3) | Impact light | `CONFIRM` (light) |
| Copy made, move finished (M3) | Notification success | `CONFIRM` |
| Rule switched on/off, Yes or no field toggled, template chosen (M4) | Selection | `CLOCK_TICK` |
| Import finished, template saved (M4) | Notification success | `CONFIRM` |
| Export file ready (M4) | Impact light | `CONFIRM` (light) |

No haptics on scroll, page snaps, or navigation.

### 14.3 Animation (subtle)

| Element | Animation | Duration | Reduce Motion |
|---|---|---|---|
| Push / pop | Platform default | System | System (crossfade) |
| Sheet present | Platform default | System | System |
| Completion circle | Fill + check stroke draw | 180 ms | Instant fill |
| Completed row leaves | Wait 1.5 s, then height collapse + fade | 220 ms | Fade only |
| Card lift | Scale 1.0 → 1.03, shadow in | 150 ms | Shadow only |
| Card drop | Spring (damping 18, stiffness 220) | ~220 ms | Instant place |
| New card appears | Fade + 4 pt slide, brief `--primary` 8% highlight that fades over 1 s | 220 ms | Highlight only |
| Pending ID → real ID | Crossfade | 200 ms | Instant |
| Wrong OTP | Horizontal shake 3 cycles, 6 pt | 300 ms | None (colour + icon + text still shown) |
| Theme change | Crossfade | 200 ms | Instant |
| FAB first-run pulse | One scale pulse 1.0 → 1.08 → 1.0 | 600 ms | None |
| Presence avatars arrive / leave (M3) | Fade | 200 ms | Instant |
| Lane collapse / expand (M3) | Height change + chevron rotation | 200 ms | Instant |
| Calendar grid collapse (M3) | Follows the scroll position (no timed animation) | — | Snaps between month and week |
| Linked task follows the original to another status (M3) | Card fades out of the old column and in at the new one, with the new-card highlight | 220 ms | Highlight only |
| Moved task: breadcrumb and ID change (M3) | Crossfade | 200 ms | Instant |
| Field row added / removed in T3 while open (M4) | Fade, with the new-item highlight on add | 220 ms | Highlight only |
| Rule-made change arriving (M4) | Same as any live change from another person (no special effect) | — | — |
| Import progress bar (M4) | Linear fill as rows are written | Live | Steps in 25% jumps |

Easing: iOS-like spring for physical moves; standard ease-out (0.2, 0, 0, 1) for fades. Nothing loops.

### 14.4 Keyboard

- Use react-native-keyboard-controller so sheets and composers ride on the keyboard on both platforms.
- New task (T2 draft): keyboard up on open with the title focused; Return ends editing (and writes the task).
- Task title edit: Return commits. Description: Return is a newline; "Done" on the accessory bar commits.
- Forms (O2, O5, J2): primary button attached above the keyboard; "Next" moves between fields; last field's Return submits.
- Tapping outside a field in detail dismisses the keyboard and saves (no explicit Save in detail; everything autosaves).
- Hardware keyboards: Return ends the title edit (a new task is written); Escape closes sheets (free with native sheets). No custom shortcuts (K5 OUT).
- Focus never ends up hidden behind the keyboard, the FAB or the composer (WCAG 2.4.11).

### 14.5 Autosave and confirmation

- Task detail edits save on change (each field change = one write = one History entry). Typing in title/description saves on blur or after 1 s pause.
- No "Save" buttons (D14). Editing something that exists saves by itself: text after an 800 ms typing pause, on blur and when the screen or sheet closes; choices on tap. An emptied required name goes back to the saved one with "A {thing} needs a name. It's back to {name}." Shared hook `useAutosaveText` (Project settings, Edit profile, Edit status, tags, Edit field, groups, rename dialogs). Creating something keeps one "Create" / "Add" ("Save filter" keeps "Save" in its name dialog: it creates the filter). Rename dialogs and sheets have one "Done". Kept: the rule editor's "Save" (a half-built rule would run) and the comment edit's send ("Update comment").
- D15 (wave 3): every delete, remove, leave and archive asks first with a red action (`useConfirm` / ConfirmDialog, or a native alert with a destructive button), incl. archive task, archive done tasks, delete a checklist item, remove a relation, remove a person from a group, delete any saved Select option, remove a file that didn't upload, remove photo and replace a template. Not asked: view, lane, column and role changes, unticking in a picker (Linked task, people), "Unassign me" keeps its plain confirm. Older rules below stay where they don't conflict.
- Confirmation alerts only for: delete, archive project, sign out, delete status/tag, change project key, complete while blocked. M2 adds: delete comment, delete attachment, complete for everyone, unassign me, remove from project, leave project, make owner. Role changes, relations, reactions and cover changes do not confirm (quick to reverse, and History records them). M3 adds: the one-time Linked task warning, move to project, remove a Linked task, delete a time entry, delete a group. M3 does not confirm: adding a Linked task after the first time (untick in the same sheet), making a copy (it opens, and can be deleted), repeat changes, removing a person from a group, view, lane and column changes. M4 adds: delete a field, delete a Select option that tasks use, delete a rule, discard rule or field changes, discard an import after choosing a file, replace or delete a template. The import Review step is the import's confirmation (no extra alert). M4 does not confirm: field values, turning a rule on or off, reordering fields, options or rules, renaming, starting an export, choosing a template.

---

## 15. Platform differences (iOS and Android)

| Element | iOS | Android |
|---|---|---|
| Tab bar | UITabBar via native tabs; Liquid Glass on iOS 26; search tab role for Search | Material 3 navigation bar, active indicator pill, labels always shown |
| Headers | Large titles collapsing to inline; pushed, create and edit screens per §9.7a | Top app bar (medium → small on scroll); pushed, create and edit screens per §9.7a, titles in title-large |
| Back | "‹ Previous title", edge swipe | "←" icon, system back and predictive back gesture |
| Create | Floating "+" (glass tinted on iOS 26) | Material FAB, same position |
| Context menu | Native UIContextMenu with preview | Popup menu anchored to the item |
| Menus (status, priority, overflow) | UIMenu pull-down | Dropdown menu |
| Sheets | UISheetPresentationController detents (medium, large), grabber | Material modal bottom sheet with drag handle; full-screen dialog for large forms (J2). Both: one `SheetHeader` (title left, × or a text action at the end) and the same raised surface (§7, KD-10.6) |
| Alerts | UIAlertController (destructive in red) | Material 3 dialog (destructive text button in error colour) |
| Date picker | Inline UIDatePicker in a sheet | Material 3 date picker inside the sheet |
| Segmented control | UISegmentedControl look | The same control as iOS (as built; see the KD-10.9 note under this table), not Material 3 segmented buttons |
| Switches | UISwitch | Material 3 switch |
| Lists | Inset rounded groups (O1), chevrons on navigation rows, highlight on press | Inset rounded groups (O1), no chevrons, ripple on press |
| Press feedback | Highlight (surface darken) | Ripple |
| Text fields | Rounded fields | Outlined text fields (Material 3) with floating label |
| Typography | SF Pro (system), Dynamic Type text styles | Roboto (system), Material type scale with font scale |
| Icons | Tab bar: SF Symbols. Content: Lucide | Tab bar: Material Symbols. Content: Lucide |
| OTP autofill | `oneTimeCode` suggestion above keyboard | SMS Retriever / User Consent API; Phone Number Hint API on O2 |
| Contacts | Full / Limited (iOS 18) / Denied | Granted / Denied / "Don't ask again" |
| Notifications permission | Explained first (O6, then in context) | Android 13+ runtime permission, same |
| Photo picker | PHPicker (no permission) | Android Photo Picker (no permission) |
| Share fallback | UIActivityViewController | Android Sharesheet |
| System bars | Status bar style follows theme | Edge-to-edge, transparent status and navigation bars |
| Haptics | Core Haptics styles | HapticFeedbackConstants (14.2) |
| Comment long-press (M2) | Context menu with a reaction bar above the preview (Messages style) | Modal bottom sheet: reaction row, then the action list |
| Text-input dialog (M2, Save filter) | UIAlertController with a text field | Material 3 dialog with an outlined text field |
| Push (M2) | `threadIdentifier` per task; foreground presentation badge only; app icon badge = unread Inbox rows | Five notification channels (12.16); group per task; launcher dot from the system |
| File preview (M2) | Quick Look | "Open with" chooser (FileProvider) |
| Save image (M2) | Photos add-only permission on first save | MediaStore to Pictures/Karyavali, no permission (Android 10+) |
| Non-dismissable sheet (M2, P8) | `isModalInPresentation` | `cancelable=false`; system back = "Decide later" |
| Notification settings (M2) | P7 only | P7 plus "More settings" to the system channel settings |
| "More ▾" view menu (M3) | UIMenu from the segment | Dropdown menu anchored to the segment |
| Table view (M3) | Plain list look, hairline separators, highlight on press | Full-bleed, ripple on press |
| Calendar view (M3) | Calendar app month look; week start `Calendar.current.firstWeekday` | Material 3 date-grid look; week start from the locale |
| Presence pill (M3) | Centred title view in the nav bar (on glass in iOS 26) | Title area of the top app bar, after "←" |
| Pushes inside a sheet (M3, T21/T22) | The sheet's own navigation stack | Sheet content replaced, with a back arrow; system back returns to T5 |
| Time picker (M3, Daily summary) | Compact time picker in a popover | Material 3 time picker dialog |
| Daily summary push (M3) | `interruption-level: passive`, own thread | "Daily summary" channel, low importance (no sound) |
| Duration fields (M3, T20) | Number pad | Number keyboard |
| Number field values (M4, T3) | `decimal-pad` keyboard | Number keyboard with decimal separator |
| Yes or no field (M4) | UISwitch on the row | Material 3 switch on the row |
| Rule editor, Fields, Rules (M4) | Inset rounded groups (O1); pushes | Inset rounded groups (O1); pushes |
| Import wizard (M4, P13) | Steps push in P1's sheet stack; modal once a file is chosen | Full-screen dialog; system back = previous step |
| File pickers (M4) | UIDocumentPicker (import); UIActivityViewController with "Save to Files" (export) | Storage Access Framework open / create document; Android Sharesheet. No storage permission on either |

**Grouped lists, the same on every platform (KD-10 decisions, 2026-12-19).** The owner confirmed five calls from the UI audit (`design/ui-audit-2026-12.md` §6); details and values in `design-tokens.md`.

| # | Decision | Where it is specified |
|---|---|---|
| O1 | Lists of rows sit in **inset rounded groups on iOS, Android and the web**: 16 gutter, `--card` fill, radius 16, first and last rows clipped to the group. This replaces the v1 "iOS inset grouped / Android full-bleed" split in the table above and in §12 (Inbox, Members, Rule editor). **Board, Table and the Calendar grid stay edge to edge**: they are canvases that scroll in two directions. Press feedback still differs by platform (highlight on iOS, ripple on Android and the web) | design-tokens §7.1 |
| O2 | Rows inside a group are separated by **inset hairlines** that start at the text column; none above the first row or below the last | design-tokens §7.1 |
| O3 | Corner radii are **6 / 12 / 16 / full** only (badge, control, group, pill); 10 is retired. Groups are 16, matching Settings | design-tokens §6 |
| O4 | **Leading row icons are muted grey everywhere**, Settings included; `--primary` is kept for "Add …" rows, links and selected checks | design-tokens §2.1 |
| O5 | The **toolbar search field** uses the decorative `--border` hairline, like the filter and sort buttons beside it; form text fields keep the 3:1 `--input` outline; the 2 pt focus ring stays on both. Built as one `SearchField` (KD-10.3), also used by every picker that searches; on sheets its `--card` fill is remapped above the sheet surface (design-tokens §7.2) | design-tokens §2.1, `theme/contrast-pairs.ts` |

**Segmented control, the same on every platform (KD-10.9, 2026-12-19).** One cross-platform control in the UISegmentedControl look: a `--muted` track with a 4 inset and the selected segment raised on it. The selected segment uses `--segment-selected`: white with a soft shadow in light, a grey lighter than the track in dark (never darker than what it sits on, audit P5), and its label is semibold `--foreground` (the others `--muted-foreground`). Track and segments are both radius 12. The Board / Swimlanes status strip follows the same label logic with its 2 pt `--primary` underline (§11 J3). Details: design-tokens §2.2, §6, §7.

**Callouts: one layout for banners and info cards (KD-10.10, audit F9, 2026-12-19).** Every banner and info card is a `Callout` (`apps/mobile/src/components/callout.tsx`), the same on every platform: radius 16, 16 padding, no outline (P6), at the 16 gutter; a leading 20 icon that scales with text; then the title (`headline`, a heading), the text (`subhead`; muted under a title) and the actions in one column; an optional 48 dp "×" at the top right. At most one filled button, the action the card asks for ("Allow contacts", "Turn on notifications", "Open Settings", "Add by phone number" when contacts are off); every other action is a text button in `--primary` whose label lines up with the text. Tones: **neutral** (`--card` fill, muted icon) for notes and invitations, **primary** (`--primary-tint`, primary icon) for something to go to, **destructive** (`--destructive-tint`, red icon) for something stopped or refused. On a sheet the neutral fill is the sheet's raised group fill (design-tokens §7.2), so the People picker card reads there. Used by: Inbox "Notifications are off", the My Tasks welcome card (12.13), P7 "Get notified" / "Notifications are off", both "See who's on Karyavali" cards (P3 and the People picker, no icon so the KD-27 text stays within two lines), the invite banner (12.4.3), the rule editor's paused banner and summary, the Linked task header note and refused row (12A.6), and Search "Go to HOME-12". Details: design-tokens §7.3.

Engineering note: React Native Reusables components are cross-platform by default. For the items above where platforms differ (menus, date pickers, sheets, segmented control, switches, tab bar), prefer native implementations (expo-router native tabs, @expo/ui or zeego-style native menus, platform date pickers) and use Reusables for content components (buttons, chips, inputs, cards, dialogs).

---

## 16. Microcopy

### 16.1 Voice rules

- Plain, friendly, short. Talk to "you". Sentence case everywhere except section headers (uppercase by style, written in sentence case in strings).
- Buttons say what happens: "Delete", "Send code", "Complete anyway". Never "OK" or "Yes".
- Errors say what happened and what to do, without blame: "That code didn't work. Check it and try again."
- No exclamation marks, no emoji, no "Oops". No technical words: never "sync error", "permission denied", "network", "server". Use "save", "connect", "turn on".
- Glossary words only: Project, Task, Subtask, Status, View, Relations, Linked task, History, People, Not on Karyavali yet, Owner, Member, Viewer, Assignee, Creator, Tags, Priority, Due date, Start date, Checklist, Comments, Attachments, Share, My Tasks. Never: board (as a screen name), ticket, issue, sprint, backlog, epic, watcher, workflow.
- Dates: "Today", "Tomorrow", "Yesterday", weekday for the next 6 days ("Fri"), else "Fri 5 Dec"; year only when not the current year. Times in the device's 12/24-hour setting.
- All strings go through i18n keys. The app speaks English, Hindi, French and German (D16); strings are written in English and translated per `engineering/i18n.md`. Stored data (Status, template, task and project names) is never translated.
- Every string with a count uses the i18n plural form: "1 task" / "2 tasks", "1 person" / "2 people", "1 of 3 done". Never "1 tasks" or "task(s)".

### 16.2 Strings by screen

| Screen / place | Key moment | String |
|---|---|---|
| O1 | Subtitle | Plan tasks and share them with the people in your phone. |
| O1 | Features | Projects at a glance · See every task by status, in your own columns. / Your contacts are your team · Assign tasks to anyone in your phone. / Works offline · Everything saves on your phone first. |
| O1 | Legal | By continuing, you agree to the Terms and the Privacy Policy. |
| O1 | Button | Continue |
| O2 | Title / body | Your phone number / We'll text you a code to confirm it's you. Carrier rates may apply. |
| O2 | Button / loading | Send code / Sending… |
| O2 | Errors | Check the number. It looks too short. · Check the number. It looks too long. · You're offline. Connect to the internet to get a code. · Too many tries. Try again in {n} minutes. · We couldn't send the code. Try again. |
| O3 | Title / search / empty | Country / Search countries / No countries match "{q}" |
| O4 | Title / body | Enter the code / Sent to {phone}. Change |
| O4 | Resend | Resend code in {m:ss} · Resend code · Code sent |
| O4 | Status | Checking… · That code didn't work. Check it and try again. · This code has expired. · Send a new code · Too many wrong codes. Try again in {n} minutes. · You're offline. Connect to check the code. |
| O5 | Title / body | Your profile / Your name and photo are shown to people you work with. |
| O5 | Controls | Add photo · Change photo · Take photo · Choose photo · Remove photo · Name · Done |
| O5 | Error | Enter your name. |
| O6 | Language | Choose your language / You can change it any time in Settings → Language. / Next |
| O6 | Contacts | Find people in your contacts / text in O6 / Allow contacts · Not now |
| O6 | Notifications | Know when you're needed / text in O6 / Turn on notifications · Not now |
| Shell | Offline / syncing | Offline · Changes are saved on this phone / Syncing… |
| Shell | Tab labels | My Tasks · Projects · Inbox · Search |
| T1 | Empty first run | Add your first task / Tasks assigned to you and your own personal tasks show up here. / Add your first task |
| T1 | All done | All done / Nothing left on your plate. Enjoy it. |
| T1 | Sections | Pinned · Overdue · Today · Upcoming · No due date · Completed today · {n} |
| T1 | Filter and Sort | Show · Mine · Created by me · Project · People · Tasks they created or are also assigned to. · Any · {n} selected · Search projects · Search people · No matches · Archived · A project you can't see · Completion · All · Not done · Sort by · Due date · Priority · Group by · By due date · By project |
| J1 | Hint (once) | Make a project for home, work or a trip. Tap +. |
| J1 | Empty | No projects / Projects hold your tasks. Start one for home, work or a trip. / New project |
| J1 | Row subtitle | {n} open · updated {time} |
| J1 | Row subtitle, a project with own tasks only (KD-79, KD-103) | Shared tasks · {n} open |
| J3 | A project with own tasks only, without a task (KD-103) | No tasks for you right now / Tasks assigned to you in this project show up here. |
| J13 | Assigned, so in the project (KD-103) | {actor} assigned {name} a task, so they're in the project now · without someone to name: {name} is in the project now, with own tasks only |
| J1 | Archived row | Archived projects |
| J2 | Title / buttons | New project / Cancel · Create |
| J2 | Fields | Name · Key · Used in task IDs, like HOME-12. · Description (optional) · Icon and colour |
| J2 | Footnote | Starts with To do, In progress and Done. You can change these later. |
| J2 | Errors | You already use {KEY}. Try another key. · Use 2 to 5 letters. · Start with a letter. |
| J2 | Discard | Discard this project? · Discard · Keep editing |
| J3 | Segments / chips | Board · List / Filter · Due soon · Overdue · High priority |
| J3 | Empty project | No tasks yet / Add a task to get started. / Add task |
| J3 | Empty column | No tasks |
| J3 | Column footer | + Add task |
| J3 | Ghost column | + Add status |
| J3 | No results | No matching tasks / Try a different word or clear filters. / Clear filters |
| J3 | Sorted note | Sorted by {sort}. Drag to reorder is off. |
| J3 | Archived | This project is archived. Unarchive |
| J3 | Viewer | You can view this project. |
| J3 | Column menu | Rename · Change type · Move left · Move right · Add status after · Delete status · Archive all done tasks |
| J3 | Archive all done | Archive {n} done tasks? / They move to Archived tasks. You can restore them anytime. / Archive · Cancel |
| J4 | Sections | Sort by · Manual · Due date · Priority · Created · Last updated · Order · Ascending · Descending · Group by · Completion · All · Not done · Done · Priority · Due · Tags |
| J4 | Footer | Reset · Save filter · Show {n} tasks · Show 1 task · No tasks match |
| J5 | Key change | Change key to {KEY}? / Task IDs will show as {KEY}-12. Old IDs won't work in search. / Change key · Cancel |
| J5 | Archive project | Archive {project}? / It moves to Archived projects. You can unarchive it anytime. / Archive · Cancel |
| J6 | Rule | Every project needs a status where tasks start and one that counts as done. |
| J6 | Delete status | Delete {status}? / {n} tasks are in {status}. Move them to: / Delete and move · Cancel |
| J7 | Counts as done | Counts as done · Tasks here count as complete in My Tasks and progress. · Position · First · After {status} |
| J8 | Delete tag | Delete tag "{tag}"? / It will be removed from {n} tasks. / Delete · Cancel |
| J9 | Empty | No archived tasks / Archive done tasks to keep your project tidy. They wait here. |
| J10 | Empty / Viewer | No deleted tasks / Deleted tasks can be restored from here. · Only Owners and Members can restore tasks. |
| T2 | Title placeholder | New task |
| T2 | Project menu | Project (title) · {project name} (Personal by its name, KD-2) · You have no other projects to add tasks to. You can make one in Projects. |
| T2 | Archived project | {project} is archived, so this task won't be saved there. / Unarchive · "{title}" wasn't saved because {project} is archived. (toast) |
| T2 | A11y labels | New task ("+") · Add another task (header "+") |
| T3 | Rows | Due date · Priority · Tags (when set) · Assignees · Start date · Add · None |
| T3 | Add details menu | Tags (KD-4) · Subtask · Checklist · Start date · Relation · Attachment · Time spent |
| T3 | Placeholders | Add notes · Add subtask · Add item · Add details |
| T3 | Section headers | Subtasks · {n} of {m} / Checklist · {n} of {m} / Relations / History |
| T3 | Menu | Pin · Unpin · Copy task ID · Archive · Delete |
| T3 | Errors | A task needs a title. · Subtasks can go 3 levels deep. · Couldn't save your changes. · Copy my changes · Dismiss |
| T3 | Archived | This task is archived. Unarchive |
| T3 | Delete | Delete this task? / It will be removed for everyone. Owners and Members can restore it from Deleted tasks. / Its {n} subtasks will be deleted too. / Delete · Cancel |
| T3 | Footer | Created by {name} · {date} |
| T3 | Pending | Pending · Waiting to sync |
| T5 | Quick options | Today · Tomorrow · Next week · No date · Add a time · Start date is after the due date. |
| T7 | Field / create | Search or create tag / Create "{text}" |
| T8 | Filter | All · Status changes · Field changes · Comments · People |
| X1 | Placeholder / scopes | Tasks, projects, IDs / All · Not done · Done · Archived |
| X1 | Empty / none | Search your tasks / Find tasks and projects on this phone. · No results for "{q}" / Check the spelling or try another word. |
| X1 | Recent / jump | Recent · Clear · Go to {ID} |
| X1 | Partial | Searching {n} tasks on this phone. |
| P1 | Rows | People · Appearance · Default project · Notifications · About Karyavali · Sign out |
| P1 | Sync | All changes saved · Saving {n} changes… · {n} change couldn't be saved · Details |
| P1 | Sign out | Sign out? / Your tasks will be removed from this phone. They stay safe in your account. / Sign out · Cancel |
| P1 | Sign out blocked | Connect to the internet to sign out. · You have {n} changes that haven't synced yet. Connect to the internet, then sign out. |
| P2 | Phone footnote | To use a different number, sign out and sign in with it. |
| P2 | Photo failed | Photo didn't upload. Try again. |
| P3 | Not asked | See who's on Karyavali / Assign tasks to people you know. Their names are saved to your account, for you only. / Allow contacts · Add by phone number |
| P3 | Denied | Contacts are off / You can still add people by phone number, or turn on contacts in Settings. / Add by phone number · Open Settings |
| P3 | Limited | Karyavali can see {n} contacts. / Choose more |
| P3 | Loading / failed | Checking who's on Karyavali… · Couldn't check who's on Karyavali. / Try again |
| P3 | Sections | On Karyavali · Not on Karyavali yet |
| P3 | None on app | None of your contacts are on Karyavali yet. You can still assign tasks to them. They'll see them when they join. |
| P3 | Offline | You're offline. Showing people from the last check. |
| P3 | Empty | No contacts yet / Add someone by phone number to work with them. |
| P4 | Fields | Phone number · Name · Only you see this name. · Add · Already in your people as {name}. Show |
| P5 | Options | System · Light · Dark |
| P6 | Diagnostics | Send diagnostics · The report includes app and device details only. No tasks, contacts or messages. |
| Person | Dormant label | Not on Karyavali yet |
| Generic | Unavailable project | This project isn't available / It was archived or you were removed. / Go to Projects |
| Generic | Deleted task | This task was deleted / {name} deleted it on {date}. / Restore |
| Generic | Loading slow | Still loading… |
| Inbox (M2) | Title / filter / menu | Inbox / All · Mentions / Mark all as read |
| Inbox (M2) | Empty | You're all caught up / Assignments, mentions and comments on your tasks show up here. · No mentions yet / When someone @mentions you or replies to you, it shows up here. |
| Inbox (M2) | Other | Notifications are off. You'll only see updates here. · Turn on · New updates · That's everything. · This task isn't available / It was removed or you no longer have access. / Go to Inbox |
| T3 (M2) | Assignees | Assignees · Anyone completes · Everyone completes · {n} of {m} done · The first person to mark it done completes it. · Done when every assignee has marked their part. · Completes the task now · Mark done · Mark not done · Done · Not done · Show all {n} |
| T3 (M2) | Complete for everyone | Complete for everyone? / {name} hasn't marked their part done. · {n} people haven't marked their part done. / Complete for everyone · Cancel |
| T3 (M2) | Invite banner | {name} isn't on Karyavali yet. Send them the task on WhatsApp so they know. · {a} and {b} aren't on Karyavali yet. … · {n} people aren't on Karyavali yet. … / Send on WhatsApp · Send invite · Not now |
| T3 (M2) | Task-only | You'll still see this task, because a task above it is assigned to you. (KD-77) · A task you can't see · In another project |
| T3 (M2) | Unassign me | Unassign me · Unassign yourself? / You'll stop seeing this task. {creator} will be told. · You'll stay in the project. / Unassign · Cancel |
| T3 (M2) | Relations / attachments | Relations · Blocked by · Blocks · Relates to · + Add relation · Remove · Remove relation · Attachments · {n} · Show all ({n}) · Add · Take photo · Choose photos · Choose file · Set as cover · Remove cover · Share… · Cover |
| T3 (M2) | Attachment errors | {name} is over 10 MB. · Videos can't be attached. · Waiting to upload · Try again · Remove · Cancel upload · Delete {name}? / It will be removed for everyone. / Delete · Cancel |
| T3 (M2) | Activity / composer | Comments · History · No comments yet. · Show earlier comments ({n}) · Add a comment · Attach · Send · Save · Replying to {name} · Editing comment · {n} left · Sending · Waiting to send · Couldn't send. You no longer have access to this project. |
| T3 (M2) | Mentions | {name} can't see this task. / Add to project and send · Send anyway · {name} can't see this task, so they won't be notified. / Send anyway · Edit · {name} may not be able to see this task. · On this task |
| T3 (M2) | Changed while open | Copy my comment · Camera is off / Turn on the camera for Karyavali in Settings to take a photo. / Open Settings · Cancel |
| J3 / J5 / T7 (M2) | Members and Viewers | Only the owner can change project settings. |
| T3 (M2) | Comment | Reply · Copy text · Edit · Delete · Edited · Show {n} earlier replies · This comment was deleted. · Reactions · Delete this comment? / It will be removed from Comments for everyone. History keeps a copy of the text. / Delete · Cancel |
| T3 (M2) | Lost access | This task isn't available / It was removed or you no longer have access. / Go back |
| T10 (M2) | Picker | People · Done · Add · Search names or numbers · You · In this project · On Karyavali · Not on Karyavali yet · Add by phone number · Add {number} · No one matches "{q}" · Add as a Member · {name} will see all tasks in {project}. · {n} people will see all tasks in {project}. · Member · Viewer · Both see every task in {project}. Members can add and change tasks. Viewers can only look. · Priming card: P3 "Not asked" strings · Up to 10 people can be assigned. · Discard changes? / Discard · Keep editing |
| T11 (M2) | Share | Share on WhatsApp · Send to · Send without choosing a person · Copy message · Copied · Send to {n} people · Send to {name} · Choose someone · Choose a chat on WhatsApp · Share… · Show full message · Not on Karyavali yet · Gets the install link · Next: {name} · Open WhatsApp · Skip · {n} of {m} sent · Shared with {names} |
| T11 (M2) | Last message line | Open in Karyavali: {appLink} · Get Karyavali and sign in with this number to see it: {appLink} |
| T12 (M2) | Add relation | Add relation · Blocked by · Blocks · Relates to · This task can't be done until the one you pick is done. · The task you pick can't be done until this one is done. · Connected, with no order. · Search tasks or IDs · Recent · In this project · This task · Already related · {ID} already waits for this task · No tasks match "{q}" |
| T13 (M2) | Alert | Complete while blocked? / {task} is blocked by {blocker} ({ID}, {status}). · {task} is blocked by {n} open tasks: {list}. · {task} is blocked by a task you can't see. / Complete anyway · Cancel |
| T14 (M2) | Viewer | {n} of {m} · Share… · Save to Photos · Save to device · Set as cover · Remove cover · Delete · In a comment · No app on this phone can open this file. · Connect to the internet to open this file. · Photos access is off / Turn on Photos access for Karyavali in Settings to save. / Open Settings · Cancel |
| T24 (KD-87) | Photo preview | Photo · {n} of {m} · Close · Undo · Redo · Remove photo · Crop · GIFs can't be edited. · This photo can't be shown. · Add more photos · Add · Add {n} · Preparing… · Done · Rotate · Free · Original · Square · Left {n}% · Cut more on the left · Cut less on the left (and top, right, bottom) · Discard changes? · Nothing will be added. · Discard · Keep editing · Remove this photo? · Your changes to it will be lost. · Remove |
| T24 (KD-87) | Marks | Draw · Arrow · Box · Text · Hide · Red · Yellow · Blue · White · Black · Thin line · Medium line · Thick line · Add arrow · Add box · Add text · Add block · Delete drawing (arrow, box, text, block) · Move left (up, down, right) · Narrower · Wider · Less tall · Taller · Smaller · Larger · Shorter · Longer · Turn arrow · Edit text · Text on the photo · Up to 200 characters · {mark}, {n} of {m} |
| T3, T24 (KD-87) | Paste and drag (web) | Drop to add to the task · Drop to add to the comment · Added to the comment · Up to {n} files at a time. |
| T25 (KD-87) | Voice recorder | Record voice note · Voice note · Karyavali uses the microphone only while you record a voice note. · Continue · Microphone is off · Turn on the microphone for Karyavali in Settings to record a voice note. · Open Settings · Recording · Paused · Starting… · Preparing… · Up to 5 minutes · {n} seconds left · Paused because you left the app or had a call. Nothing is lost. · Pause · Go on · Stop · Delete · Only you can hear it until you add it. · It reached 5 minutes, so the recording stopped. · Record again · Add · Delete this recording? / It isn't added yet, so it will be gone. / Delete · Keep · No microphone was found. · The microphone can't be used now. Another app may be using it. · The recording couldn't be saved. · That was too short to keep. · Try again |
| T3 (KD-87) | Voice note | Voice note from {name} · Your voice note · Voice note · {length} · {at} of {length} · Play · Pause · Loading · Position · Connect to the internet to play this voice note. · It hasn't been uploaded yet. · This voice note can't be played. · More about this voice note |
| J12 (M2) | Members | Members · Add people · Owner · Member · Viewer · Pending · Own tasks only · {n} tasks · No tasks right now · No longer in the project · {n} tasks · Transfer ownership · Leave project · History · Show all · Send invite · Add as Member · Add as Viewer · Show their tasks · Remove from project · Add people to share this project. |
| J12 (M2) | Footer | Members can add and change tasks. Viewers can only look. Anyone assigned a task can work on that task. |
| J12 (M2) | Remove | Remove {name} from {project}? / {name} stays assigned to {n} tasks and can still see those. · {name} won't see its tasks anymore. / Remove · Remove and unassign · Cancel |
| J12 (M2) | Leave | Leave {project}? / You'll stop seeing its tasks, except ones assigned to you. / Leave · Cancel · Choose a new owner first / {project} needs an owner. Transfer ownership, then leave. / Transfer ownership · Cancel · You're the last member / Add another member to {project} before you leave. / Add member · Cancel |
| J12 (M2) | Transfer | Choose the new owner · Make {name} the owner? / {name} will manage members and settings. You'll become a Member. / Make owner · Cancel · Connect to the internet to transfer ownership. |
| J12 (M2) | Errors | Couldn't save this change. · Try again |
| J5 (M2) | People | Members ({n}) · Default completion · Applies to new tasks. Each task can change it. |
| J4 / J3 / T1 (M2) | Filters | People · Assignee · Creator · Mine · Blocked only · Save filter · Save current view · Filter… · Saved filters · Waiting on others · {n} |
| Save filter (M2) | Dialog | Save filter · Name · Save · Cancel · You already have a filter called "{name}". · Rename · Update with current filters · Delete "{name}"? |
| P7 (M2) | Notifications | Notifications · Push notifications · Assignments / When someone assigns you a task or adds you to a project · Mentions and replies / When someone @mentions you or replies to your comment · Comments / New comments on tasks you're assigned to, created or commented on · Status changes / When tasks you're assigned to, created or commented on move to another status · Due date reminders · Reminders · Remind me · At due time · 1 hour before · 1 day before · More settings · Everything still shows up in your Inbox. |
| P7 (M2) | Footnote / card | Tasks without a time are reminded at 9:00 on the due date (the day before with "1 day before"). · Get notified / Hear about assignments, mentions and replies. / Turn on notifications · Notifications are off / Turn them on in Settings to hear about assignments and mentions. / Open Settings |
| P8 (M2) | Progress / result | {n} of {m} · Moving {n} tasks… · Moved {n} tasks to {name}'s new number. · Will finish when you're online. · Couldn't move the tasks. Try again. |
| P18 (KD-67) | All | Update ready · This update fixes an important problem. Restarting takes a few seconds. · Restart now · Later |
| Welcome card (M2) | Dormant first sign-in | {name} shared work with you · {n} people shared work with you · {name} added you to {project} · {name} assigned you {task} · {name} mentioned you on {task} · and {n} more in your Inbox · Open Inbox · Got it |
| Invite (M2) | Share sheet texts | See the 12.13 table (project, task, general) |
| X1 (M2) | Empty body | Find tasks and projects, including tasks shared with you. |
| T3 (M3) | Menu / Add details | Move to project · Make a copy · Show in another project · Open original · Remove from {project} · Time spent |
| T15 (M3) | Project picker | Add to another project · Move to project · Done · Search projects · Only you · {n} people · Added · Already here · You can view this project · It shows there and stays up to date. Only its own project can change it. · Everyone in the project you pick sees this task's title, status, due date and project name. · Comments, History, attachments and time spent move with it. · Added to {project} · Removed from {project} · No other projects / Make another project to move tasks into it. · Connect to the internet to move this task. |
| T18 (M3) | Linked task warning | Show this task in {project}? / Everyone in {project} will see this task's title, status and due date, and the name of its project. Its notes, comments and people stay private. / Add · Cancel |
| T17 (M3) | Task picker | Add a task · It shows here and stays up to date. Only its own project can change it. · Everyone in {project} sees its title, status, due date and project name. · Search tasks or IDs · Assigned to you · Recent · Tasks · Already here · You can't see the original · Search for a task in your other projects. · No tasks match "{q}" |
| Linked task (M3) | Card, T3 | {project} · {status} · Archived in {project} · No longer updated · Follows its original · Follows the original: {status} · Linked from {project}. Only its project can change it. · Open original · In {project}: {status} · The original is archived. · Also shown in {n} other projects |
| T3 (M3) | Moved while open, no access | This task was moved / {name} moved it to a project you can't see. / Go back · Moved to {project} |
| Linked task (M3) | Stopped, refused, removed | This stopped updating on {date} because the original was deleted. · …because you can no longer see the original. · …because {name} can no longer see the original. · Couldn't add this Linked task. You can't see the original anymore. · Dismiss · This Linked task was removed / {name} removed it from {project} on {date}. |
| Linked task (M3) | Remove / original delete | Remove from {project}? / The original stays in {original project}. Comments here are removed too. / Remove · Cancel · It's also shown in {n} other projects. It will stop updating there. |
| T19 (M3) | Move | Move to {project}? / It goes to {status} with a new ID. · Its {n} subtasks move with it. · It will no longer be a subtask of {ID}. · Tags {project} doesn't have are removed: {tags}. · {name} isn't a Member of {project} and will see only their own tasks there. · {n} assignees aren't Members of {project} and will see only their own tasks there. · Its Linked tasks in other projects keep following it. / Move · Cancel · Moving to {project}… · Couldn't move this task. · Try again · Now {ID} |
| T16 (M3) | Make a copy | Make a copy · Copy · Title · Project · Include · Subtasks ({n}) · Checklist ({n}) · Items start unchecked. · Assignees · People who aren't Members of {project} see only their own tasks there. · Notes, priority, tags, dates and repeat are copied. Comments, History, attachments and time spent are not. The copy and the original show each other under Relations. · Tags not in {project} are left out: {tags}. · Clones · Cloned by |
| J3 (M3) | Views | View · Board · List · Table · Calendar · Swimlanes · Add a task from another project |
| J14 / J17 (M3) | Table | Task · Columns · Project (My Tasks) · Status · Due date · Priority · Assignees · Tags · Start date · Time spent · Subtasks · Created · Updated · ID · {n} tasks · + Add task · Reset · Done |
| J15 (M3) | Calendar | Today · Previous month · Next month · Previous week · Next week · Nothing due. · + Add task · No due date · {n} · No due dates yet / Tasks with a due date show up on the calendar. · Change due date |
| J16 / J4 (M3) | Swimlanes | Lanes · Assignee · Priority · Tag · Unassigned · No priority · No tag · Linked tasks · Collapse all lanes · Expand all lanes |
| T20 (M3) | Time spent | Time spent · Done · 15m · 30m · 1h · 2h · Hours · Minutes · Date · Today · Yesterday · Pick a date… · Note (optional) · What did you work on? · Log time · Total · Entries · Edit · Delete · Editing entry · Save · Log up to 24 hours at a time. · Delete this time entry? / {duration} on {date} will be removed. History keeps a record. / Delete · Cancel · Couldn't save this entry. · Try again · Waiting to sync |
| T21 / T22 (M3) | Repeat | Repeat · Never · Every day · Every weekday · Monday to Friday · Every week on {weekday} · Every month on the {ordinal} · Every year on {date} · Custom… · Count from · Fixed schedule · Completion date · Fixed schedule keeps the same days. Completion date starts the next one from the day you finish it. · Choosing a repeat removes the due date. · Repeats every {n} {unit} on {days} · Every · days · weeks · months · years · On day {n} · On the {ordinal} {weekday} · Ends · Never · On a date · After a number of times · {n} times · Done |
| T3 (M3) | Repeat row and lines | Repeat · Never · {rule} · Next one appears today · Next one appears tomorrow · Next one appears on {date} · Next one is planned when you're online. · Next one: {ID} · It won't repeat anymore. · Only Owners and Members can remove this date. (KD-77) |
| P7 (M3) | Daily summary | Daily summary / Each morning: what's due, what's overdue and what changed yesterday · Time · Skipped on days with nothing due, nothing to approve and no updates. |
| Inbox / push (M3) | Daily summary | Your day: {n} due today, {n} overdue, {n} updates yesterday · Overdue: {titles} · Today: {titles} and {n} more · Daily summary · {time} · {n} updates yesterday · Open your Inbox to catch up. · Notification settings |
| T3 (M3) | Presence | {name} is here · {a} and {b} are here · {n} people are here · Here now |
| P3 / P9 / P10 (M3) | Groups | Groups · New · New group · {n} people · Rename · Delete · No groups yet / Make a group like Family or Flatmates to add everyone at once. / New group · Name · A group needs a name. · Add people · No one in this group yet. · Remove · Remove from group · Only you see this group. Adding it to a task or project adds each person. · Delete group · Delete {group}? / People stay in your projects and tasks. / Delete · Cancel |
| T10 (M3) | Groups | Groups · Show all {n} · Group name · Create · Add · Up to 50 people in a group. · {group} has {n} people. Up to 10 people can be assigned. |
| J5 (M4) | Rows | Advanced · Fields · Rules · None · {n} on · {n} paused · Data · Export project · Save as template |
| J18 (M4) | Fields | Fields · Add field · Fields add your own details to every task in {project}, like Cost or Room. They show in each task, after Assignees. · + Add field · Up to 10 fields. Fields don't show on cards. · Text · Number · Date · Select · {n} options · Yes or no · Edit · Move up · Move down · Delete · No fields yet / Add your own details to tasks, like Cost or Room. / Add field |
| J18 / J19 (M4) | Delete | Delete the field {field}? / It's removed from {n} tasks. History keeps a record. · No tasks use it yet. · {n} rules use it. They'll be paused. / Delete · Cancel · Delete the option "{option}"? / {field} is cleared on {n} tasks. History keeps a record. / Delete · Cancel |
| J19 (M4) | Edit field | New field · Edit field · Cancel · Add · Save · Name · Type · Text / A line of words or numbers · Number / Amounts, counts and sizes · Date / A day on the calendar · Select / One choice from a list · Yes or no / A switch that's on or off · A field's type can't change. Add a new field instead. · Options · + Add option · Up to 20 options. · Delete field · Discard changes? / Discard · Keep editing |
| J19 (M4) | Errors | Give the field a name. · There's already a field called "{name}". · Karyavali already uses "{name}". Try another name. · Add at least one option. · Each option needs a name. · "{option}" is already in the list. |
| T3 / T23 (M4) | Fields | Add · None · more · Enter a number. · Yes · No · Search options · Done · That field was deleted. |
| J4 / J14 (M4) | Fields | Fields · Any · Empty · Has a value · Yes · No · Before today · Today · This week · Later · No {field} · — |
| J20 (M4) | Rules | Rules · Add rule · Rules make changes for you when something happens to a task in {project}. · + Add rule · Rules run from top to bottom, a few seconds after a change is saved. Changes made by rules, imports and settings don't start rules. Up to 10 rules. · Turn on · Turn off · Waiting to sync · Rules don't run in archived projects. · No rules yet / Let Karyavali move, tag or assign tasks for you. / Add rule · Examples |
| J20 (M4) | Paused | Paused: {reason} · the status {status} was deleted · the tag {tag} was deleted · the field {field} was deleted · the option {option} was deleted · {name} isn't in the project anymore · it ran too often · choose a person for it |
| J20 (M4) | Examples | When all subtasks are done, move the task to {status} · When a task moves to {status}, assign the person who moved it · When priority changes to Urgent, set the due date to today |
| J20 / J21 (M4) | Delete rule | Delete the rule "{rule}"? / Changes it already made stay. History keeps a record. / Delete · Cancel |
| J21 (M4) | Editor | New rule · Edit rule · Cancel · Save · Name · When · Only if · Then · Choose · Choose what starts this rule. · + Add condition · + Add action · Optional. All must match. · Done in this order. · On · Recent runs · It hasn't run yet. · Skipped: {reason} · Delete rule · Remove condition · Remove action · Paused: {reason}. Fix the highlighted part, then turn it on. · This rule was deleted / It was deleted on another phone. / Go back · Discard changes? / Discard · Keep editing |
| J21 (M4) | When | A task is created / Including subtasks and copies · A task moves to a status · A task is completed / It moves to a Done status · All subtasks of a task are done / Changes apply to the parent task · A field changes |
| J21 (M4) | Only if | Priority is… · Status is… · Has the tag… · Doesn't have the tag… · Is assigned to… · Has no assignees · Is a subtask · Isn't a subtask · {field} is… · more than · less than · equal to · Empty · Has a value |
| J21 (M4) | Then | Move to a status · Set priority · Add a tag · Remove a tag · Assign… · The person who made the change · The creator · Set the due date · Today · Tomorrow · In {n} days · Remove the due date · Set {field}… · Clear · Archive the task |
| J21 (M4) | Sentence parts | When a task is created · When a task moves to {status} · When a task is completed · When all subtasks of a task are done · When {field} changes · if {condition} · and · {action} |
| J21 (M4) | Errors / skips | Choose a status. · Choose a tag. · Choose a person. · Choose a value. · The task is already in {status} when this rule starts. Choose another status. · This rule changes {thing} twice. Remove one. · Enter a number. · {ID} is blocked · {ID} already has 10 assignees · {ID} was archived · {ID} was deleted · Nothing to change |
| History (M4) | Automation | After {name} moved this to {status} · After {name} changed {field} · After {name} created this · After you … · This rule was deleted. |
| P11 (M4) | Import and export | Import and export · Import · Import tasks from a file · Importing into {project}… {n}% · Imported {n} tasks into {project} · {n} problems · The import stopped. {n} of {m} tasks were added. · From Jira (Export → CSV, all fields), a spreadsheet saved as CSV, or a Karyavali JSON file. Up to 2,000 tasks. · Export · Export a project · Export everything · Makes a file you can save or send. Attachments and phone numbers aren't included. |
| P12 (M4) | Export | Export · Cancel · Project · Everything · {n} projects · Archived · Format · CSV · JSON · A spreadsheet of tasks. Opens in Excel, Numbers or Google Sheets. · A full copy with comments and History, for keeping or moving. · Include archived tasks · Include comments and History · Names are shown as they appear on your phone. Phone numbers and attachments aren't included. · Rules are included. · Preparing your file… · Big projects take a minute. · Share… · Save to device · Connect to the internet to export. · Couldn't make the file. Try again. · Try again · You've made 10 exports today. Try again tomorrow. |
| P13 (M4) | Import, start | Import · Step {n} of {m} · Step {n} · Bring tasks into Karyavali / Choose a CSV file from Jira or a spreadsheet, or a Karyavali JSON file. · Choose a file · How to export from Jira · 1. In Jira, search for the tasks you want, or open your project's list. 2. Choose Export, then CSV (all fields). 3. Save the file to your phone and choose it here. · Reading {file}… · Discard this import? / Discard · Keep going |
| P13 (M4) | File errors | This file is empty. · This file is over 5 MB. Split it and import each part. · This file has {n} tasks. Import up to 2,000 at a time. · This doesn't look like a CSV or Karyavali JSON file. · This Karyavali file is from a newer version. Update Karyavali, then try again. · Couldn't read this file. Save it again as CSV (UTF-8) and try again. |
| P13 (M4) | Where to | Jira CSV · {n} tasks · CSV · {n} rows · Karyavali JSON · {project}, {n} tasks · Karyavali JSON · {n} projects · A new project · An existing project · Name (no Key, D9) · A new project is the easiest to undo: you can archive it. · Becomes a new project · Next |
| P13 (M4) | Columns | Choose where each column goes. · e.g. {value} · Title · Notes · Status · Priority · Tags · Assignees · Due date · Start date · ID · Parent ID · New field · Don't import · More than 20 different values · Some values aren't numbers · Some values aren't dates · {target} moved from {column} to {column} · This project can have 10 fields. Pick fewer new fields. · Dates · Dates like 03/04/2026 mean: · 3 April · March 4 · Columns set to Don't import are left out. · Choose a column for Title. |
| P13 (M4) | Values | Statuses · {value} · {n} tasks · New status · New status: {name} · Counts as done · Priorities · Options · Up to 12 new statuses. A new project also gets a "To do" or "Done" status when it needs one. · Added: {status} |
| P13 (M4) | People | Check who each name is. · Matched by phone number · Matched by name · Matched by account · Leave unassigned · {n} people are called {name}. Choose one. · Add these people to {project} · People get one note in their Inbox about their imported tasks. No push notifications. · Connect to the internet to match phone numbers. |
| P13 (M4) | Review | {n} tasks · {n} subtasks · Into {project} · Into a new project, {name} · {n} new statuses · {n} new tags · {n} new fields · {n} relations · {n} people assigned · First tasks · Problems · and {n} more · Rules don't run on imported tasks. Comments, attachments, History and time spent aren't imported. · Import {n} tasks · Connect to the internet to import. |
| P13 (M4) | Problems | Row {n} has no title and is skipped. · Row {n} couldn't be read and is skipped. Check its quotes. · Row {n}: "{value}" isn't a date. {target} is left empty. · Row {n}: "{value}" isn't a number. {field} is left empty. · Row {n}: the title was shortened to 200 characters. · Row {n}: notes were shortened to 10,000 characters. · Row {n}: parent {ID} isn't in the file, so it's a top-level task. · Row {n} is more than 3 levels deep, so it's a subtask of {ID}. · Row {n}: {n} assignees. Only the first 10 are kept. · Row {n}: relation to {ID} skipped. That task isn't in the file. |
| P13 (M4) | Progress | Importing… {n} of {m} · You can close this. Your Inbox will say when it's done. · Close · Imported {n} tasks / Into {project}. · {n} rows were skipped. · Open project · Done · Couldn't finish the import. / {n} of {m} tasks were added. · Try again |
| X1 (M4) | Imported IDs | Go to {ID} · Imported from {ID} |
| J2 / J22 / J23 (M4) | Templates | Start from a template · Template · Use a blank project · Templates · Blank project / To do, In progress and Done. · Starters · Your templates · {n} statuses · {n} tasks · Statuses · Tags · Fields · Rules · Rules that name a person start paused until you choose one. · Starter tasks · {n} · Add starter tasks · Use template · Starts with {statuses}, {n} tags, {n} fields and {n} starter tasks. · Rename template · You already have a template called "{name}". · Delete "{template}"? / Projects made from it don't change. / Delete · Cancel |
| Built-in templates (M4) | Names and content | Home / Errands, repairs and bills · Trip / Travel, stays and bookings · Event / Weddings, parties and get-togethers · Software project / Build and ship an app or website · To do · Doing · Done · Ideas · Planning · Booked · In progress · Waiting on others · Review · Groceries · Repairs · Bills · Cleaning · Travel · Stay · Food · Documents · Venue · Guests · Decor · Bug · Feature · Chore · Cost · Booking reference · Budget · Vendor · Paid · Platform · Android · iOS · Web · Book travel · Book a place to stay · Check passports and visas · Make a packing list · Chargers · Medicines · Plan the first day · Fix the date · Book the venue · Make the guest list · Send invitations · Order food |
| J24 (M4) | Save as template | Save as Template · Cancel · Save · Name · Includes · Statuses: {list} · {n} tags · {n} fields · {n} rules · Open tasks as starter tasks ({n}) / Titles, notes, subtasks, checklists, priority, tags and fields. No people or dates. · Only the first 50 are saved. · Only you see your templates. People, dates, comments and History are never included. · Replace "{name}"? / Your old template with this name will be replaced. / Replace · Cancel · You have 20 templates. Delete one in New project → Templates first. · Saved as a template |
| J6 / J8 / J12 / T16 / T19 (M4) | Added lines | {n} rules use {status}. They'll be paused. · {n} rules use this tag. They'll be paused. · {n} rules assign {name}. They'll be paused. · Fields {project} doesn't have are left out: {fields}. · Fields {project} doesn't have are removed: {fields}. |
| J13 (M4) | Filter | All · People · Fields and rules |

### 16.3 History, Inbox and push sentences

| Event | Sentence |
|---|---|
| Created | **{actor}** created this task |
| Title | **{actor}** renamed this from "{old}" |
| Status | **{actor}** moved this from **{old}** to **{new}** |
| Status while blocked (M2) | **{actor}** moved this to **{new}** while it was blocked by {ID} |
| Due / start date | **{actor}** set the due date to {new} · changed the due date from {old} to {new} · removed the due date |
| Priority | **{actor}** changed priority from {old} to {new} |
| Tags | **{actor}** added the tag {tag} · removed the tag {tag} |
| Description | **{actor}** edited the notes (tap shows before/after) |
| Subtask | **{actor}** added the subtask {title} |
| Checklist | **{actor}** added "{text}" to the checklist · checked "{text}" · unchecked "{text}" |
| Archive | **{actor}** archived this task · unarchived this task |
| Delete / restore | **{actor}** deleted this task · restored this task |
| Pending | You {verb}… (muted, under "Waiting to sync") |
| Automation (M4) | **Automation "{rule}"** {verb}… |

"{actor}" is "You" for the viewer, otherwise the L2 display name.

**M2 History sentences (task History)**

| Event | Sentence | Tap |
|---|---|---|
| Comment added | **{actor}** commented · **{actor}** replied to **{name}** | Switches to Comments and scrolls to it |
| Comment edited | **{actor}** edited a comment | Before and after |
| Comment deleted | **{actor}** deleted a comment | Shows the deleted text (A27) |
| Assignee added | **{actor}** assigned **{name}** · **{actor}** assigned **you** · **You** assigned yourself | — |
| Assignee removed | **{actor}** unassigned **{name}** · **{name}** unassigned themselves · **{actor}** unassigned **{name}** (removed from the project) | — |
| Added via assignment | **{actor}** added **{name}** to the project (joins when they sign up) | — |
| Person joined | **{name}** joined Karyavali | — |
| Completion mode | **{actor}** changed completion to Everyone completes · …to Anyone completes | — |
| Part done (Everyone) | **{actor}** marked their part done ({n} of {m}) · **{actor}** marked their part not done ({n} of {m}) | — |
| Completed | **{actor}** completed this · **{actor}** completed this for everyone ({n} of {m} had marked their part) | — |
| Relation added | **{actor}** marked this as blocked by {ID} {title} · …as blocking {ID} {title} · …as related to {ID} {title} | Opens that task |
| Relation removed | **{actor}** removed blocked by {ID} · removed blocking {ID} · removed related to {ID} | Opens that task |
| Relation, other side | Written on both tasks, phrased from each side (A blocked by B shows on B as "marked this as blocking A") | — |
| Hidden other task | **{actor}** marked this as blocked by a task you can't see | — |
| Attachment | **{actor}** attached {file} · **{actor}** removed the attachment {file} | Opens the attachment (if still there) |
| Cover | **{actor}** set {file} as the cover · **{actor}** removed the cover | — |
| Shared on WhatsApp | **{actor}** shared this on WhatsApp with {names} | — |
| Number change | **{actor}** moved this from {name}'s old number to the new one | — |

**Member history (J12, J13; project level)**

| Event | Sentence |
|---|---|
| Member added | **{actor}** added **{name}** as a Member · …as a Viewer · (dormant) …(joins when they sign up) |
| Joined | **{name}** joined Karyavali and the project |
| Role changed | **{actor}** made **{name}** a Viewer · …a Member |
| Removed | **{actor}** removed **{name}** · **{actor}** removed **{name}** and unassigned them from {n} tasks |
| Left | **{name}** left the project |
| Ownership | **{actor}** made **{name}** the owner |
| Default completion | **{actor}** set the default to Everyone completes · …to Anyone completes |
| Default assignee (KD-41) | **{actor}** set the default assignee to **{name}** · …to whoever creates the task · **{actor}** removed the default assignee |

**Inbox and push sentences.** Recipients follow decision #7. The "#7 set" is the task's assignees, its creator, people @mentioned in the comment, and people who have commented on the task. From M3, the person who added each up-to-date Linked task joins the set for status moves and completion of the original (A49; M3 table below). Rules for every row: the actor never gets their own event; people who can't see the task get nothing; dormant people get the Inbox item only (no device); one push per person per event, the strongest reason wins (mention > reply > assignment > comment > status).

**Inbox (KD-104):** where the Inbox sentence starts with "**{task}** ·", the task's name is the title of the row and the rest is the line under it. These sentences say "this", like History.

| Event | Recipients | Push title | Push body | Inbox sentence | P7 switch |
|---|---|---|---|---|---|
| Assigned | The person assigned | {actor} assigned you a task | {task} · {project} · Due {date} | **{task}** · {actor} assigned you | Assignments |
| Unassigned | The person removed | — | — | **{task}** · {actor} unassigned you | Inbox only |
| Assignee unassigned themselves | The task's creator | — | — | **{task}** · {name} unassigned themselves | Inbox only |
| Mentioned | Each person @mentioned who can see the task | {actor} mentioned you | {task}: "{excerpt}" | **{task}** · {actor} mentioned you + excerpt | Mentions and replies |
| Reply | Author of the comment replied to | {actor} replied to you | {task}: "{excerpt}" | **{task}** · {actor} replied to you + excerpt | Mentions and replies |
| Comment | #7 set | {actor} commented on {task} | "{excerpt}" | **{task}** · {actor} commented + excerpt | Comments |
| Status moved | #7 set | {actor} moved {task} to {status} | {project} | **{task}** · {actor} moved this to {status} | Status changes |
| Completed (Done type) | #7 set | {actor} completed {task} | {project} | **{task}** · {actor} completed this | Status changes |
| Added to project | The person added | {actor} added you to {project} | You're a {role}. {n} open tasks. | **{actor}** added you to **{project}** | Assignments |
| Role changed | The person | — | — | **{actor}** made you a {role} in **{project}** | Inbox only |
| Removed from project | The person | — | — | **{actor}** removed you from **{project}** | Inbox only |
| Member left | The Owner | — | — | **{name}** left **{project}** | Inbox only |
| Ownership transferred | The new owner | {actor} made you the owner of {project} | You now manage its members and settings. | **{actor}** made you the owner of **{project}** | Assignments |
| Dormant person joined | Everyone who assigned or added them while dormant | {name} joined Karyavali | They can now see {task}. · They joined {project}. | **{task}** · {name} joined Karyavali and can now see this; or **{name}** joined Karyavali and joined **{project}** | Assignments |
| Due reminder | Assignees (the creator when unassigned) whose part is not done, task not in a Done status | {task} is due today · {task} is due at {time} · {task} is due tomorrow | {project} | **{task}** · Due today / Due at {time} / Due tomorrow | Due date reminders |
| Number changed (local) | You (written by the app) | — | — | **{name}**'s number changed. Review | Inbox only |
| Nudged (KD-39) | Assignees on Karyavali whose part is not done, except the person who nudges (anyone who can change the task's Status, members or not); never the rest of the #7 set | {actor} nudged you | {task} · {project} · Due {date} | **{task}** · {actor} nudged you | Due date reminders (Reminders channel) |
| Nudged about several tasks (KD-49 "Nudge everyone") | Each person on Karyavali with open tasks in the project whose part is not done, except the person who nudges; ONE row and push per person, however many tasks | {actor} nudged you | {n} tasks in {project} (one task: {task} · {project} · Due {date}) | **{actor}** nudged you about {n} tasks in **{project}** (one task: **{task}** · {actor} nudged you) | Due date reminders (Reminders channel) |
| Nudged about selected tasks (KD-61) | As above, for the selected tasks of any number of projects; ONE row and push per person. One task for that person: as above | {actor} nudged you | {n} tasks in {project} (several projects: {n} tasks) | **{actor}** nudged you about {n} tasks in **{project}** (several projects: **{actor}** nudged you about {n} tasks). Opens the list of those tasks (9.9a) | Due date reminders (Reminders channel) |
| Several tasks moved or completed in one change (KD-57) | Whoever would be told about each task singly; ONE row and push per person for the whole change. One task for that person: today's row for it | {actor} · {n} tasks | The first titles | **{actor}** moved {n} tasks to **{status}** / changed the Status of {n} tasks (several Statuses) / completed {n} tasks. Opens the list of those tasks (9.9a) | Task status |
| Several tasks moved to another project at once (KD-62) | Assignees and creators, except the person who moves; ONE row per person. One task for that person: as for a single move | — | — | **{actor}** moved {n} tasks to **{project}**. Opens the list of those tasks | Inbox only |
| Your move of several tasks ended (KD-62) | The person who moved them | — | — | Moved {n} tasks to **{project}** (opens it) · Moved {n} of {m} tasks to **{project}** (opens the list of those that stayed, with why) | Inbox only |
| Your copies, or the tasks you show elsewhere, are ready (KD-63) | The person who did it | — | — | Copied {n} tasks to **{project}** · Added {n} tasks to **{project}** · with some left out: Copied {n} of {m} tasks to **{project}**, Added {n} of {m} tasks to **{project}**. Opens as for a move. Assignees of the copies get one row "assigned you {n} tasks"; nobody is told about Linked tasks | Inbox only |
| Several tasks assigned to you in one change (KD-59) | Each person added, except the actor; ONE row and push per person. One task for that person: today's row for it. Someone not on Karyavali yet gets it when they join | {actor} assigned you {n} tasks | {project} (nothing with several projects) | **{actor}** assigned you {n} tasks. Opens the list of those tasks | Assignments |
| Taken off several tasks in one change (KD-59) | Each person taken off; ONE row each | — | — | **{actor}** unassigned you from {n} tasks | Inbox only |
| Someone left several tasks in one change (KD-59) | Each creator, except the actor; ONE row each. Both this and the row above for one person: **{actor}** changed the assignees of {n} tasks | — | — | **{actor}** unassigned themselves from {n} tasks | Inbox only |

Never notified: reactions, relations, attachments added outside a comment, cover changes, part done or not done, completion mode changes, History-only edits (title, dates, priority, tags, notes, checklist).

**M3 History sentences (task History)**

| Event | On | Sentence | Tap |
|---|---|---|---|
| Linked task added | The original | **{actor}** added this to another project | — |
| Linked task removed | The original | **{actor}** removed this from another project (when the actor can see the original) · This was removed from another project (otherwise) | — |
| Added | The Linked task | **{actor}** added this from **{project}** | Opens the original (when visible) |
| Placement move | The Linked task | **{actor}** moved this from **{old}** to **{new}** (M1 sentence) | — |
| Follows the original | The Linked task | The original moved to **{original status}**, so this moved to **{new}** | — |
| Stopped updating | The Linked task | This stopped updating: the original was deleted · This stopped updating: **{name}** can no longer see the original | — |
| Resumed | The Linked task | This is updating again | — |
| Followed the next repeat | The Linked task | The original repeated. This now shows {ID} | Opens the original |
| Moved | The moved task | **{actor}** moved this from **{old project}** ({old ID}) to **{new project}** · adds "and removed the tags {tags}" when tags were dropped | — |
| Copy made | The copy | **{actor}** created this as a copy of {ID} {title} · …as a copy of a task you can't see | Opens the original |
| Copy made | The original | **{actor}** made a copy: {ID} {title} · **{actor}** made a copy in a project you can't see | Opens the copy |
| Clones removed | Both | **{actor}** removed clones {ID} · **{actor}** removed cloned by {ID} | Opens that task |
| Time logged | The task | **{actor}** logged {duration} · …logged {duration} for {date} (not today) | Opens T20 |
| Time edited / deleted | The task | **{actor}** changed a time entry from {old} to {new} · **{actor}** deleted a time entry ({duration}) | Opens T20 |
| Repeat set / changed / stopped | The task | **{actor}** set this to repeat {rule} · **{actor}** changed the repeat to {rule} · **{actor}** stopped the repeat | — |
| Next one created | The completed task | Next one created: {ID}, due {date} · This was the last one | Opens the next one |
| Created from a repeat | The new task | Created as the next one after {ID} | Opens the previous one |

The "Copy made" sentences replace the generic "Relation added" entries for the clones pair, so a copy writes one entry per task, not two.

**M3 Inbox and push sentences**

| Event | Recipients | Push title | Push body | Inbox sentence | P7 switch |
|---|---|---|---|---|---|
| Original's status moved / completed | The person who added each up-to-date Linked task, when not the actor and not already in the #7 set | Same as M2 "Status moved" / "Completed" | {project} of the original | Same as M2; meta line shows the original's project | Status changes |
| Comment on a Linked task | The person who added it, people who commented on it, @mentioned people who can see it (never the original's people) | As M2 Comment / Mentioned / Reply | As M2 | As M2; tap opens the Linked task on Comments | As M2 |
| Linked task stopped updating | The person who added it | — | — | **{task}** · This stopped updating: the original was deleted / …: you can no longer see the original | Inbox only |
| Task moved to another project | Assignees and creator, except the actor | — | — | **{task}** · {actor} moved this to {project} | Inbox only |
| Daily summary | You, when the switch is on and something is due, overdue or updated | {n} due today, {n} overdue · {n} updates yesterday | {titles} and {n} more · Open your Inbox to catch up. | **Your day**: {n} due today, {n} overdue, {n} updates yesterday + titles | Daily summary (generates the row and the push) |

Never notified in M3: adding or removing a Linked task (on the original's side), placement moves, copies, time entries, repeat changes, the next repeat being created (including its assignees), presence, group changes. A copy made with the "Assignees" switch on is a new assignment: each assignee except you gets the M2 "Assigned" row, as when assigning by hand. Adding a group in T10 notifies each person exactly as adding them one by one.

**M4 History sentences (task History)**

Field names show as they were when the change was made; a deleted field keeps its last name. Values use the display rules of 12B.5 (numbers in the reader's number format, dates per 16.1).

| Event | On | Sentence | Tap |
|---|---|---|---|
| Field set | The task | **{actor}** set **{field}** to {value} | — |
| Field changed | The task | **{actor}** changed **{field}** from {old} to {new} · Text fields: **{actor}** changed **{field}** | Text: before and after |
| Field cleared | The task | **{actor}** cleared **{field}** (it was {old}) | — |
| Yes or no | The task | **{actor}** turned on **{field}** · **{actor}** turned off **{field}** | — |
| Field deleted | Each task that had a value | **{actor}** deleted the field **{field}** (it was {value}) | — |
| Option deleted | Each task that had it | **{actor}** deleted the option {option}, so **{field}** was cleared | — |
| Change by a rule | The task | **Automation "{rule}"** + the M1–M3 verb for that change: moved this from **{old}** to **{new}** · changed priority from {old} to {new} · added the tag {tag} · removed the tag {tag} · assigned **{name}** · assigned **you** · set the due date to {date} · removed the due date · set **{field}** to {value} · cleared **{field}** · turned on **{field}** · archived this task · completed this · completed this for everyone ({n} of {m} had marked their part). Second line, muted: "After **{name}** moved this to {status}" · "After **{name}** changed {field}" · "After **{name}** created this" · "After **{name}** completed this" · "After **{name}** completed its last subtask" ("After you …" for the reader's own change) | Owner: opens the rule (J21) |
| Imported | The imported task (first entry, replaces "created this task") | **{actor}** imported this from {file} ({original ID}) · …from {file} (no ID in the file) | — |
| From a template | Each starter task (first entry) | **{actor}** created this from the template {template} | — |

**Project history (J13; the Owner's "Fields and rules" filter)**

| Event | Sentence |
|---|---|
| Field added / renamed / deleted | **{actor}** added the field **{field}** ({type}) · **{actor}** renamed the field {old} to **{new}** · **{actor}** deleted the field **{field}** |
| Options | **{actor}** added the option {option} to **{field}** · **{actor}** renamed the option {old} to {new} in **{field}** · **{actor}** deleted the option {option} from **{field}** |
| Rules | **{actor}** added the rule **"{rule}"** · **{actor}** changed the rule **"{rule}"** · **{actor}** turned on the rule **"{rule}"** · …turned off… · **{actor}** deleted the rule **"{rule}"** |
| Rule paused | The rule **"{rule}"** paused: {reason} |
| Import | **{actor}** imported {n} tasks from {file} |
| Template | **{actor}** created this project from the template {template} · **{actor}** saved this project as the template {template} (the saver's own view only; templates are private) |

Members and Viewers keep the M2 J13 list (people events only) and never see the filter.

**M4 Inbox and push sentences**

| Event | Recipients | Push title | Push body | Inbox sentence | P7 switch |
|---|---|---|---|---|---|
| Assigned by a rule | The person assigned, unless their own change started the rule | A rule assigned you a task | {task} · {project} · Due {date} | **{task}** · Automation "{rule}" assigned you | Assignments |
| Status moved by a rule | #7 set, minus the person whose change started the rule | {task} moved to {status} | Rule "{rule}" · {project} | **{task}** · Automation "{rule}" moved this to {status} | Status changes |
| Completed by a rule | Same | {task} was completed | Rule "{rule}" · {project} | **{task}** · Automation "{rule}" completed this | Status changes |
| Rule paused | The project's Owner | — | — | The rule **"{rule}"** in **{project}** paused: {reason} | Inbox only |
| Imported tasks assigned to you | Each matched assignee except the importer, once per import | — | — | **{actor}** imported {n} tasks assigned to you into **{project}** | Inbox only |
| Import finished | The importer | — | — | Import finished: {n} tasks in **{project}** · …, {n} rows skipped | Inbox only |
| Import stopped | The importer | — | — | The import into **{project}** stopped. {n} of {m} tasks were added. | Inbox only |

Taps: rule assignment and moves → T3; rule paused → J21 (Owner; others never get it); imported tasks assigned to you → J3 of that project when you are a member, else My Tasks; import finished → J3; import stopped → P13 at "Try again". Rows show the zap tile as the avatar for rule events and the `file-down` tile for import events. Rule rows follow 12.3 grouping (an assignment by a rule is in the row of its task, like any assignment).

Never notified in M4: field definitions, field values (set by people or rules), rule edits and on/off, rule-made changes to priority, tags, dates, fields or archive, exports, templates, starter tasks, and imported tasks beyond the one Inbox row per person (no per-task "assigned you").

---

## 17. Accessibility

Target: **WCAG 2.2 AA** on both platforms, plus Apple and Android platform guidelines.

### 17.1 Requirements

| Area | Requirement |
|---|---|
| Contrast | Text ≥ 4.5:1, large text (≥ 18.66 px bold / 24 px regular equivalents) ≥ 3:1, UI component boundaries and icons that carry meaning ≥ 3:1. All token pairs are computed in design-tokens.md and enforced by the contrast unit test (m0-plan gate). |
| Text scaling | Support Dynamic Type up to AX5 on iOS and font scale up to 200% on Android with no clipped or overlapping text. `allowFontScaling` stays on everywhere; `maxFontSizeMultiplier` only on the tab bar labels (iOS caps them natively; use the large-content viewer on long-press). |
| Layout at 200% | Card meta rows wrap; board columns go full width (no peek); status strip scrolls; two-button rows stack vertically; nav titles truncate with full title available to screen readers; property rows switch to label above value. |
| Touch targets | 44 × 44 pt (iOS) / 48 × 48 dp (Android) minimum for every control, including chips, completion circles, avatars in headers, swipe actions and text links. Use hit slop when the visual is smaller. Minimum 8 pt between adjacent targets. |
| Never colour alone | Status: icon shape + name. Priority: distinct icon shapes (chevrons-up, chevron-up, equal, chevron-down) + word in detail and screen reader. Blocked: octagon icon + "Blocked" text. Dormant: dashed ring + "Not on Karyavali yet". Overdue: calendar-alert icon + screen reader "Overdue". Unread: dot + bold text. Errors: icon + text. Search highlight: bold. |
| Screen readers | Every control has a label, role and state. Cards and rows are single elements with a composed label (9.1) and custom actions (Move to, Complete, Pin, Open, Delete). Decorative icons hidden. Headings marked (`accessibilityRole="header"`) for screen titles and section headers so rotor/heading navigation works. |
| Reading order | Header → subtitle/offline line → filters/chips → content → floating "+" → tab bar. Board: status strip, then current column header, its cards, its "Add task", then next column. In T3: breadcrumb, title, status, properties, description, sections, activity, composer. |
| Announcements | Live-region announcements for: task added ("Task added"), moved ("Moved to Done"), completed, sync failed, OTP errors, filter results count change ("12 tasks"). Not for every keystroke. |
| Drag alternatives (2.5.7) | Every drag has a non-drag path: "Move to" menu, status pill, custom actions; reorder within a column via "Move up / Move down" custom actions. |
| Focus | Visible focus ring (`--ring`, 2 pt, offset 2 pt) for keyboard and switch control users; on web a text box shows no ring when focused (KD-34): the caret marks it and a box with an edge (form fields, the comment box, the search field, the notes box) turns that edge `--ring`; focus not hidden behind sticky UI (2.4.11); after closing a sheet, focus returns to the control that opened it; after deleting a task, focus moves to the next item. |
| Authentication (3.3.8) | OTP field allows paste and system autofill; no puzzles; resend available. |
| Redundant entry (3.3.7) | "Change" on O4 returns with the number filled; New task's header "+" keeps the project and status for the next task. |
| Motion | Respect Reduce Motion (iOS) and "Remove animations" (Android): animations fall back per 14.3. Nothing auto-plays or loops. |
| Transparency | Respect Reduce Transparency: Liquid Glass surfaces become solid `--card`. |
| Increase Contrast / bold text | With iOS Increase Contrast, `--border` switches to `--input` value and muted text darkens one step (high-contrast token set in design-tokens.md). Bold Text honoured via system font. |
| Time limits | None, except OTP validity set by the service; the countdown is announced at start, not every second. |
| Haptics | Never the only feedback; every haptic pairs with a visual change. |
| Language | English, Hindi (Devanagari), French, German (D16), switched without a restart. Push and daily summary use the recipient's language. Tab labels must fit five tabs at 200 % text; pick short words. |
| Unread (M2) | Inbox unread = dot + semibold title + "Unread." at the start of the label. The number on the tab is part of its label ("Inbox, 3 for you") |
| Progress ring (M2) | Never arcs alone: the "1 of 3 done" text sits next to it in T3 and in the meta row; the label says "Mark your part done. 1 of 3 done." with checkbox role and state. For someone who is not an assignee: "Complete for everyone. 1 of 3 done." (button role) |
| Layout at 200% (M2) | Inbox sentences wrap with no line limit (a task's name as the title: 2 lines); facepiles show max 2 + "+n"; the per-person list stacks "Mark done" under the name; reaction chips wrap; the attachment grid drops to 2 columns; the composer grows to 3 lines before scrolling so the comment above stays visible; J12 roles move under the name; T12's type control becomes a radio list; banners stack their two buttons |
| Mentions (M2) | When the suggestion list opens, announce the count ("3 people"); each row is a button with name and subtitle; the list is reachable by swiping right from the field |
| Touch targets (M2) | Every M2 control meets 44 pt / 48 dp, including reaction chips, the "×" on composer attachment chips, the per-person "Mark done", the Assignees second line and the invite banner buttons. Every swipe action (Inbox read/unread, relation remove) is also in the long-press menu and the screen reader actions |
| Comments (M2) | Each comment is one element with actions (12.4.8). Mention tokens read as names. Your reaction is marked by a border and bold count, and "including you" in the label |
| New content (M2) | A comment you send is announced "Comment sent" (or "Waiting to send"). Comments arriving from others are announced politely only while the composer has focus, at most once per 10 s ("New comment from Amit"). The Inbox never announces arrivals |
| Images (M2) | Attachment tiles and the cover have labels ("Photo, added by Amit on 3 Dec"); file tiles read name, type and size. The viewer has next, previous and zoom actions, and its controls do not auto-hide with a screen reader on |
| Timing (M2) | Sheets that close by themselves (T11 "Shared with…", P8 result) stay open with a "Done" button while a screen reader is on (WCAG 2.2.1) |
| Composer (M2) | The composer is never covered by the keyboard and never hides the focused comment (2.4.11). The send button is 44 pt / 48 dp; its disabled state is announced ("Send, dimmed") |
| Pickers (M2) | People picker rows use checkbox role and state; dimmed rows say why ("No phone number"). The selected strip is a list with "Remove {name}" buttons |
| Non-dismissable sheet (M2) | P8 can always be left with "Decide later" (and Android back), so it never traps focus |
| Linked task (M3) | The layers icon is never the only signal: labels start with "Linked task from {project}", and "No longer updated" is text plus 60% opacity. The not-allowed drop columns say "Follows its original" in text, not dimming alone. The Move to menu and custom actions list only the allowed statuses |
| Table (M3) | Each row is one element whose label covers every visible column, including those scrolled off screen; cell edits are custom actions. Header cells are sort buttons with the sort state in the label. No information needs horizontal scrolling with a screen reader |
| Calendar (M3) | Days are buttons with date, count, overdue and selected state; month change via header buttons and "Next month" / "Previous month" actions, announced. Counts use number plus icon for overdue, not colour alone. Drag to a day has the "Change due date" alternative. At accessibility text sizes the grid becomes a week strip |
| Swimlanes (M3) | Lane headers are headings with expanded / collapsed state; card labels start with the lane name; lane moves are never needed (changing a lane is done in T3) |
| Time spent (M3) | Duration uses two labelled number fields (no free-text parsing); chips are 44 pt / 48 dp; the total and per-person lines read full words ("4 hours 15 minutes") |
| Repeat (M3) | Options are radio items; steppers use the adjustable role; weekday chips read full day names |
| Presence (M3) | The pill is one button with a sentence label; arrivals and departures are not announced (no live-region noise) |
| Groups (M3) | Picker group rows are checkboxes with mixed state ("2 selected"); the limit line is announced when it appears |
| Touch targets (M3) | 44 pt / 48 dp for calendar day cells (below that width the week strip is used), Table cells and header sort buttons, lane headers, the presence pill, T20 chips, T22 weekday chips (they wrap rather than shrink) and steppers. Every drag in M3 has a menu or action path: Calendar "Change due date", J17 "Move up / Move down", lanes "Collapse all / Expand all" as actions |
| Layout at 200% (M3) | Views are in the ⋯ menu (no switcher row); Table cells wrap and the Task column widens; Calendar uses the week strip; the presence pill shows avatars only; T15/T17 rows wrap subtitles; T19 alert text scrolls |
| Fields (M4) | Each T3 field row is one element ("Cost, 1,250.5" / "Room, empty"); Yes or no uses the switch role with on/off state; inline Number fields are labelled "{field}, number"; read-only rows drop the button role and show "Yes" / "No" as text. A field's type is always also a word (J18 trailing label), never the icon alone |
| Rules (M4) | The J21 summary is one text element ("Rule: …"); condition and action rows are buttons with "Remove", "Move up" and "Move down" actions; validation lines are announced; paused is icon plus text, never colour alone. History entries by a rule start with "Automation, rule {name}"; the zap tile is decorative and hidden from screen readers |
| Import and export (M4) | P13 step titles are headings with "Step {n} of {m}"; no step advances by itself; progress is announced at 25% steps; the done and stopped states and P12's file card never close themselves (2.2.1); problems are a list; document pickers and share sheets are system UI |
| Templates (M4) | Template rows read name and subtitle; J23 sections are headings; "Use template" announces the choice back in J2 |
| Touch targets (M4) | 44 pt / 48 dp for rule switches, condition/action remove buttons, Select option rows, column target menus, the "×" on J2's template row and the T3 Yes or no row. Every reorder (fields, options, rules, actions) has "Move up" / "Move down" in the menu and as actions (2.5.7) |
| Layout at 200% (M4) | T3 field values move under the field name; rule sentences wrap with no line limit; P13 column rows stack the column name, sample and target; P12's file card wraps; template rows wrap their subtitles |

### 17.2 Screen reader examples

| Element | Label | Hint / actions |
|---|---|---|
| Card | "Buy router. HOME-12. Doing. Due Friday. High priority. Blocked. 1 of 3 subtasks done." | Actions: Open, Move to To do, Move to Done, Complete, Pin, Delete |
| Completion circle | "Complete Buy router" / "Reopen Buy router" | Role checkbox, state checked/unchecked |
| Pending chip | "Not synced yet" | — |
| Status strip item | "Doing, 2 tasks" | Role tab, selected state |
| Dormant person | "Rajesh, not on Karyavali yet" | — |
| Floating "+" | "New task" | — |
| Avatar button | "Profile and settings" | — |
| OTP field | "Verification code, 6 digits" | — |
| Offline line | "Offline. Changes are saved on this phone." | — |
| Inbox row (M2) | "Unread. Buy router. Karan assigned you. Home setup. 2 minutes ago." | Actions: Mark as read, Open project |
| Progress ring (M2) | "Mark your part done. 1 of 3 done." (not an assignee: "Complete for everyone. 1 of 3 done.") | Role checkbox, state unchecked (not an assignee: button) |
| Blocked badge in T3 (M2) | "Blocked by 1 open task" | Button; scrolls to Relations |
| Comment (M2) | "Amit, 2 hours ago. Can you check the router? Edited. Reactions: thumbs up 2, including you. 1 reply." | Actions: Reply, React, Copy text, Edit, Delete |
| Reaction chip (M2) | "Thumbs up, 2 people, including you" | Button; double-tap removes yours |
| People picker row (M2) | "Rajesh, not on Karyavali yet, not selected" | Role checkbox |
| Attachment tile (M2) | "Photo, added by Amit on 3 Dec" | Actions: Open, Share, Set as cover, Delete |
| Member row (M2) | "Amit, Member" | Hint "Double-tap for options" |
| Linked task card (M3) | "Linked task from Work. Buy router. Review in Work. Doing here. Due Friday." | Actions: Open, Move to {allowed status}, Open original, Pin, Remove |
| Table row (M3) | "Buy router. Status Doing. Due Friday, overdue. Priority High. Assigned to Amit." | Actions: Open, Complete, Change status, Change due date, Change priority, Change assignees |
| Calendar day (M3) | "Friday 5 December, 3 tasks, 1 overdue, selected" | Button; actions Next month, Previous month |
| Lane header (M3) | "Amit, 3 tasks, expanded" | Button, heading; double-tap to collapse |
| Presence pill (M3) | "Amit and Priya are viewing this task" | Button; opens "Here now" |
| Picker group row (M3) | "Family, 4 people, 2 selected" | Checkbox, mixed state |
| Time spent row in T3 (M3) | "Time spent, 4 hours 15 minutes" | Button; opens Time spent |
| Field row in T3 (M4) | "Cost, 1,250.5" | Button; opens the editor |
| Yes or no row (M4) | "Paid, on" | Switch |
| Rule row in J20 (M4) | "Review handoff. When a task moves to Review, assign Amit. On." | Actions: Turn off, Edit, Move up, Move down, Delete |
| History entry by a rule (M4) | "Automation, rule Review handoff, assigned Amit. After Karan moved this to Review. 2 minutes ago." | Owner: button, opens the rule |
| Import column row (M4) | "Summary, example Fix login button, goes to Title" | Button; opens the target menu |

---

## 18. Notes for engineering and the data model

Things this spec needs that are not yet explicit in `architecture/data-model.md`. Flagged for the orchestrator; I have not changed any architecture file.

| # | Need | Suggestion |
|---|---|---|
| E1 | My Tasks "Mine" = assigned to me, or unassigned and created by me | Denormalise `responsibleIds` on tasks = `assigneeIds` if not empty, else `[creatorId]`. My Tasks queries `responsibleIds array-contains pid`. |
| E2 | "No priority" state | Make `priority` nullable (`null` = none). |
| E3 | Date-only vs timed due dates | Add `dueHasTime` (and `startHasTime`) boolean; reminders for date-only fire at a default time (9:00 local, assumption). |
| E4 | Personal project at sign-up | Created client-side after O5, idempotent (deterministic project ID derived from personId) so offline/retry never duplicates. |
| E5 | "Completed while blocked" in History | Audit `meta.openBlockers: [taskId]` on `status_moved` into a Done category. |
| E6 | History "Waiting to sync" group | Client renders pending local writes from the Firestore pending-write queue; no server change. |
| E7 | Offline assignment of a dormant contact | `ensureDormantPerson` is a callable, so assignment needs a queued intent (local outbox) resolved on reconnect. Alternatively allow a client-created placeholder ID that the function adopts. |
| E8 | Number change detection | Store, per local contact mapping, the device contact identifier and number label so a changed number in the same slot is detectable. |
| E9 | Manual contacts (P4) | Keep aliases private: `people/{pid}/contacts/{id}` readable by owner only, or device-only. Spec assumes account-private so they survive reinstall. |
| E10 | Shared on WhatsApp in History | Recommend yes (open point in whatsapp-share.md); type `shared_whatsapp` already exists. |
| E11 | Last view per project, filters, collapsed sections | Device-local storage; not synced. |
| E12 | Undo (if challenge C2 accepted) | Compensating write with `meta.undoOf: eventId`; History shows "undid". (C2 was rejected; kept for the record.) |

**M2 additions (2026-12-05).** Needs from section 12 that `architecture/data-model.md` does not yet cover. For the orchestrator and backend-m2; no architecture file was changed.

| # | Need | Suggestion |
|---|---|---|
| E13 | A task-only assignee can't read `projects/{id}`, but T3 needs the project's name, key, colour, statuses and tags (status pill, tags row, breadcrumb, My Tasks grouping, Search chip) | A Function-maintained projection, e.g. `projectCards/{projectId}` `{name, key, color, avatar, columns, tags, accessIds}`, where `accessIds` = members + current task-only assignees + people with own tasks only (`taskPeopleIds`, KD-103). Rule: readable when `pid in accessIds` |
| E14 | Task-only view lists every subtask (KD-77; it used to show only their own and "2 subtasks you can't see") | `inheritedIds` on each subtask: everyone assigned to a task above it. Their subtask query must add `inheritedIds array-contains pid` so rules allow it |
| E15 | Assignee rights follow the assignment, not the role (12.1): Viewers and non-members who are assigned can change status, their own `doneBy` entry, checklist `done` flags, and comment, react and attach in comments | Rules: on a task where `pid in assigneeIds`, allow those fields only. Comments and storage rules: create allowed for members (not viewers) and for assignees of that task |
| E16 | "Unassign me" | Rule allowing an assignee to remove only their own id from `assigneeIds` (and `responsibleIds`). History `assignee_removed` with `meta.self: true`; Inbox item to the creator |
| E17 | Comments with attachments | `comments.attachmentIds: string[]` (max 4) and `attachments.commentId?`. One storage object serves both the comment and the task grid |
| E18 | Mentions render with each viewer's L2 name | Store the body with tokens such as `@{personId}` and keep `mentionIds` derived from them (validated by rules or the Function). Push excerpts use the sender-side profile name |
| E19 | Threads one level deep | `parentCommentId` must point at a top-level comment (rules: the parent's `parentCommentId == null`). Reply notifications need the parent's `authorId` (the Function reads it) |
| E20 | Deleted comment with replies keeps a placeholder | Soft delete (`deletedAt`), body cleared on the comment doc; the old body lives only in the `comment_deleted` audit entry (A27) |
| E21 | Reactions limited to six | Rules validate the `reactions` keys against the fixed set (`thumbs_up, heart, laugh, party, surprised, thanks`) and that a person only adds or removes their own id |
| E22 | Completion edge cases (A23) | Everyone mode: when the last part is marked, move to the first Done status (Function, actor = last marker). Forced completion records `meta.forced: true, meta.doneCount`. Reopen goes to the first In progress status if `doneBy` is not empty. Unassigning the last not-done person completes the task |
| E23 | Inbox shape and badge | `inbox/{id}`: `type`, `projectId`, `taskId?`, `commentId?`, `actorIds`, `excerpt?`, `groupKey` (taskId + local day), `createdAt`, `readAt`. Written for dormant people too (no push). Add `people/{pid}.inboxUnread` (or a summary doc) kept by the Function for the tab and iOS app badge in the push payload |
| E24 | Push preferences and reminders | `prefs/main`: `push {assignments, mentions, comments, status, reminders}`, `reminderLead` (`at_time` \| `1h` \| `1d`), `timeZone` (IANA, from the device) for 9:00 local reminders of date-only tasks, and dismissed one-time cards |
| E25 | Reminders per person | `remindedAt` on the task can't track several assignees with different lead times. Use `remindedFor {pid: timestamp}` or `reminders/{taskId_pid}` docs, reset when `dueAt` changes |
| E26 | Member events need a project-level History (J12, J13) | `projects/{id}/audit/{eventId}` written by `onMemberWrite` (types `member_added`, `member_role_changed`, `member_removed`, `member_left`, `owner_transferred`, `member_joined`, `default_completion_changed`). Adding via "Add as a Member" also writes a task-level entry |
| E27 | Only the Owner adds people, changes roles and removes (A28) | Matches the current rules summary. "Remove and unassign" needs a Function (or callable) to unassign across tasks, credited to the Owner with `meta.reason: member_removed` |
| E28 | Transfer ownership is atomic and online-only | Callable `transferOwnership(projectId, toPersonId)`: swaps roles and `projects.ownerId` in one transaction; refuses pending people |
| E29 | Personal project has no other members (A21) | Rule: `members` writes on `personal_<pid>` allow only the owner's own doc. Assignments stay allowed (task-only) |
| E30 | Attachments | `attachments`: add `thumbPath` (512 px, uploaded by the client), `width`, `height`, `deletedAt`. Delete = soft delete of the doc plus removal of the Storage objects (privacy and cost; History keeps only the name). Client strips photo metadata before upload. An upload outbox is needed for offline (Storage does not queue offline) |
| E31 | Dormant first sign-in summary | The welcome card reads Inbox items with `createdAt < claimedAt`; `claimedAt` is on the person's own doc. No new field |
| E32 | Number-change Inbox item is written by the app | Allow the owner to create their own `inbox` items of type `number_changed` only (all other types are Function-only) |
| E33 | Saved filters | `savedFilters/{id}`: `name`, `scope` (`project` \| `my_tasks`), `projectId?`, `query` (sort, group, statusTypes, priorities, due, tagIds, assigneeIds, creatorIds, mine, blockedOnly, projectIds), `createdAt`. Max 10 per scope, enforced in the client |
| E34 | Global search includes task-only tasks, done ones too | Add a done-tasks listener for `assigneeIds array-contains pid` outside member projects (My Tasks' open query already covers open ones), within the existing scale note |
| E35 | Push payload | `{inboxId, type, projectId, taskId?, commentId?, badge}` plus iOS `thread-id` / Android group = taskId, and the Android channel id per P7 category |
| E36 | Invite link | `{appLink}` is a static store landing page; no token, no guest access (G7 OUT). Domain still open (whatsapp-share.md) |

**Validator additions (2026-12-05).**

| # | Need | Suggestion |
|---|---|---|
| E37 | Mention list and warning for task-only assignees (12.4.7) | Their client can read only the task: build the first group from `assigneeIds`, `creatorId` and comment authors. The "can't see" check for anyone else is unknown on their phone, so show the "may not be able to see" line; the Function decides who is notified, as for everyone |
| E38 | Status push collapse (12.16) | Set `apns-collapse-id` and the Android notification `tag` to `status-{taskId}` for `status` and `completed` pushes only. Mentions, replies, comments and assignments keep unique ids so they never replace each other |
| E39 | M2a/M2b split (12 intro) | Inbox docs and pushes start in M2b. Functions should not write `inbox/*` in M2a, or the first M2b Inbox opens with a backlog and a large badge. The welcome card (E31) is M2b |
| E40 | Tags are project-doc fields that only the Owner can write (M1 rules) | DECIDED 2026-12-05 (decisions-log): Members may add tags from T7 via a narrow rules exception that only allows adding to `tags`; renaming and deleting tags stays Owner-only (J8 hidden for non-owners). Viewers get no Create row |
| E41 | Rights changing while T3 is open (12.4.10) | T3 should derive its mode (member, viewer, task-only, none) from live listeners on the member doc and the task's `assigneeIds`, not once on mount |

**M3 additions (2026-12-05).** Needs from section 12A that `architecture/data-model.md` does not yet cover, or covers differently. For the orchestrator and the M3 backend; no architecture file was changed.

| # | Need | Suggestion |
|---|---|---|
| E42 | Linked task shares only title, status, due date, ID and project name/colour (12A.2, A43) | `snapshot` becomes `{title, statusLabel, statusCategory, dueAt, dueHasTime, shortId, projectName, projectColor, archived, updatedAt}`. **Drop `assigneeIds` from the snapshot** (the data model has it; it would expose the original's people to the holder project). Mirror docs keep `assigneeIds: []`, `responsibleIds: []`, `tagIds: []`, `priority: null`, so My Tasks, reminders, the digest and people/tag filters skip them with no special case |
| E43 | Lifecycle (12A.2, A46, A50) | `linkState: live | frozen`, plus `frozenReason: deleted | no_access` and `frozenAt`. The access anchor is the mirror's `creatorId` (the adder), not the holder project. Revive automatically when the reason clears (source restored, access regained). Recheck on: source assignee change, source project member change, source delete/restore, source move. `onMemberWrite` already "freezes mirrors on access loss"; it also needs the revive path and the task-only case (adder unassigned) in `onTaskWrite` |
| E44 | Category sync (decision #1, A44) | When the source's `statusCategory` changes, the Function sets the mirror's `columnId` to the first column of that category in the holder project (fallback: first `open` column when the category has none) and writes mirror History (`actorKind: system`, type e.g. `mirror_synced`, meta `{statusLabel, category, fromColumnId, toColumnId}`). A change within the same category only refreshes `snapshot.statusLabel`. Rules: holder Owner/Members may write only `columnId`, `order`, `archived`, `deletedAt` (+ `lastModifiedBy`, `updatedAt`) on a mirror, and while `linkState == live` the new column's category must equal `snapshot.statusCategory` (or the fallback); frozen mirrors may go to any column |
| E45 | Creating a mirror, offline too (12A.3, 12A.5) | Client writes `{kind: 'mirror', source {projectId, taskId}, columnId, order, creatorId, snapshot}` with a provisional snapshot from cache. Deterministic id `mirror_{sourceProjectId}__{sourceTaskId}` enforces one per project. Rules: caller is Owner/Member of the holder; source readable by the caller (`get()` on the source task: project member or in `assigneeIds`/`responsibleIds`); source is not itself a mirror; source project ≠ holder project. The Function overwrites the snapshot; if access fails on sync it soft-deletes with `serverNote {code: 'mirror_denied'}` (T3 "Couldn't add this Linked task…") |
| E46 | Fan-out and the original's footer (12A.6, A53) | Collection-group single-field index on `source.taskId` (with `kind`) to find mirrors of a task on each source write; only snapshot-relevant field changes fan out. Server-written `mirrorCount` (live mirrors) on the source for "Also shown in {n} other projects" and the delete-alert line |
| E47 | History split (A48) | Source audit `mirror_added` / `mirror_removed` must **not** carry the holder project id or name (source members can read it). Holder details live only in the mirror's own audit. Mirror audit types: `mirror_added`, `status_moved` (placement), `mirror_synced`, `mirror_frozen`, `mirror_resumed`, `mirror_followed_repeat`, comment events |
| E48 | Notifications (A49) | Status/completed events on a source add the `creatorId` of each live mirror (if they can still read the source, not the actor, not already in the set). Mirror comments: recipients = mirror creator + mirror commenters + mentioned people who can read the mirror; never source people. This changes M2b's "Silent: … Linked tasks" rule. New Inbox type `mirror_frozen` (Inbox only, to the creator), and the Inbox row for a mirror's comment links to the mirror |
| E49 | Original archived (A50) | `snapshot.archived = task.archived || project.archived`. Project archive/unarchive needs `onProjectWrite` to fan out to mirrors of all that project's tasks (or the client derives it from `projectCards`, which holder members can't read, so fan-out is preferred) |
| E50 | Move to project (12A.7, A54, A55) | Callable `moveTask({projectId, taskId, toProjectId})`, online, transactional per task: create the task under the target (same `taskId` keeps client references simple), copy subcollections (`comments`, `attachments`, `timeLogs`, `links`, `audit`), map `columnId` by category and `tagIds` by tag name (case-insensitive; drop the rest), assign a new `number`, keep `previousShortIds[]` for Search "Go to {old ID}", subtree moves with it (a moved subtask alone gets `parentId: null`). Leave a tombstone on the old path `{movedTo {projectId, taskId}, deletedAt}` so old Inbox rows, relation rows and links resolve. Update inverse relation docs' `otherProjectId`, re-point mirrors' `source`, recompute task-only access for assignees not in the target. Storage objects live under `attachments/{p}/{t}/…`: copy them (or let Storage rules resolve through the tombstone). Audit `moved_project` meta `{fromProjectId, toProjectId, fromShortId, toShortId, droppedTagNames}`. Inbox type `moved_project` (Inbox only) to assignees + creator. Queued offline writes that land on the tombstone path after the move are refused by rules; the client re-targets them through `movedTo` when the person can read the new task, else marks them "Not saved" (12A.7). Open T3 screens follow `movedTo` via their listener |
| E51 | Make a copy (12A.8, A56, A57) | New task carries `copyOf {projectId, taskId}`; `onTaskWrite` on create writes the `clones` (copy) / `cloned_by` (original) relation pair server-side (client relation rules keep refusing those types) and History `copied_from` / `copy_made` instead of two `link_added` entries. Subtasks are created by the client in the same batch without `copyOf`. Tag mapping by name happens on the client. Works offline |
| E52 | Time spent (12A.13, A62) | `timeLogs/{id}`: `{personId, minutes (1–10080), note (≤ 200), workDate 'YYYY-MM-DD' (local), createdAt, updatedAt, deletedAt, lastModifiedBy}` replacing `loggedAt`. Create: Owner/Member or `pid in assigneeIds`, `personId == pid`, task live and unarchived. Edit/soft-delete: own entries. Function maintains `timeLoggedMinutes` and, for the per-person lines without reading every log, `timeByPerson {pid: minutes}`. Audit `time_logged`, `time_edited`, `time_deleted`. Never notified |
| E53 | Recurrence (12A.14, A63) | Replace `recurrence {rule, nextAt}` with `{freq: daily|weekly|monthly|yearly, interval, byWeekday[], monthMode: day|weekday, ends {type: never|on|after, on?, count?}, basis: due|completion, tz, seriesId, index, nextTaskId?}` ("Every weekday" = weekly, interval 1, Mon–Fri). The next task is created in `onTaskWrite` when the task enters the done category and `nextTaskId` is null; deterministic id (e.g. `{taskId}_r{index+1}`) makes retries and re-completion idempotent. The scheduled "recurrence" job in the Functions table is not needed. The next task copies title, description, priority, tags, assignees, completion mode, checklist (unchecked), recurrence; fresh `remindedFor`; live mirrors re-point to it. Audit `recurrence_set/changed/stopped`, `recurrence_spawned` (meta `nextTaskId`, `last: true` at the end), `created_from_recurrence`. The assignment notifier must skip tasks created from a recurrence (no "assigned you"). Date math in `tz`: month-end clamps to the last day and returns to the rule's day next time; timed tasks keep wall-clock time across DST; `ends.count` includes the first task (`index` 0). Clearing `dueAt` on a repeating task clears `recurrence` (`recurrence_stopped`). **Replaced by KD-86:** no due date, and the next one is made on its day (architecture/data-model.md, Repeats) |
| E54 | Daily summary (12A.15, A64) | `prefs/main.digest {enabled (default true since KD-42: unset is on, only an explicit false is off), time 'HH:mm' (default '08:00')}`; `people/{pid}.digestNextAt` (UTC) recomputed by a Function when prefs or `timeZone` change, at sign-up (active people only) and after each run; people from before KD-42 with unset prefs got it from a one-time backfill. `sendDigest` every 15 min: people with `digestNextAt <= now` (index), counts from collection-group `tasks` on `responsibleIds CONTAINS pid, archived == false, deletedAt == null, statusCategory in [open, in_progress], dueAt <= end of local today` (new composite index) and yesterday's Inbox rows with `readAt == null`. Skip empty days. Inbox type `daily_summary` (not mergeable, `groupKey digest_{date}`, meta `{dueToday, overdue, updates, titles[]}`), push category `digest` (new Android channel, iOS passive). The switch gates generation, unlike the other push switches. Uses the second of the 3 free Scheduler jobs |
| E55 | Presence (12A.16, A65) | RTDB `/presence/{taskId}/{personId}/{connectionId}: {at: serverTimestamp}` with `onDisconnect().remove()`; the client removes it on leaving T3 or backgrounding and calls `goOffline()` when no shared T3 is open. **RTDB rules cannot read Firestore membership**, so, as DECIDED 2026-12-05 (decisions-log E55), a Function mirrors each task's access list into RTDB `taskAccess/{taskId}/{pid}: true`, and presence rules require the reader and the writer to be on it (write only under your own `auth.token.pid`; never read the root). The list = project members (Owner, Member, Viewer) + current `assigneeIds` (task-only access); for a mirror it is the holder project's members only, never the source's people. The Function must update it on member add/remove/role writes (fan-out to every task of the project), assignee changes, moves (old list removed, new written), deletes (removed) and restores. The client hides the pill when its own entry is missing. Cost is not in `architecture/costs.md` yet: RTDB bills about $5 per GB stored and $1 per GB downloaded; presence payloads are ~100 B per change, so it stays near $0, with a 200k simultaneous-connection limit per database on Blaze |
| E56 | Groups (12A.17, A66) | `groups/{id}`: `{name (1–40), memberPersonIds (≤ 50), createdAt, updatedAt}`, owner-only (already in the rules summary). Dormant contacts need `ensureDormantPerson` (offline queue as E7). `reassignPerson` with `all_mine` should also swap the person id in the caller's groups |
| E57 | Views (12A.9–12A.12) | Last view, Table columns, lane mode and collapsed lanes are device-local (E11). The selected calendar day is not stored (the view opens on today). Table, Calendar and Swimlanes read from the existing board listener; no new queries. Table header sort is the same setting as J4 sort |
| E58 | One-time Linked task warning (A45) | A permanent flag, e.g. `prefs/main.seen {linkedTaskWarning: true}`. Not `dismissedCards`, which hides a card for only 30 days |
| E59 | Search for moved and linked tasks (12A.2, 12A.7) | The client indexes `previousShortIds` for "Go to"; it hides a mirror from global Search when its `source` task is in the local cache |

**Validator additions (M3, 2026-12-05).**

| # | Need | Suggestion |
|---|---|---|
| E60 | Date-only due dates must not shift between time zones (Calendar, 12A.11; reminders; digest) | When `dueHasTime == false`, treat the date as a floating calendar day: store and compare it as `YYYY-MM-DD` (e.g. `dueDate` alongside `dueAt`, or `dueAt` at 00:00 UTC read as a UTC date), never as local midnight converted to an instant. Timed due dates stay instants shown in the device zone |
| E61 | Linked tasks in views (12A.10, 12A.11, 12A.12) | Views must read `kind == 'mirror'` and apply 12A.6 limits: no completion circle, no due-date drag or "Change due date", placement restricted by E44 rules. The client checks before showing the drop target; rules are the backstop |
| E62 | Copy with assignees (16.3) | A copy created with assignees fires the normal assignment notification for each assignee except the actor; only the copy itself (the Clones pair, History) is silent |

**M4 additions (2026-12-05).** Needs from section 12B that `architecture/data-model.md` does not yet cover (it has only `fieldDefs: map`, `fields: map`, `rules/{ruleId} {trigger, conditions, actions, enabled}` and `runAutomation`). For the orchestrator and the M4 backend; no architecture file was changed.

| # | Need | Suggestion |
|---|---|---|
| E63 | Field definitions (12B.2–12B.4) | `projects.fieldDefs`: map `fieldId → {name (1–24), type: text\|number\|date\|select\|yesno, options: [{id, name (1–30)}] (select, 1–20, ordered), order, createdAt, deletedAt}`. Max 10 live (rules: map size; names unique ignoring case and not reserved are checked in the client builder, like tags). `type` is immutable after create (rules compare before/after). Soft delete keeps the id from being reused |
| E64 | Field values (12B.5) | `tasks.fields` map `fieldId → value`: text string ≤ 500; number double (≤ 15 digits, 4 decimals, rounded in the client); date `'YYYY-MM-DD'` floating day (E60); select `optionId`; yesno bool. Absent = empty (yesno absent = false). Rules: map size ≤ 10, values are primitives of those shapes; editors are Owner/Member only (assignee-only and Viewer writes may not touch `fields`). `onTaskWrite` drops keys whose def is deleted or whose type doesn't match (backstop) |
| E65 | Task-only people read field rows (12B.1) | `projectCards/{projectId}` (E13) also carries `fieldDefs` (live ones) |
| E66 | Deleting a field or option (12B.2) | `onProjectWrite` diffs `fieldDefs`: for a deleted def or option, query the project's tasks having that key/value (`fields.{fieldId} != null`, needs a per-field query, fine at ≤ 10 fields), clear it in batches and write one audit entry per task (`field_deleted` / `field_option_deleted`, actor = `lastModifiedBy` of the project write, meta `{fieldName, fieldType, oldLabel}`). Same diff pauses rules that reference it (E73). Project audit (E26 collection) gets `field_added/renamed/deleted`, `field_option_added/renamed/deleted` |
| E67 | Field History (16.3 M4) | Audit `field_changed` with `field: 'custom:{fieldId}'`, meta `{fieldName, fieldType, oldLabel, newLabel}` (labels snapshot option names and formatted values so renames and deletes never break old entries; the client still formats numbers and dates for the reader from `old`/`new`) |
| E68 | Fields across Move, Copy, Repeat, Templates (12B.2) | Map by `(name ignoring case, type)`: `moveTask` (E50) and `buildTaskCopy` (E51) map field ids and option ids (options by name), drop the rest and report `droppedFieldNames` (T19 / T16 lines; move audit meta). The recurrence spawner (E53) copies `fields` as is |
| E69 | Filters, sorts and columns (12B.6) | All client-side over the board listener (no new queries or indexes). Saved filter `query.fields: {fieldId: criterion}` is one key (stays within the 20-key cap); unknown field or option ids are ignored on apply. Table field columns, Group by and Lanes by field are device-local (E11, E57) |
| E70 | Search (12B.6, 12B.11) | The on-device index adds Text values, Select option names and `importRef` (E78) |
| E71 | Rule document (12B.7–12B.9) | `projects/{p}/rules/{ruleId}` `{name (1–40), enabled, order, trigger {type: created\|moved_to\|completed\|subtasks_done\|field_changed, columnId?, field? ('priority'\|'dueAt'\|'tagIds'\|'assigneeIds'\|'custom:{id}')}, conditions [{kind, op?, value?}] (≤ 3), actions [{kind, value?}] (1–3), state: active\|paused, pausedReason? {code: status_deleted\|tag_deleted\|field_deleted\|option_deleted\|person_left\|too_often\|needs_person, label}, createdAt, updatedAt, lastModifiedBy}`. Rules: Owner of the project reads and writes (Members can't read: rules may name people and are owner settings), ≤ 10 per project enforced by the client and a Function backstop. Shapes validated by a shared `validateRule` in `packages/shared` (client and Function) |
| E72 | Recent runs (12B.9) | `rules/{id}/runs/{runId}` `{at, taskId, shortId, title, outcome: done\|skipped, applied: [{kind, label}], skipReason?}`, Function-written, Owner-readable; the last day's records and the newest 50 older ones are kept. Not History (History is the task audit) |
| E73 | Where and when rules run (12B.7) | Evaluate inside `onTaskWrite` (it already has before/after and runs on every task write), after the audit entry, so `runAutomation` is not a second trigger. Skip unless the write is a person's: rules write with the Admin SDK and stamp `automation {ruleId, runId}` on the task; imports, recurrence spawns, mirror syncs, moves and template starter tasks carry `origin: import\|recurrence\|system\|template\|bulk` (client-set for template, server-set otherwise). `bulk` marks writes that change many tasks from one settings action: J6 delete-and-move, J7 type change, tag/field/option clean-up (E66), "Remove and unassign" (E27) and P8 number moves. Those writes never evaluate rules (loop protection, and no rule storms from one settings change). Skip archived/deleted tasks, mirrors and archived projects. Gate on a denormalised `projects.activeRuleCount` (Function-maintained on rules writes) and cache a project's rules per instance for 60 s, so projects without rules cost nothing extra. "All subtasks done" = on a subtask write entering done, read the parent and count its open direct subtasks (`subtaskCount`/`subtaskDoneCount`, E14). Apply each rule's actions in one write per rule, in `order`; skip actions that change nothing; never move a task with `openBlockerCount > 0` into a done column |
| E74 | Automation audit and actor (12B.10) | Audit entries from a rule: `actorKind: 'automation'`, `actorId: ruleId`, meta `{ruleName, causeActorId, causeEventId, causeType}` (the second line). The diff-based audit in `onTaskWrite` must recognise the `automation` stamp so the rule's own write is logged once as automation, not as the cause person |
| E75 | Pausing (12B.7) | `onProjectWrite` (columns, tags, fieldDefs diffs) and `onMemberWrite` (person removed or left) set `state: paused` + `pausedReason` on rules that reference the removed id (template rules with a stripped person start `paused` with code `needs_person` and no Inbox row), write project audit `rule_paused` and Inbox `rule_paused` to the Owner. Running often never pauses a rule (KD-56). Transfer of ownership keeps rules (the new Owner sees them) |
| E76 | Notifications from rules (12B.10) | The notifier takes `actorKind` and excludes `causeActorId` as if it were the actor. Inbox rows reuse `assigned` / `status_moved` / `completed` with `meta.ruleName` (copy from 16.3 M4); new Inbox types `rule_paused`, `import_assigned`, `import_done`, `import_stopped` (all Inbox only). Status collapse ids unchanged (E38). Due-date actions count days in the Owner's `prefs/main.timeZone` and write a floating date (E60) |
| E77 | Import pipeline (12B.14) | Parse, map and preview on the device (offline). On "Import": upload a normalised payload (`{target, statuses, tags, fieldDefs, tasks[{row, title, notes, columnKey, priority, tagNames, assigneeIds, dueDate, startDate, parentRow, fields, checklist, importRef}], relations}`) to Storage `imports/{pid}/{importId}.json` (≤ 5 MB) and create `people/{pid}/imports/{importId}` `{state: queued\|running\|done\|stopped, fileName, projectId, total, written, skipped, problems[≤ 100], createdAt}`. A Firestore-triggered Function (2nd gen, retries on, 540 s timeout) checks the caller (Owner of an existing target, or creates the project with the caller as Owner), creates statuses, tags and fields first, reserves numbers with one `nextNumber += n` transaction, writes tasks in batches of ≤ 400 with deterministic ids `imp_{importId}_{row}` (a retry resumes without duplicates) carrying `origin: 'import'`, a preset `number` (so `onTaskWrite` skips numbering), and no notifications or rules; then writes relations, audit `task_imported` (meta `{fileName, importRef}`), one Inbox row per assignee and one for the importer, and deletes the upload (plus a 1-day Storage lifecycle rule). Task-only access fan-out (E13, E55) runs as for any assignment. Phone matching uses `matchContacts` (hashed); file numbers are never stored; dormant people via `ensureDormantPerson`. Name matching is unique-only (two people with one name → unmatched). One running import per person (reject a second `queued` doc). Parser must read Jira's default date format (`dd/MMM/yy h:mm a`, English month names, e.g. `05/Dec/26 3:15 PM`) as well as ISO and numeric dates; accept UTF-8 with or without BOM and UTF-16 (Excel "Unicode text"), and fail other encodings with the step 1 re-save message. Strip the export's leading apostrophe guard (E79) on Karyavali CSV |
| E78 | Imported original IDs (12B.11) | `tasks.importRef` string ≤ 32 (the Jira key or the file's ID), create-only. Search "Go to ABC-12" matches it with the subtitle "Imported from ABC-12" (kept apart from `previousShortIds`, which mean "moved") |
| E79 | Export (12B.13) | Callable `exportData({scope: project\|all, projectId?, format: csv\|json, includeArchived, includeActivity})`, online. Checks membership (any role); excludes task-only tasks of others' projects, deleted tasks and mirrors; includes rules only for the Owner. Writes `exports/{pid}/{exportId}.{csv\|json\|zip}` to Storage and returns a signed URL valid 15 minutes; 1-day lifecycle delete; ≤ 10 per person per day (`people/{pid}.exportCount {date, n}`), counted when a file is ready; a retry within the URL's 15 minutes reuses the file. CSV text cells starting with `=`, `+`, `-` or `@` get a leading `'` (formula-injection guard). Names are the caller's L2 names: the client sends its contact-name map for the people involved (names never leave the phone otherwise), or the Function writes profile names and the client rewrites the name columns before sharing; prefer the latter (no contact names on the server). JSON carries opaque person ids and no phone numbers. JSON schema `{format: 'karyavali', version: 1, exportedAt, projects: [...]}` lives in `packages/shared` and is the import contract |
| E80 | Templates (12B.15–12B.17) | `people/{pid}/templates/{id}` `{name (1–40), icon, color, columns[], tags[], fieldDefs[], rules[] (person values stripped → that rule saved and later created `paused`, `needs_person`), defaultCompletionMode, starterTasks[≤ 50] {title, description (≤ 2,000 in a template, to stay under the 1 MiB document limit), priority, tagNames, fields, checklist, subtasks[] (≤ 3 levels)}, createdAt}`, owner only, ≤ 20 (client). Built-ins are constants in `packages/shared` with i18n keys. Using a template is one client batch (offline): project, rules docs, starter tasks with `origin: 'template'` (skipped by rules; numbered on sync as usual), audit `created_from_template`; project audit `project_from_template` |
| E81 | Costs (not yet in `architecture/costs.md`) | Rules: no extra trigger (E73); each rule run = 1 task write + 1 audit write per changed field + 1 runs write, and its own `onTaskWrite` invocation, so a project with busy rules roughly doubles writes on matching edits (still cents at 1,000 users). Import of 2,000 tasks ≈ 2,000 task + 2,000 audit writes + 2,000 trigger invocations + RTDB access writes: under $0.01. Export of a 1,000-task project with History ≈ 20k reads ≈ $0.01; Storage in Mumbai has no free tier but files are small and deleted after a day. Add a section to costs.md |

---

## 19. Assumptions

Calls I made without asking, per the brief. Each is easy to reverse.

| # | Assumption |
|---|---|
| A1 | Default launch tab after sign-up is My Tasks; later launches reopen the last tab. |
| A2 | The Personal project is created automatically, named "Personal", owned by the user, renamable and archivable like any other. While it is archived, New task outside a project says so and offers Unarchive (T2, KD-2). |
| A3 | Its key is `ME` (IDs read "ME-12"). |
| A4 | Pin uses a pin icon and the word "Pin" for projects and tasks (glossary K8 says pin/star; one word avoids confusion with priority). |
| A5 | Priority has four levels plus "None" (unset), default None. |
| A6 | Tapping the project title in J3 opens Project settings (same as ⋯ → Project settings), as in Messages/Notes folder headers. |
| A7 | Due dates are date-only by default; time is optional. |
| A8 | (Superseded by D7/D8: quick add and its date suggestion were removed.) Quick add date suggestions are English only and applied only when the user taps the suggestion chip (no silent parsing). Treat as M1 stretch. |
| A9 | Concurrent edits to the same field: last write wins; History shows both. No conflict dialog in v1. |
| A10 | Archive is available on any task, not only done ones; archived tasks are read-only until unarchived. |
| A11 | Viewers cannot comment (read-only role), except on tasks assigned to them (A37). |
| A12 | Superseded by A24 (written before task-only access was accepted). |
| A13 | Deleted tasks have no permanent-delete action in the UI (retention is forever by decision). |
| A14 | Superseded by D1: the country field defaults to India +91. Local numbers without a "+" code (address book, typed) are read with the SIM / mobile network country, else India; never the device locale. |
| A15 | Board columns default to To do / In progress / Done for new projects (data model; column id `doing` kept, D17). Their names are in the creator's app language when the project is made (blank, Personal and imported projects too: "Offen / In Arbeit / Erledigt" in German); afterwards they are data (D16). |
| A16 | Content icons use Lucide; tab bar icons use SF Symbols on iOS and Material Symbols on Android. |
| A17 | Statuses: minimum one Not started and one Done per project. |
| A18 | Project keys are unique among the projects you own, 2–5 characters, A–Z and 0–9, starting with a letter. |
| A19 | Inbox replaces nothing in M1; notification permission is never asked in M0/M1. |
| A20 | Recently-used tags and projects are not shown as suggestions in M1 (keeps quick add predictable). |
| A21 | The Personal project never has other members; its tasks can still be assigned to people, who get task-only access. |
| A22 | Up to 10 assignees per task. |
| A23 | Everyone completes edge cases: unassigning the last not-done person completes the task; adding someone to a done task keeps it done; reopening keeps parts already marked; switching to Anyone completes with a part done completes the task (the menu says so). |
| A24 | Mentioning someone who can't see the task: the Owner can "Add to project and send"; anyone can "Send anyway", and then that person is not notified. Assigning is never offered from a mention. |
| A25 | Threads are one level deep; replying to a reply stays in the same thread with an @mention pre-filled. |
| A26 | Reactions are a fixed set of six (👍 ❤️ 😂 🎉 😮 🙏); no full emoji picker; no History entry and no notification. |
| A27 | Only authors edit or delete their comments (no Owner moderation in v1). The deleted text stays visible from the History entry, in line with the complete audit trail (F6); the delete alert says History keeps a record. See owner questions. |
| A28 | Only the Owner adds people to a project, changes roles and removes people (matches the rules summary). Members can still assign anyone, which gives task-only access. |
| A29 | `{appLink}` is a store landing page on the project's own domain, still to be chosen; it carries no token. |
| A30 | Invites sent through the system share sheet are not logged in History (the app can't know if they were sent). WhatsApp shares are logged (F5). |
| A31 | Being added to a project or assigned needs no acceptance; "Leave project" and "Unassign me" undo it. |
| A32 | Saved filters are personal and belong to one place (a project or My Tasks), up to 10 per place. |
| A33 | Pushes have no actions (no inline reply) in v1. |
| A34 | P7 switches affect push only; the Inbox always records. One global reminder lead time; date-only tasks are reminded at 9:00 local time. |
| A35 | Removing a member, or someone with own tasks only (KD-103), keeps their assignments (and so access to those tasks) unless the Owner picks "Remove and unassign". |
| A36 | Task-only assignees tick but don't add or delete checklist items, attach files only through comments, can Share, and can "Unassign me". |
| A37 | A Viewer who is assigned a task gets assignee rights on that task only. |
| A38 | Inbox grouping merges unread items per task per day; mentions and assignments never merge. Rows are never deleted. |
| A39 | Comments read oldest first (conversation); History stays newest first (M1). |
| A40 | Photos lose location metadata before upload; any file type except video can be attached; the cover is never set automatically. |
| A41 | Transfer ownership needs a connection; other member changes queue offline. |
| A42 | The Inbox tab ships with push in M2b; M2a keeps the three M1 tabs. |
| A43 | A Linked task shows only the original's title, status name and type, due date, short ID and project name and colour. No notes, priority, tags, assignees, subtasks, checklist, comments, attachments or time (decisions-log open 1 named title, status and due date; ID and project name are needed to tell where it is from). |
| A44 | A Linked task can sit only in statuses of the original's status type; if the holder project has no status of that type, it uses the first Not started status. A change of type moves it to the first status of the new type; a change within a type does not move it. |
| A45 | The privacy warning shows once per account, the first time a Linked task goes into a project with other people; never for the Personal project. |
| A46 | A Linked task stays up to date while the person who added it can see the original, wherever that person is. It stops updating when the original is deleted or that person loses access, keeps its last values, and updates again automatically when the reason goes away. While stopped it may sit in any status. |
| A47 | Linked task T3 shows only the shared rows (Due date; no Priority, Tags or Assignees rows). This is a deliberate exception to verdict change 6, because nothing else is shared. |
| A48 | History: the original records "added to / removed from another project" without naming it; the Linked task records only its own events. Full History of the original is one tap away ("Open original") for people who can see it. Closes the open question "Audit trail for linked mirrors". |
| A49 | Decision #7's "the people on a mirrored task's source" is read as: the person who added an up-to-date Linked task is told about the original's status moves and completion. Comments on a Linked task notify only people in the holder project, because the original's people can't see it. (Owner question 1.) |
| A50 | An archived original (or one in an archived project) keeps its Linked tasks up to date, marked "Archived in {project}". |
| A51 | Linked tasks follow the original when it is moved to another project and when it repeats (they show the next one). |
| A52 | Linked tasks never appear in My Tasks, due reminders or the daily summary; global Search shows one only when you can't see its original. |
| A53 | The original's T3 says "Also shown in {n} other projects" (count only, no names) to people who can see it. |
| A54 | Move to project needs a connection. Status maps to the first status of the same type; tags map by name and the rest are removed (listed in the alert); everything else moves; the old ID keeps working. Assignees not in the target keep task-only access. |
| A55 | Moving a subtask on its own makes it a top-level task in the target project. |
| A56 | Make a copy keeps the title unchanged; Subtasks and Checklist are on by default, Assignees off; notes, priority, tags, dates and repeat are copied; comments, History, attachments and time spent are not; the copy opens afterwards. |
| A57 | The clone relation is shown as "Clones" (on the copy) and "Cloned by" (on the original), created only by Make a copy, removable like any relation, not offered in T12, and never blocks. |
| A58 | The last view is remembered per project per device; with none, a project opens in List (F-5a). Views are picked from the ⋯ menu "View" group (F-5f). |
| A59 | Table shows top-level tasks only, flat (no Group by); header sort is the J4 sort; cells edit through the existing pickers; columns are chosen per project per device. |
| A60 | Calendar plots due dates only (no start-date spans, no projected repeats); dropping on a day keeps any set time; the grid collapses to a week while scrolling the agenda. |
| A61 | Swimlanes lanes by Assignee, Priority or Tag; a task with several assignees or tags shows in each lane; drag changes status only, never the lane. |
| A62 | Time spent uses hours and minutes fields (no text parsing), at most 24 hours per entry, today or past dates; no timer; no roll-up from subtasks; only authors edit or delete entries; assignees can log. |
| A63 | A repeating task has no due date, and once completed its next one appears on its next day (KD-86; was: at once). Missed days are skipped; subtasks, relations, comments, attachments and time are not carried over; changing a repeat affects only what happens at the next completion. |
| A64 | Daily summary is on by default (KD-42, 2026-12-24; was off by default): on for everyone who never set the switch, an explicit off is kept; at 8:00 local time when on, skipped on empty days, quiet as a push, and lands on My Tasks. Its switch turns the Inbox row off too, unlike the push-only switches (A34). |
| A65 | Presence shows only on tasks other people can see; there is no setting to hide yourself; no typing indicators and no field locks. |
| A66 | Groups are private, up to 50 people each; adding a group adds the individuals at that moment; groups can't be @mentioned and are never members or assignees themselves. |
| A67 | T15 and T17 add on tap and remove on a second tap while the sheet is open; there is no toast and no undo after closing (K9). So neither sheet has a "Cancel" button, only "Done" (Android "×"). |
| A68 | Repeats: a missing month day uses the month's last day (29 Feb → 28 Feb in other years); dates are counted in the time zone saved with the repeat; timed tasks keep their clock time across daylight saving; "After {n} times" counts the first task; removing the due date stops the repeat. |
| A69 | The daily summary's "updates yesterday" counts only yesterday's Inbox rows that are still unread. |
| A70 | A copy made with assignees notifies them as a normal assignment; the copy itself notifies no one. |
| A71 | Custom fields have five types: Text, Number, Date, Select and Yes or no. No multi-select (Tags already do it), Person (Assignees exist; access and notification questions), URL (C8 web links are OUT; Text makes addresses tappable), formulas or currency. Closes the open question on field types. |
| A72 | Fields never show on cards or rows (D12 card layout customisation is OUT). They show in T3, Table columns, filters, sorts, Group by and Lanes (Select). |
| A73 | Up to 10 fields per project and 20 options per Select field; a field's type never changes; no required fields (E4 OUT), defaults or help text. |
| A74 | Every field shows on every task of the project in T3, empty ones as "Add", after Assignees and before Start date (keeps one shape per project, verdict change 6). |
| A75 | Deleting a field or an option clears its values and writes a History entry on each affected task; renames write no task History (names are labels). |
| A76 | A rule is one "When", up to three "Only if" (all must match) and one to three "Then", up to 10 rules per project, Owner only. |
| A77 | Only people's changes start rules: changes by rules, imports, repeats, Linked task updates, moves and template starter tasks never do. This makes loops impossible. Rules run top to bottom; a later rule wins a conflict. |
| A78 | No scheduled or overdue-based rules and no actions that send messages, call the web, create, delete or move tasks in v1. |
| A79 | A rule pauses, and the Owner is told, when a status, tag, field, option or person it uses goes away. Running often never pauses it (KD-56). Actions that can't apply once are skipped and listed in "Recent runs". |
| A80 | Rule-made changes notify as the same change by a person would; the person whose change started the rule counts as the actor and gets nothing. |
| A81 | Rules never complete a blocked task (the warn-and-override of C10 needs a person). |
| A82 | Import reads CSV (Jira "CSV (all fields)", spreadsheets, Karyavali CSV) and Karyavali JSON. Jira JSON (REST API output) and Jira XML backups are not supported in v1. (Owner question 1.) |
| A83 | Imports are limited to 5 MB and 2,000 tasks; the importer is the creator; comments, History, attachments and time spent are not imported; the original ID stays searchable. Import into an existing project is Owner-only. |
| A84 | Import matches people by phone number or exact name among members and contacts, always shown for checking; matched people get task-only access unless "Add these people to {project}" is on; each gets one Inbox row, no push. |
| A85 | Export runs on the server (needs a connection) because comments and full History aren't on the phone; CSV or JSON; names only, never phone numbers; any member, Viewers included, can export; up to 10 exports a day. |
| A86 | Four built-in templates (Home, Trip, Event, Software project), none with rules. Saved templates are private, up to 20, saved by the project Owner, replaced by saving again under the same name; there is no template editor and no template sharing. |
| A87 | A template carries structure (statuses, tags, fields, rules, completion default, icon and colour) and optional starter tasks; never people, dates, repeats, comments, History or attachments. Starter-task notes are capped at 2,000 characters in a template. |
| A88 | J21 Edit rule is a push, not a sheet, because it goes deeper (value lists) and links to tasks (recent runs). |
| A89 | On iOS, P12 and P13 opened from P11 push inside P1's sheet stack instead of stacking a second sheet (section 7). |
| A90 | Rule due-date actions count days in the project Owner's time zone and set a date-only due date (keeping an existing time of day). |
| A91 | Changes that touch many tasks from one settings action (deleting a status and moving its tasks, changing a status type, deleting a tag, field or option, "Remove and unassign", P8 number moves) never start rules. Added by the M4 validator to stop rule and push storms. |
| A92 | One import at a time per person. The import file stays on the phone; phone numbers in it are used only for hashed matching and never stored. |
| A93 | Import name matching needs a unique match: a name shared by two people starts unassigned with "{n} people are called {name}. Choose one." |
| A94 | Exported CSV text that starts with =, +, - or @ gets a leading apostrophe (formula-injection guard), removed again by P13. Exports count toward the daily limit only when a file is ready. |
| A95 | Saved-template rules that name a person start paused ("choose a person for it") in the new project, with no Inbox row. |

**Owner questions (M3).** Both resolved on 2026-12-05 (decisions-log).

1. ~~Is the reading in A49 right?~~ Yes: the person who added a Linked task receives the original's status changes; the original's people get nothing from the Linked task (decisions-log "#7 mirrors (A49)").
2. ~~Presence: open read by task id, or stricter?~~ Stricter: a Function-maintained RTDB `taskAccess/{taskId}/{pid}` list, and presence rules require the reader to be on it (decisions-log "E55 presence"; E55 above updated).

**Owner questions (M4).** Both resolved on 2026-12-05 (decisions-log).

1. ~~Jira import: is the Jira CSV export enough for v1 (A82)?~~ Yes: import v1 = Jira "CSV (all fields)", generic CSV and Karyavali JSON; no Jira JSON (decisions-log "J6").
2. ~~Fields on cards?~~ Never on cards or rows; D12 stays OUT (decisions-log "B17 / D12").

---

## 20. Decisions I challenge

These are the decisions in `features/decisions-log.md` that I believe hurt the experience. This spec follows the decisions as logged; the alternatives are proposals for the owner.

| # | Decision | Problem | Proposed alternative |
|---|---|---|---|
| C1 | **#5 Assigning someone not yet a member auto-adds them as Member** | Assigning one task to "Plumber Rajesh" or "Dad" gives them every task in the project, including private ones. People will learn this only after it has happened. This is the most likely trust-breaking moment in the app. | Default to **task-only access**: an assignee who is not a member sees only that task (the security rules already allow read when `pid in assigneeIds`). Offer "Add as a Member" as a toggle in the picker. If #5 stays, keep the disclosure line this spec adds in F2 step 5. |
| C2 | **#13 / K9 No undo for card moves** | On a phone, accidental drops, mistaken completion taps and wrong swipes are frequent. Reading History to find and manually reverse a move is a lot of work for a one-second mistake, and it makes people afraid of the board. | A 5-second **"Undo" snackbar/toast** after move, complete, archive and delete (not after field edits). Implemented as a compensating write, recorded in History as "undid", so the audit trail stays complete. Android Snackbar is the native pattern; iOS gets a small bottom toast. |
| C3 | **I3 OUT (no mute) with #7 automatic recipients** | Anyone who commented once gets every later comment and status push on that task, forever, with no way to stop it short of turning off all notifications. People will turn off push entirely, which also kills assignment alerts. | A single **"Mute this task"** item in the task ⋯ menu (and on the push's long-press action). Not a follow system, not notification schemes: one switch per task. |
| C4 | **#11 Audit entries use server time only** | A task completed on a flight at 7:00 shows "completed at 11:40" in History. Teammates will read it as fact. | Keep server time as the authoritative order, but store the client time as a hint and show "Done offline around 7:00, saved 11:40" when the gap exceeds 10 minutes. |
| C5 | **A5 Projects can be archived only, never deleted** | Test projects and mistakes stay forever in "Archived projects". With retention forever this list only grows. | Allow the owner to **delete a project** (soft delete, restorable for 30 days from Archived projects), or at least delete projects that never had another member. |


## Owner rulings on challenged decisions (2026-11-29)

| Challenge | Ruling |
|---|---|
| C1 task-only access for assignees | **Accepted**: assignees get task-only access; 'Add as a Member' is an explicit option. Remove the picker warning line. |
| C2 Undo toast | Rejected: no undo. |
| C3 Mute this task | Rejected. |
| C4 phone-time hint | Rejected: server time only. |
| C5 delete project | Rejected: archive only. |
