# Karyavali UX spec — validated IA, flows and M0/M1/M2 screens

Status: **v1.0, validated 2026-11-29** by the UX validator. **M2 screen specs (section 12) added 2026-12-05 and validated 2026-12-05** by an independent UX validator (fixes applied in place; challenges listed in the validation report, not applied). Replaces `design/ia-proposal.md` as the design source of truth. Visual tokens live in [design-tokens.md](design-tokens.md).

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
| 6 | Task detail **always shows Status, Due date, Priority and Tags** rows (Assignees from M2). Only secondary items (Start date, Subtasks, Checklist, Relations, Attachments, Time spent) hide until added. | Hiding all empty rows makes the screen change shape between tasks, so people can't learn where things are. |
| 7 | **"My Tasks" in M1 includes unassigned tasks you created.** | In a solo M1 app nothing is assigned, so the proposal's default tab would be empty while the user has tasks. Needs one denormalised field (section 18). |
| 8 | Board: one column per screen with a peek, plus a **status strip** at the top to jump between statuses, and a non-drag **"Move to…"** action everywhere. | Paging alone gets lost past 4 statuses. WCAG 2.2 (2.5.7) requires a non-drag alternative. |
| 9 | **Long-press on a card lifts it; letting go without moving opens the context menu.** One gesture, two outcomes, as on iOS home screen and Files. | The proposal gave long-press to both drag and quick actions without saying how they coexist. |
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
| View switcher | Segmented Board · List, later "More views" | Agree | Segmented control in M1. In M3 it becomes Board · List · More (menu with Table, Calendar, Swimlanes); the last view used per project is remembered. |
| Board on a phone | One column per screen with peek | Agree, add | Status strip to jump; ghost "Add status" page at the end; auto-page while dragging near the edge. |
| Long-press | Quick actions | Clarify | Long-press lifts; release without moving shows the context menu. |
| Quick filters | Chips: Mine, Due soon, tags | Adjust | M1 chips: Due soon, Overdue, High priority, then the project's tags. "Mine" arrives in M2 when there are other people. A "Filter" chip opens the full sheet. |
| Task detail container | Full-height sheet | Change | Push. Tab bar hides on detail (as in Messages) to free room for the comment composer later. |
| Task detail hierarchy | Title, status, rows, "Add details", description, collapsed sections, Comments · History | Mostly agree | Fixed core rows (change 6). Subtasks and Checklist are expanded, not collapsed, when present: they are what you came for. M1 shows History alone; Comments · History segmented from M2. |
| Overflow menu | Share, Copy, Move, Archive, Delete | Adjust | Share is a visible nav-bar button (M2), as in the old app where WhatsApp was the signature action. Menu: Pin, (M3) Move, Copy, Add to another project, Archive, Delete. |
| Quick add | Bottom sheet, chips, Return keeps open | Agree, add | Status chip when added from a column; date suggestion chip when the title contains "today", "tomorrow" or a weekday (opt-in tap, never silent parsing); expand button to open full detail; drafts survive dismissal. |
| People picker | Search, members, contacts on app, not on app, add by number | Agree, add | "You" at the top; selected people as chips; contacts with several numbers listed per number; inline contacts priming when access is not yet granted; first-time disclosure that assigning adds the person to the project (decision #5). |
| Invite after assigning dormant contact | "Invite on WhatsApp" right after | Change | Inline banner in the task detail with "Send on WhatsApp" and "Not now". |
| Onboarding | Phone → OTP → Name → Avatar → Welcome | Change | Welcome → Phone → Code → Profile. Country defaults to the device region, India as fallback. |
| Permissions | Contacts on first assign, notifications on first assigned | Agree, refine | M0 needs contacts for its exit test, so the People screen (Profile → People) carries the contacts ask in M0. Notifications: asked after you first assign someone, or the first time an assignment reaches your Inbox. Never at launch. iOS 18 limited contacts access is handled. |
| Inbox | Assignments, mentions, comments, status, reminders, digest | Agree, add | Group several events on the same task into one row; filter All · Mentions; tapping a push opens the task with Inbox underneath, so Back lands in Inbox. |
| M2–M4 placement | Only Linked task asked | Expand | Full placement table in section 13. Rule: nothing from a later milestone appears as a disabled or "coming soon" control. |

---

## 3. Answers to the proposal's open questions

| Question | Recommendation | Reasoning |
|---|---|---|
| Three tabs, or Inbox as a header bell with two tabs? | **Inbox as a tab** (from M2), with an unread badge. No bell. | A bell is a web/SaaS pattern; neither Apple nor Material apps use one. In a collaborative app, "what changed" is a primary destination, and a tab badge is the native way to show it. Two tabs would also leave Search without a home. |
| Board on a phone: one column per screen or compact multi-column? | **One column per screen at about 85% width, with a peek of the next**, plus a status strip. | Compact columns truncate titles to 2–3 words and shrink targets below 44pt; they fail at large text sizes. Trello and Jira mobile both moved to single-column paging. At accessibility text sizes the column goes full width and the peek is dropped. |
| Where does Linked task (M3) live without cluttering M1? | **From the task you are looking at**: task detail ⋯ → "Add to another project…". A second entry in M3: project ⋯ → "Add a task from another project…", which opens Search in picker mode. | You discover the other person's task in My Tasks, Inbox or Search, so the action belongs on that task. Nothing appears in M1 because the menu item simply doesn't exist until M3. |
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
    OTP -->|returning user| SHELL
    PR --> SHELL
  end

  SHELL{{App shell: tabs}}
  SHELL --> MT[My Tasks tab]
  SHELL --> PJ[Projects tab]
  SHELL -. M2 .-> IN[Inbox tab]
  SHELL --> SR[Search tab]

  MT & PJ & IN & SR -->|avatar| SET[Profile and settings]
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

  MT & PS -->|+ sheet| QA[Quick add]
  MT & PS & SR & IN --> TD[Task detail]
  QA -->|expand| TD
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
```

Solid lines are M0/M1. Dotted lines arrive in M2 or later.

### Tab bar by milestone

| Milestone | Tabs (leading to trailing) | Notes |
|---|---|---|
| M0 | My Tasks · Projects · Search | All three show empty states; the shell exists so M1 slots in. |
| M1 | My Tasks · Projects · Search | Full function. |
| M2a | My Tasks · Projects · Search | Shared work ships without push, so no Inbox yet (an empty Inbox for a release breaks verdict change 1). |
| M2b | My Tasks · Projects · Inbox · Search | Inbox inserted third, with an unread badge (12.2). Search stays trailing (iOS 26 places the search tab apart at the trailing edge), so My Tasks and Projects keep their positions. |
| M3, M4 | Same as M2 | New features live inside existing screens. No fifth tab. |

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
| S1 | App shell | Tabs, tab-root headers, floating "+", offline line | After O4/O5; app launch when signed in | Root | M0 |
| P1 | Profile and settings | Account, preferences, sync state, sign out | Avatar on any tab root | iOS: sheet (large) with its own nav stack. Android: push | M0 (subset), M1 (full) |
| P2 | Edit profile | Change name and photo | P1 profile row | Push | M0 |
| P3 | People | Contacts directory: who is on Karyavali; contacts permission | P1 People row | Push | M0 |
| P4 | Add by phone number | Manual contact entry | P3, people picker (M2) | Sheet | M0 |
| P5 | Appearance | System / Light / Dark | P1 | Push (iOS), dialog (Android) | M0 |
| P6 | About | Version, licence, source, privacy, diagnostics | P1 | Push | M0 |
| T1 | My Tasks | What needs me, across projects | Tab | Tab root | M0 empty, M1 full |
| J1 | Projects | All my projects | Tab | Tab root | M0 empty, M1 full |
| J2 | New project | Create a project | J1 "+" | Sheet (large) | M1 |
| J3 | Project screen | Board view and List view of one project | J1 row; task detail breadcrumb; search result | Push | M1 |
| J4 | Filter and sort | Filter, sort, group the current view | J3 Filter chip | Sheet (medium, expands) | M1 |
| J5 | Project settings | Details, statuses, tags, archive | J3 ⋯ menu | Push | M1 |
| J6 | Statuses | Add, rename, reorder, retype, delete statuses | J5 | Push | M1 |
| J7 | Edit status | Name and status type | J6 row, "Add status" | Sheet (medium) | M1 |
| J8 | Tags | Add, rename, recolour, delete tags | J5 | Push | M1 |
| J9 | Archived tasks | Restore archived tasks | J5; Done column menu | Push | M1 |
| J10 | Deleted tasks | Restore deleted tasks (owner) | J5 | Push | M1 |
| J11 | Archived projects | Restore archived projects | J1 bottom row | Push | M1 |
| T2 | Quick add | Create tasks fast | "+" on T1 and J3; column "Add task" | Bottom sheet on keyboard | M1 |
| T3 | Task detail | Everything about one task | Card or row tap; push; Inbox; Search; subtask row | Push | M1 |
| T4 | Status picker | Change status | Status pill; card menu "Move to…" | Menu (sheet if more than 8 statuses) | M1 |
| T5 | Date picker | Due date and Start date | Detail rows; quick add chip | Sheet (medium) | M1 |
| T6 | Priority picker | Priority | Detail row; quick add chip | Menu | M1 |
| T7 | Tag picker | Choose and create tags | Detail row; quick add chip | Sheet (medium) | M1 |
| T8 | Full history | All History entries | T3 "Show all history" | Push | M1 |
| T9 | Description editor | Edit description with formatting | T3 description tap | In place (keyboard toolbar) | M1 |
| X1 | Search | Find projects and tasks on this phone | Tab | Tab root | M0 empty, M1 full |
| I1 | Inbox | What changed for me | Tab; push notification | Tab root | M2 |
| T10 | People picker | Choose assignees and members (mentions use an inline list, 12.4.7) | Assignees row; quick add chip; Members "Add" | Sheet (large) | M2 |
| T11 | Share on WhatsApp | Pick recipients, preview, send | Task detail Share button; invite banner (M2b) | Sheet (medium) | M2b |
| T12 | Add relation | Blocked by, blocks, relates to | Task detail "Add details"; Relations "+ Add relation" | Sheet (large, search) | M2 |
| T13 | Complete while blocked | Warn and override | Completing a blocked task | Alert (iOS) / dialog (Android) | M2 |
| J12 | Members | Roles, remove, leave, transfer ownership | Facepile; J3 ⋯; J5 | Push | M2 |
| P7 | Notifications | Push toggles, reminder lead time | P1 | Push | M2 |
| P8 | Number changed | Choose what happens to old-number tasks | Contacts refresh detects change; Inbox item | Sheet (medium, not swipe-dismissable) | M2 |
| T14 | Attachment viewer | Full-screen photo viewer; files open in the system preview | Attachment tile; comment thumbnail; cover | Full-screen modal | M2 |
| J13 | Member history | Membership events of one project | J12 "Show all" | Push | M2 |
| — | Saved filters | Save and reuse filters | J4 "Save filter…"; My Tasks "Save current view…" | Chips in J3; items in the My Tasks menu; name dialog (12.14) | M2 |
| — | M3/M4 screens | Linked task picker, Table, Calendar, Swimlanes, Time spent, Repeat, Groups, Fields, Rules, Import/Export, Templates | See section 13 | — | M3, M4 |

---

## 7. Sheet, push or menu: rules

| Use | When | Examples |
|---|---|---|
| **Push** | A place you go to and may go deeper from; content you read | Project screen, Task detail, Project settings, Full history, People |
| **Sheet** | A short task that ends by returning where you were; creating something | Quick add, New project, Date picker, Tag picker, People picker, Share, Filter and sort |
| **Menu** (iOS pull-down / Android dropdown) | Pick one of up to about 8 short options, no explanation needed | Status picker, Priority picker, ⋯ overflow, Sort order |
| **Alert / dialog** | A decision with consequences, 2–3 buttons | Delete task, Complete while blocked, Sign out, Archive project |
| **Inline banner** | Optional follow-up that must not block | "Not on Karyavali yet" invite, contacts priming in the picker |

Further rules:
- Never stack more than one sheet. If a sheet needs a sub-choice, push inside the sheet's own navigation stack (iOS) or replace the sheet content (Android).
- Sheets with typed input are never dismissed by an accidental swipe without keeping the draft. Quick add keeps its draft; New project asks "Discard this project?" only if a name was typed.
- Destructive actions sit last in menus, in red, with an icon, and always go through an alert.

---

## 8. Flows

Each flow lists the happy path, then variants. Screen IDs refer to section 6. Copy in quotes is final microcopy (also collected in section 16).

### F1. First launch to first task (M0 + M1)

```mermaid
flowchart LR
  A[O1 Welcome] -->|Continue| B[O2 Phone]
  B -->|Send code| C[O4 Code]
  C -->|auto-submit| D[O5 Profile]
  D -->|Done| E[T1 My Tasks empty]
  E -->|+| F[T2 Quick add]
  F -->|Return| G[Task in No due date]
```

1. **O1 Welcome.** Tap "Continue".
2. **O2 Phone.** Country is preset from the device region (India if unknown). Android offers the SIM number through the Phone Number Hint picker; iOS offers the number from autofill. Type or pick the number; "Send code" enables once the number is valid. Tap it.
3. **O4 Enter code.** Android fills the code from the SMS (SMS Retriever / User Consent). iOS suggests it above the keyboard. The 6th digit auto-submits; there is no Verify button.
4. **Returning user** (profile exists): goes straight to S1, last tab, data restored. Stop here.
5. **O5 Your profile.** Type a name. Photo is optional. Tap "Done".
6. In the background the app creates the **Personal** project (key `ME`, see assumption A3) with statuses To do, Doing, Done.
7. **T1 My Tasks** shows the first-run empty state: "Add your first task" with a primary button of the same name. The floating "+" pulses once (skipped with Reduce Motion).
8. Tap the button or "+". **T2 Quick add** opens with the keyboard up and the Project chip showing "Personal".
9. Type "Buy milk", press Return. A light haptic; the task appears under "No due date" behind the sheet. The field clears for the next task.
10. Swipe the sheet down. Done: 4 screens of onboarding, about 6 taps plus typing.

Variants:
- **Offline at O2:** "Send code" shows the error "You're offline. Connect to the internet to get a code." The button stays enabled for retry.
- **Wrong code:** boxes turn red with an error icon, a warning haptic, "That code didn't work. Check it and try again." Digits stay selected so typing replaces them.
- **Expired code:** "This code has expired." with "Send a new code".
- **Too many attempts / rate limited:** "Too many tries. Try again in {n} minutes." The minutes come from the auth service, never hard-coded.
- **App killed during onboarding:** reopening resumes at the last unfinished step (O4 if a code was sent less than its validity ago, else O2).

### F2. Assign a task to a contact who is not on Karyavali (M2)

1. **T3 Task detail** → tap the "Assignees" row ("Add").
2. **T10 People picker** opens. If contacts access was never asked, a priming card sits at the top of the list with the P3 wording: "See who's on Karyavali" / "Karyavali checks your contacts' numbers to show who's here. Names stay on this phone." / "Allow contacts". Project members and "Add by phone number" are listed below it, so the picker works either way.
3. Type "Raj". Results: "Plumber Rajesh" with a dashed avatar ring and the subtitle "Not on Karyavali yet". If the contact has two numbers, two rows: "Plumber Rajesh (Mobile)", "Plumber Rajesh (Work)".
4. Tap the row. A check appears and a chip "Rajesh" joins the selected strip at the top.
5. Rajesh is not a member, so he gets task-only access: he will see only this task (decision #5 revised, owner ruling C1). If you are the Owner, a switch "Also add to project" appears above the Done button, off by default (12.5).
6. Tap "Done". The Assignees row shows Rajesh with the dashed ring.
7. An inline banner appears under the Assignees row: "Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know." Buttons: "Send on WhatsApp" and "Not now". "Send on WhatsApp" runs F5 with only Rajesh ticked; the message includes the install link. In M2a, before T11 exists, the button reads "Send invite" and opens the system share sheet with the task invite text (12.13). "Not now" hides the banner for this person on this task.
8. History records "You assigned Rajesh". If "Also add to project" was on, it also records "You added Rajesh to the project (joins when they sign up)".
9. When Rajesh signs up, the dashed ring becomes a normal avatar everywhere and History records "Rajesh joined Karyavali". From M2b, you (the person who assigned him) also get a push and an Inbox item: "Rajesh joined Karyavali and can now see Buy router." (16.3 recipients).

Variants:
- **Contact with no phone number:** row is dimmed with "No phone number" and cannot be selected (VoiceOver: "Dimmed").
- **Offline:** creating the dormant person needs the server (`ensureDormantPerson`). The selection is accepted, the avatar shows a small clock badge, and the row reads "Rajesh · Adds when you're online". It resolves on sync. (Engineering note in section 18.)
- **Viewer role:** the Assignees row is read-only; no "Add".

### F3. Move a card, and complete a task with an open blocker (M1 move, M2 blocker)

Drag path:
1. **J3 Board view.** Long-press a card for 300 ms. It lifts (scale 1.03, shadow), a light haptic fires. The context menu does **not** open as long as the finger moves more than 8 pt.
2. Drag towards the right edge. Within 24 pt of the edge, the board pages to the next column after 400 ms; a selection haptic fires each time the target column changes. The status strip highlights the column under the finger.
3. Drop between two cards. A placeholder gap shows where it will land. The card settles (spring, 220 ms); medium haptic. History later shows "You moved this from Doing to Done".
4. If the card is released without moving: the context menu opens instead (Open, Move to…, Pin, Archive, Delete).

Non-drag path (also the screen-reader path):
1. Card context menu → "Move to…" → T4 Status picker listing statuses grouped by type, current one ticked.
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
- **Viewer:** long-press opens the menu with Open only; drag does nothing; the menu explains "You can view this project but not change it."
- **Viewer assigned to the task (M2, 12.1):** the menu adds "Move to…" and "Complete" for that card only; drag stays off for Viewers so the board behaves the same on every card.
- **Offline:** identical; the move is saved on the phone.

### F4. Open a task, comment with an @mention, read History (M2)

1. **T1 My Tasks** → tap "Buy router". **T3** pushes; tab bar slides away.
2. Below the details, a segmented control: "Comments · History". Comments is selected when the task has comments or other people; History otherwise. The composer is pinned at the bottom whenever Comments is selected.
3. Tap the composer ("Add a comment"). Keyboard rises; the composer rides on it.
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
- **WhatsApp not installed:** primary button becomes "Share…" and opens the system share sheet with the same text. "Copy message" stays.
- **Person has no usable number:** row dimmed "No phone number".
- **User does not come back from WhatsApp:** next time the app opens, the sheet is gone; nothing is logged for unsent people (we cannot know). Only people for whom WhatsApp was opened are logged as "shared".

### F6. Receive an assignment: push → Inbox → task (M2)

1. Push arrives: title "Karan assigned you a task", body "Buy router · Home setup · Due Fri" ("· Due …" is left out when the task has no due date).
2. Tap it. The app opens on the **Inbox** tab with **T3 Buy router** pushed on top. The Inbox item is marked read. Back goes to Inbox.
3. Without tapping the push: open the app. The Inbox tab shows a badge "1". Tap Inbox. The row: unread dot, Karan's avatar, "**Karan** assigned you **Buy router**", "Home setup · 2m". Tap → T3.
4. The task also appears in My Tasks under its due-date section.
5. App in the foreground when it arrives: no system banner; the Inbox badge increments and a light haptic fires. (iOS: foreground presentation set to badge only.)

Notification permission:
- Asked at the first meaningful moment, never at launch: right after you assign someone for the first time ("Get notified when Amit replies?"), or the first time an item reaches your Inbox ("Get notified when someone assigns you a task?"). A priming card with "Turn on notifications" and "Not now" comes first; the system dialog follows only after "Turn on".
- If off: Inbox shows a dismissable row at the top: "Notifications are off. You'll only see updates here." with "Turn on".

### F7. Contacts permission denied (M0)

1. **P3 People** (M0) or the people picker (M2) shows the priming card with "Allow contacts".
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
| Linked task (M3) | Layers icon + source project name in the meta row; frozen = 60% opacity + "No longer updated". |
| Viewer | Same visuals; no drag. |

Screen reader label (one element, in this order): "{title}. {ID}. {status}. Due {date}, overdue. {priority} priority. Blocked. {n} of {m} subtasks done. Tags {list}. Assigned to {names}." Absent parts are skipped. Hint: "Double-tap to open. Actions available."

### 9.2 Task row (List view, My Tasks, Search)

| Region | Content |
|---|---|
| Leading | Completion circle, 24 pt visual, 44 pt target. Empty circle (Not started), half-filled (In progress), filled check (Done). Tapping toggles Done / back to the first Not started status. |
| Body | Title (`body` 17/22), meta row as cards plus, outside a project, a project chip (colour dot + project name). |
| Trailing | Facepile (M2). No chevron (Reminders style). |

Completing from a row: circle fills with a check (180 ms), success haptic, row stays 1.5 s (so a mistaken tap can be reversed by tapping again), then collapses into "Completed". In "Show completed" mode it stays and the title gets a strikethrough plus `--muted-foreground`.

Swipe actions (both platforms, always mirrored in the long-press menu):
- Leading swipe (left-to-right): "Complete" / "Reopen".
- Trailing swipe: "Pin" and "Delete" (Delete opens the alert, never instant).

### 9.3 Status pill

Rounded pill: status-type icon + status name + chevron-down. Colours by type (tokens `--status-*`). Tap opens T4. Label for screen readers: "Status: Doing. Button."

### 9.4 Person (avatar and row)

| Element | Active | Not on Karyavali yet | You |
|---|---|---|---|
| Avatar | Contact photo, else profile photo, else initials on a colour derived from personId | Initials on `--muted`, 1.5 pt **dashed** ring in `--muted-foreground` | Your photo |
| Name | L2 rule: your contact name, else profile name, else masked number `+91 98765 XXXXX` | Same rule | "You" in lists; your name in History third-person contexts for others |
| Subtitle | None, or number label ("Mobile") when the contact has several numbers | "Not on Karyavali yet" in `--muted-foreground` | — |
| Screen reader | "Amit" | "Rajesh, not on Karyavali yet" | "You" |

Never use red, warning icons or the word "invite" as the dormant marker; the label is neutral (glossary).

### 9.5 Empty state pattern

Centred in the remaining space: icon in a 56 pt rounded square tinted `--primary` at 12% → title (`title3` 20/25 semibold) → body (`subhead` 15/20, `--muted-foreground`, max 2 lines) → optional primary button. No illustrations. Old app's sparkle icon tile is kept as the style.

### 9.6 Loading, error, offline patterns

| Situation | Pattern |
|---|---|
| First load of a list with no cache | Skeleton rows (3–5), shimmer off when Reduce Motion is on; after 10 s add "Still loading…" |
| Any later load | Show cached data at once; no spinner |
| Action failed (network) | Never block: the action is queued (offline-first) |
| Action failed (rejected by server) | Inline row on the affected item + P1 sync row; never a modal |
| Offline | Subtitle line on tab roots only |
| Screen-level error (e.g. project removed while open) | Replace content with empty-state pattern: "This project isn't available" / "It was archived or you were removed." / "Go to Projects" |
| Deleted task opened from a stale link or Inbox | "This task was deleted" / "{name} deleted it on 3 Dec." / Owner sees "Restore" |

### 9.7 Tab-root header

| Region | iOS | Android |
|---|---|---|
| Title | Large title that collapses on scroll | Top app bar, `headline-small`, collapses to small on scroll |
| Subtitle line (under title) | My Tasks: today's date ("Saturday, 29 November"). Others: empty unless offline/syncing | Same |
| Trailing | Optional screen action (filter menu), then avatar 32 pt (44 pt target) | Same order; avatar is the last action item |
| Offline | Subtitle line replaced by cloud-off icon + "Offline · Changes are saved on this phone" | Same |

### 9.8 Floating "+" button

56 pt circle, `--primary` fill, plus icon in `--primary-foreground`, bottom-right, 16 pt from the edge and 16 pt above the tab bar. Hidden while the keyboard is up and on screens without a create action (Search, Settings). Long-press: none (no hidden features). Accessibility label: "New task" (My Tasks, project), "New project" (Projects). iOS 26: glass-tinted variant; Android: Material 3 FAB (large, primary container is replaced by brand primary).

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
| Section "Suggested" | Rows | Device region, SIM country | — |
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
| Avatar action | Text button | "Add photo" / "Change photo" | Menu: "Take photo", "Choose photo", "Remove photo" (if set). Uses the system photo picker (no library permission needed). Camera permission asked only on "Take photo". Square crop step. |
| Name | Text field, label above | "Name" | `textContentType=name`, words capitalised, max 40 characters, autofocus |
| Bottom (keyboard-attached) | Primary button | "Done" | Disabled until the trimmed name is not empty |

| State | What changes |
|---|---|
| Name empty | Button disabled. On attempt via keyboard Return: "Enter your name." |
| Saving | Button spinner. Profile saves locally first; continues even if photo upload is still running |
| Photo upload failed | Continues to S1; P1 avatar shows a small alert badge and P2 says "Photo didn't upload. Try again." |
| Offline | Allowed (profile saves locally); synced later |

### S1 App shell

| Region | Content |
|---|---|
| Status bar | System. Light/dark content follows theme. Android: edge-to-edge, transparent system bars. |
| Tab-root header | See 9.7 |
| Content | Tab content |
| Floating "+" | See 9.8 (M1 onwards; hidden in M0 because nothing can be created) |
| Tab bar | Native tab bar: iOS UITabBar (Liquid Glass on iOS 26), Android Material 3 navigation bar with active indicator pill. Icons + always-visible labels. Use expo-router native tabs. |

Tabs (M0/M1): "My Tasks" (checklist icon), "Projects" (folder / grid icon), "Search" (magnifier; on iOS 26 uses the search tab role). M2 inserts "Inbox" (tray icon, numeric badge, "99+" cap).

Behaviour:
- Tapping the active tab scrolls to top; a second tap on a pushed stack pops to root (both platforms).
- Tab state (scroll, stack) persists while switching.
- On launch: last used tab (decision from the old reference "Remember last view"); first launch after sign-up: My Tasks.

M0 empty states (nothing can be created yet in M0):

| Tab | Title | Body |
|---|---|---|
| My Tasks | "Nothing here yet" | "Your tasks will show up here." |
| Projects | "No projects yet" | "Projects will show up here." |
| Search | "Search your tasks" | "Find tasks and projects on this phone." |

### P1 Profile and settings

iOS: large sheet with its own nav stack, "Done" at top right. Android: push with "←".

| Section | Row | Value / control | Milestone |
|---|---|---|---|
| (header card) | Avatar 64 pt, name, phone number (full, it's yours) | Tap → P2 | M0 |
| Sync | "All changes saved" (check icon) / "Saving 3 changes…" / "1 change couldn't be saved" + "Details" | Only the error state is tappable → list of failed items with "Copy" / "Dismiss" | M1 |
| General | "People" | Subtitle "Contacts: On / Off / Limited" → P3 | M0 |
| General | "Appearance" | "System" / "Light" / "Dark" → P5 | M0 |
| General | "Default project" | Project name → picker; used by quick add outside a project | M1 |
| General | "Notifications" | → P7 | M2 |
| Data | "Import and export" | → M4 screens | M4 |
| About | "About Karyavali" | → P6 | M0 |
| (footer) | "Sign out" | Destructive text button | M0 |

Sign out: alert "Sign out?" / "Your tasks will be removed from this phone. They stay safe in your account." / "Sign out" (destructive) · "Cancel". Blocked when offline ("Connect to the internet to sign out.") or when changes are pending (F8).

### P2 Edit profile

Same controls as O5 (avatar, "Change photo", "Name") plus a read-only row "Phone number · +91 98765 43210" with footnote "To use a different number, sign out and sign in with it." Nav: "Cancel" / "Save" (iOS); "←" and "Save" (Android). Save disabled until something changed and name not empty.

### P3 People

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Nav | Title, trailing | "People" · "Add" (person-plus icon, label "Add by phone number") | "Add" → P4 |
| Search | Field | "Search people" | Name and number |
| Permission card | See states | | Above the list |
| Section | "On Karyavali" ({n}) | Person rows (9.4) | — |
| Section | "Not on Karyavali yet" ({n}) | Person rows | M2 adds an "Invite" text button on each row (WhatsApp) |
| Footer | Text button | "Refresh contacts" | Re-reads device contacts and re-matches; also runs automatically on app open when access is granted |

| State | Shows |
|---|---|
| Not asked | Card: "See who's on Karyavali" / "Karyavali checks your contacts' numbers to show who's here. Names stay on this phone." / "Allow contacts" · "Add by phone number" |
| Denied | Card: "Contacts are off" / "You can still add people by phone number, or turn on contacts in Settings." / "Add by phone number" · "Open Settings" |
| Limited (iOS) | Row: "Karyavali can see {n} contacts." / "Choose more" |
| Loading (matching) | Rows render from device data at once; "On Karyavali" section shows 3 skeleton rows and "Checking who's on Karyavali…" |
| Matching failed | Row: "Couldn't check who's on Karyavali." / "Try again" |
| No contacts at all | Empty state: "No contacts yet" / "Add someone by phone number to work with them." / "Add by phone number" |
| None on Karyavali | Above the list: "None of your contacts are on Karyavali yet. You can still assign tasks to them. They'll see them when they join." (assignment from M2; in M0 the sentence ends after "yet.") |
| Offline | List from cache; card "You're offline. Showing people from the last check." |

### P4 Add by phone number (sheet)

Fields: country button + "Phone number" (as O2), "Name" with helper "Only you see this name." Buttons: "Cancel" / "Add" (disabled until valid number). Result: person row appears; if on Karyavali, toast-free update of avatar. Duplicate number: "Already in your people as {name}." with "Show".

### P5 Appearance

Three options with checkmark: "System", "Light", "Dark". Default System. Applies instantly, crossfade 200 ms (none with Reduce Motion). Stored per device.

### P6 About

Rows: "Version 1.0 (42)", "Source code" (opens GitHub), "Open-source licences" (push list), "Privacy Policy", "Terms", "Send diagnostics" (share sheet with a report that excludes task text, contacts, OTPs; footnote says so). Footer: "Made with care. MIT licence."

---

## 11. M1 screen specs

### T1 My Tasks

Purpose: what needs me, across all projects. "Mine" = tasks assigned to me, plus unassigned tasks I created (change 7).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Large title | "My Tasks" | — |
| Header | Subtitle | "Saturday, 29 November" (or offline line) | — |
| Header trailing | Menu button (lines icon) | Label "View options" | Menu below |
| Header trailing | Avatar | "Profile and settings" | → P1 |
| List | Section "Pinned" | Rows (9.2) | Only when pins exist |
| List | Section "Overdue" | Rows | Header text in `--destructive` with icon; count |
| List | Section "Today" | Rows | — |
| List | Section "Upcoming" | Rows, sub-labelled by day ("Tomorrow", "Mon 1 Dec") | Next 14 days, then grouped by month |
| List | Section "No due date" | Rows | Sorted by priority, then created |
| List | Section "Completed" (collapsed) | "Completed today ({n})" chevron | Expands in place |
| Floating | "+" | "New task" | → T2 with Project = Default project |

View options menu: Show: "Mine" ✓ / "Created by me" · Group: "By due date" ✓ / "By project" · Sort within groups: "Due date" ✓ / "Priority" · Toggle "Show completed". M2 adds "Blocked only" under Show, and saved filters at the bottom.

Section headers: uppercase `caption` with letter-spacing (old app identity), sticky on scroll, count after the name ("TODAY · 3").

| State | Shows |
|---|---|
| First run (no tasks anywhere) | Empty: "Add your first task" / "Tasks you create or that are assigned to you show up here." / button "Add your first task" |
| Nothing open, some done | Empty: "All done" / "Nothing left on your plate. Enjoy it." No button (the "+" is there) |
| Filter "Created by me" empty | "You haven't created any open tasks." |
| Loading first time | Skeleton rows |
| Offline | Subtitle line only |

Interactions: tap row → T3 (push). Circle → complete (9.2). Long-press → menu: "Open", "Move to…", "Pin"/"Unpin", "Open project", "Delete". Pull-to-refresh: none (data is live).

### J1 Projects

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Large title + avatar | "Projects" | — |
| List | Section "Pinned" | Project rows | Order: user's drag order (Edit mode) |
| List | Section "Projects" | Project rows | Order: most recent activity first |
| List | Row at bottom | "Archived projects" + count + chevron | Only when count > 0 → J11 |
| Floating | "+" | "New project" | → J2 |

Project row: 40 pt rounded-square icon (project colour fill, emoji or 1–2 letters in white or dark per contrast) · name (`body` semibold) · subtitle "{n} open · updated {relative}" (`subhead`, muted) · M2: facepile trailing when shared · chevron on iOS (navigation to a container, Settings style), none on Android.

Swipe: leading "Pin"; trailing "Archive". Long-press menu: "Pin"/"Unpin", "Project settings", "Archive".

| State | Shows |
|---|---|
| Only Personal exists | Normal list with one row. Below it, a muted hint row once: "Make a project for home, work or a trip. Tap +." (dismissed when a second project exists) |
| No projects (Personal archived) | Empty: "No projects" / "Projects hold your tasks. Start one for home, work or a trip." / "New project" |
| Offline | Subtitle line |

### J2 New project (sheet)

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Nav | Left, title, right | "Cancel" · "New Project" · "Create" | Create disabled until name and key valid |
| Icon | 72 pt preview, tap | "Icon and colour" | Opens inline picker: 12 colours (swatches with names for screen readers), "Letters" or "Emoji" |
| Field | Text | "Name" | Autofocus; max 40 |
| Field | Text, uppercase | "Key" · helper "Used in task IDs, like HOME-12." | Auto-derived from name (first letters, 2–5 chars) until the user edits it. Allowed A–Z and 0–9, starts with a letter |
| Field | Multiline | "Description (optional)" | Max 280 |
| Footnote | Text | "Starts with To do, Doing and Done. You can change these later." | — |
| (M4) | Row | "Start from a template" | — |

Errors: key taken among your projects: "You already use HOME. Try another key." Key too short: "Use 2 to 5 letters." On Create: sheet closes, J3 of the new project pushes, quick add is **not** auto-opened (the empty board invites it).

### J3 Project screen

Two views share one screen. Pushed from J1; tab bar visible.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | "Projects" (iOS) / "←" | — |
| Nav bar | Title | Project icon (small) + name | Tap title → J5 (Project settings). (Assumption A6.) |
| Nav bar trailing | Search button | Label "Search in project" | Turns the nav bar into a search field; filters cards in the current view as you type; "Cancel" restores |
| Nav bar trailing | ⋯ menu | Label "More" | "Project settings", "Archived tasks", "Deleted tasks", "Pin project"/"Unpin", "Archive project". M2 adds "Members" (Share is for tasks only; there is no project share). M3 adds "Add a task from another project…" |
| Sub-header | Segmented control | "Board" · "List" | Remembers last per project. M3: "Board · List · More ▾" |
| Sub-header | Chips row (scrolls horizontally) | "Filter" (icon chip, shows count badge when active) · "Due soon" · "Overdue" · "High priority" · tag chips | Toggle chips; combine with AND. "Filter" → J4. Chips row hidden while the search field is active |
| Content | Board view or List view | See below | — |
| Floating | "+" | "New task" | → T2 with project set and status = first Not started status (or, on Board view, the status of the column currently in view) |

**Board view**

| Region | Content | Behaviour |
|---|---|---|
| Status strip | Horizontal list of status names with counts: "To do 4 · Doing 2 · Done 7" | Tap → scrolls to column. Current column's item is bold with an underline indicator. Each item: type icon + name + count |
| Columns | Horizontal paging, column width = screen width − 16 pt gutter − 32 pt peek; snaps per column | At accessibility text sizes: full width, no peek |
| Column header | Type icon + name + count + ⋯ | ⋯: "Rename", "Change type", "Move left", "Move right", "Add status after", "Delete status…". Done-type columns add "Archive all done tasks" |
| Column body | Cards (9.1), vertical list, 8 pt gaps | Virtualised |
| Column footer | Text button "+ Add task" | → T2 with this status |
| Last page | Ghost column "+ Add status" | → J7 |

**List view**

| Region | Content | Behaviour |
|---|---|---|
| Sections | One per status in board order: header = type icon + name + count + collapse chevron | Collapsed state remembered per project. Done-type sections start collapsed when they hold more than 5 tasks |
| Rows | 9.2 rows | Drag handle appears in Manual sort only, via long-press-and-drag (same as board) |
| Section footer | "+ Add task" | → T2 with this status |

Group by (from J4) can replace status sections with Priority, Due date, Tag or None.

| State | Shows |
|---|---|
| New project, no tasks | Board: each column empty with a muted "No tasks" line; first column shows "Add your first task" button. List: empty state "No tasks yet" / "Add a task to get started." / "Add task" |
| Column empty | Muted "No tasks" text in the column body; footer still shows "+ Add task" |
| Filter/search with no results | Empty: "No matching tasks" / "Try a different word or clear filters." / "Clear filters" |
| Sorted (not Manual) | Footnote under the chips: "Sorted by Due date. Drag to reorder is off." |
| Viewer (M2) | No "+", no "+ Add task", no column ⋯ editing; footnote: "You can view this project." |
| Archived project | Read-only; banner-free footnote at top: "This project is archived." + "Unarchive" (owner) |
| Offline | Same as online; pending cards show "Pending" |

### J4 Filter and sort (sheet)

Medium detent, expands to large on scroll.

| Section | Controls |
|---|---|
| Sort by | Radio list: "Manual" (default; Board order), "Due date", "Priority", "Created", "Last updated" + direction toggle "Ascending / Descending" |
| Group by (List view only) | "Status" (default), "Priority", "Due date", "Tag", "None" |
| Status type | Toggle chips: "Not started", "In progress", "Done" (all on by default) |
| Priority | Toggle chips: "Urgent", "High", "Medium", "Low", "No priority" |
| Due | Single choice: "Any" (default), "Overdue", "Today", "This week", "No due date" |
| Tags | Multi-select chips of project tags |
| (M2) People | "Assignee", "Creator" pickers; "Mine" |
| Footer | "Reset" (text button, left) · primary "Show {n} tasks" (live count) |
| (M2) | "Save filter…" text button |

Filters persist per project per device until reset. When any filter is on, the "Filter" chip shows the count badge and the nav title gets a subtitle "Filtered".

### J5 Project settings

| Section | Row | Behaviour |
|---|---|---|
| Details | Icon and colour, Name, Key, Description | Inline edit (push to field editor on Android). Changing key: alert "Change key to OFFICE? Task IDs will show as OFFICE-12. Old IDs won't work in search." |
| Board | "Statuses" ({n}) | → J6 |
| Board | "Tags" ({n}) | → J8 |
| (M2) People | "Members" ({n}), "Default completion" ("Anyone completes" / "Everyone completes") | → J12; menu |
| (M4) Advanced | "Fields", "Rules" | Shown only to owners, only from M4 |
| Tasks | "Archived tasks", "Deleted tasks" | → J9, J10 |
| Danger | "Archive project" | Alert: "Archive Home setup?" / "It moves to Archived projects. You can unarchive it anytime." / "Archive" · "Cancel" |
| Info | Footnote | "Created by You on 3 Dec 2026." |

### J6 Statuses

Ordered list in board order. Each row: drag handle · type icon · name · type label (muted, trailing). Tap row → J7. Bottom: "+ Add status". Edit mode via iOS "Edit" / Android drag handles always visible.

Rules shown as footnote: "Every project needs at least one Not started and one Done status." Delete is unavailable (dimmed with that reason) for the last of its type.

Delete status: "Delete Doing?" / "4 tasks are in Doing. Move them to:" [status picker, defaults to the previous status] / "Delete and move" · "Cancel".

### J7 Edit status (sheet)

Fields: "Name" (max 24), "Type" segmented "Not started · In progress · Done" with one-line explanation under it: "Done statuses count as complete in My Tasks and progress." Buttons "Cancel" / "Save" (or "Add").

### J8 Tags

List: colour dot + name + task count. "+ New tag" → inline row with colour picker (9 colours from design-tokens tag palette). Tap → rename/recolour sheet. Delete: "Delete tag "Urgent"?" / "It will be removed from 6 tasks." / "Delete" · "Cancel".

### J9 Archived tasks, J10 Deleted tasks, J11 Archived projects

Same list layout (9.2 rows without circles). Each row: swipe or menu "Restore" (J10: owner only; others see the list read-only with footnote "Only the project owner can restore tasks."). Empty states: "No archived tasks" / "Archive done tasks to keep your project tidy. They wait here." · "No deleted tasks" / "Deleted tasks can be restored from here." · "No archived projects".

### T2 Quick add (sheet)

Presented as a compact sheet sitting directly on the keyboard; the content behind stays visible and receives the new card live.

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Top | Grabber | — | Swipe down dismisses (draft kept) |
| Main | Title field | Placeholder "New task" | Autofocus; grows to 3 lines; Return creates the task (see the return-key note below). Newlines not allowed |
| Main | Notes field | Placeholder "Notes" | Single line that grows; optional; becomes the description |
| Suggestion | Chip (conditional) | "Due Tomorrow" with calendar icon | Appears when the title contains today / tomorrow / a weekday / "next week". Tap applies the date and removes the word from the title. Ignored otherwise (assumption A8) |
| Chips row (scrolls) | Context chip | Outside a project: "Personal ▾" (project). Inside: "To do ▾" (status) | Project chip → project picker menu. Status chip → T4 |
| Chips row | "Due date" | Value when set ("Fri 5 Dec") with clear "×" | → T5 |
| Chips row | "Priority" | Icon + value when set | → T6 |
| Chips row | "Tags" | Count or first tag | → T7 |
| Chips row (M2) | "Assignee" | Avatar when set | → T10 |
| Trailing | Expand button | Label "Open details" | Creates the task (if title not empty) and pushes T3 |
| Trailing | Add button (circle, arrow up) | Label "Add task" | Disabled while title is empty |

Behaviour:
- After add: light haptic, title and notes clear, chips keep their values (so a run of tasks share a project, status, due date). A small counter appears in the grabber area: "2 added".
- Dismiss with text typed: draft is kept and restored the next time quick add opens in the same context (no "Discard?" alert).
- Android back: dismisses (draft kept). iOS: swipe down or tap the dimmed area.
- Pickers from chips open as menus or sheets **within** the quick-add context; the keyboard returns afterwards.

States: offline → identical; new card shows "Pending". Viewer → "+" hidden, so quick add is never reached.

Note (iOS return key): React Native cannot label the return key "Add"; use `returnKeyType="done"` and the visible Add button. Android IME action `actionDone`.

### T3 Task detail

Push; tab bar hidden. Scrollable content, nav bar on top.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav bar | Back | Previous screen title | Edge swipe / predictive back |
| Nav bar trailing | (M2) Share | Share icon, label "Share" | → T11 |
| Nav bar trailing | ⋯ menu | "More" | "Pin"/"Unpin", "Copy task ID", (M3) "Move to project…", "Make a copy…", "Add to another project…", "Archive", "Delete" |
| Breadcrumb | Text buttons | Project icon + "Home setup" · "HOME-12" (or "Pending") | Project → J3. ID long-press → "Copy". If subtask: second line "Subtask of HOME-3 Set up office" → that task |
| Title row | Completion circle (44 pt target) + title | Title `title2` 22/28 semibold | Title editable in place (tap); multiline; Return ends editing. Empty title on blur restores the previous one with "A task needs a title." |
| Status row | Status pill (9.3) + Blocked badge (M2) | "Doing ▾" | → T4 |
| Properties (inset grouped) | "Due date" row | Calendar icon · value or "Add" (muted) | → T5. Overdue value in `--destructive` + "Overdue" text |
| Properties | "Priority" row | Priority icon · "High" or "None" | → T6 menu |
| Properties | "Tags" row | Chips or "Add" | → T7 |
| Properties (M2) | "Assignees" row | Facepile + names ("Amit, Rajesh") or "Add" | → T10. With 2+ assignees: second line "Anyone can complete" / "Everyone completes · 1 of 2 done" |
| Properties (if set) | "Start date" | Value | → T5 |
| Description | Rich text | Placeholder "Add notes" | T9 |
| Subtasks (if any) | Header "SUBTASKS · 1 of 3" + rows (circle, title, ID) + "Add subtask" row | — | Row → pushes that task. Add → inline field (Return adds next). Hidden at depth 3 with footnote "Subtasks can go 3 levels deep." |
| Checklist (if any) | Header "CHECKLIST · 2 of 5" + rows (square checkbox, text) + "Add item" | — | Inline edit; drag to reorder; swipe trailing "Delete" |
| Relations (M2, if any) | Header "RELATIONS" grouped: "Blocked by", "Blocks", "Relates to", "Cloned from" | Rows with status icon + title + ID | Row → push |
| Attachments (M2, if any) | Thumbnails grid | — | Tap → viewer |
| Add details | Row with plus icon | "Add details" | Menu: "Subtask", "Checklist", "Start date"; (M2) "Relation", "Attachment"; (M3) "Time spent", "Repeat". Items already present are omitted |
| Activity | M1: header "HISTORY". M2: segmented "Comments · History" | Entries | Latest 20, then "Show all history ({n})" → T8 |
| Footer | Text | "Created by You · 3 Dec 2026" | — |
| (M2) Composer | Pinned to bottom when Comments selected | "Add a comment" | See F4 |

History entry format: avatar 24 pt · "**You** changed **Priority** from Low to High" · relative time, absolute on long-press. Consecutive entries by the same person within 2 minutes group under one avatar. Entry types render as plain sentences (table in section 16).

| State | Shows |
|---|---|
| Pending sync | "Pending" instead of ID; History "Waiting to sync" group |
| Sync failed | Row under breadcrumb: cloud-alert + "Couldn't save your changes." + reason + "Copy my changes" · "Dismiss" |
| Done | Circle filled; title stays full colour here (detail is not a list) |
| Blocked (M2) | Badge under title; tapping the badge scrolls to Relations |
| Archived | Banner row: "This task is archived." + "Unarchive". All fields read-only |
| Deleted (opened from stale link) | Empty-state replacement (9.6) |
| Viewer (M2) | Fields read-only (no chevrons, no "Add"); composer replaced with "You can view this task." (assumption A11) |
| Linked task (M3) | Header note: "Linked from {project}. Only its project can change it." Fields read-only; status shows source label; your own placement status chip; mirror comments thread |
| Loading (opened from a push, not cached) | Title skeleton + 4 property skeleton rows; never a full-screen spinner |

Delete: alert "Delete this task?" / "It will be removed for everyone. The owner can restore it from Deleted tasks." (with subtasks: "Its 3 subtasks will be deleted too.") / "Delete" · "Cancel". After delete: pops back.

Archive: no alert (reversible); the screen pops back. (With undo toast if challenge C2 is accepted.)

### T4 Status picker (menu)

Menu sections by type with headers "Not started", "In progress", "Done". Each item: type icon + name; current one has a check. More than 8 statuses: medium sheet with the same grouping. Choosing a Done status on a blocked task triggers T13 (M2).

### T5 Date picker (sheet)

| Region | Control |
|---|---|
| Header | "Due date" (or "Start date") · "Done" |
| Quick options | Buttons: "Today", "Tomorrow", "Next week" (next Monday), "No date" |
| Calendar | iOS: inline UIDatePicker (calendar style). Android: Material 3 date picker embedded in the sheet |
| Time | Toggle "Add a time" → time wheel/clock. Off by default (date-only due dates, assumption A7) |
| (M3) | Row "Repeat" → repeat options |

Selecting a quick option applies and closes. Start date after due date: inline warning "Start date is after the due date." (allowed, not blocked).

### T6 Priority picker (menu)

Items with icons: "Urgent", "High", "Medium", "Low", "None". Current checked.

### T7 Tag picker (sheet)

Search/create field "Search or create tag" · list of project tags with colour dot and checkbox · when the typed text matches no tag: row "Create "{text}"" (default colour = next unused). "Done".

### T8 Full history

Push. Same entries as T3, grouped by day headers ("Today", "Yesterday", "3 Dec"). Filter menu: "All", "Status changes", "Field changes", (M2) "Comments", "People". No editing, no deleting (append-only).

### T9 Description editor

In place. On focus: keyboard accessory bar with "Bold", "Italic", "Bulleted list", "Numbered list", "Heading", "Done". Light markdown stored; rendered on blur. Links auto-detected and tappable. Max 10,000 characters; counter appears after 9,000.

### X1 Search

| Region | Control | Label | Behaviour |
|---|---|---|---|
| Header | Large title + avatar | "Search" | Collapses when the field is focused |
| Field | Search field | Placeholder "Tasks, projects, IDs" | Focused automatically when the tab is selected by tap (not on app launch) |
| Scope chips (after typing) | "All" · "Not done" (default) · "Done" · "Archived" | — | — |
| Before typing | "RECENT" list (max 8) with "Clear" | Recent queries and opened tasks | — |
| Results | Section "PROJECTS" (max 3, "Show all") | Project rows | → J3 |
| Results | Section "TASKS" | 9.2 rows with project chip; matched text highlighted (bold, not colour only) | → T3 |
| Footnote | Text | "Searching {n} tasks on this phone." | Only when the cache is known to be partial (M2 shared projects not yet synced) |

Exact ID match ("home-12") jumps that task to the top as "Go to HOME-12". Matching: title, description, tags, ID, project name; case- and accent-insensitive; prefix match per word.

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

Three project roles (glossary) plus **task-only access**: a person assigned to a task who is not a project member (decision #5 revised). Being assigned gives the "Assignee" rights on that task whatever the person's role, so a Viewer assigned to a task can work on that task.

| Action | Owner | Member | Viewer | Assignee only (not a member) |
|---|---|---|---|---|
| See the project and all its tasks | Yes | Yes | Yes | No. Only the tasks assigned to them |
| Change status; mark own part done | Yes | Yes | Only on tasks assigned to them | Yes |
| Edit title, notes, dates, priority, tags | Yes | Yes | No | No |
| Tick checklist items | Yes | Yes | Only on tasks assigned to them | Yes (tick only, no add or delete) |
| Add or remove assignees, change completion mode | Yes | Yes | No | No. "Unassign me" only |
| Comment, reply, react, attach files in a comment (attach from M2b) | Yes | Yes | Only on tasks assigned to them | Yes |
| Add attachments from "Add details", set the cover | Yes | Yes | No | No |
| Add or remove relations | Yes | Yes | No | No |
| Share on WhatsApp | Yes | Yes | Yes | Yes |
| Create, archive, delete tasks | Yes | Yes | No | No |
| Restore deleted tasks; project settings; tags; statuses | Yes | No | No | No |
| Add people, change roles, remove people | Yes | No | No | No |
| Transfer ownership | Yes | No | No | No |
| Leave the project | After transferring ownership | Yes | Yes | Not a member. "Unassign me" per task |

UI rules:
- A control the person can't use is **hidden**, not disabled, except where hiding would make the screen change shape (property rows): those become read-only (no chevron, no "Add", value only).
- One plain footnote explains a missing ability where people will look for it: J3 Viewer "You can view this project.", T3 Viewer composer "You can view this task.", T3 task-only header note (12.4.9).
- The Personal project (`personal_<pid>`) never has other members: Members is absent from its menus and settings. Its tasks can still be assigned to people, who get task-only access (assumption A21).
- Owner-only project controls are hidden for Members and Viewers in shared projects (12.15, "Members and Viewers" row): status editing on the board, tag creation, project settings edits.
- Rights can change while a screen is open (role changed, removed, unassigned). Screens update live to the new rights without an alert; an edit in progress is kept as a draft only where a draft already exists (composer). See 12.4.10.

### 12.2 S1 changes: the Inbox tab  M2b

| Item | Spec |
|---|---|
| Tabs | "My Tasks" · "Projects" · "Inbox" · "Search". Inbox is inserted third (section 5). |
| Icon | iOS SF Symbol `tray` / `tray.fill` when selected. Android Material Symbol `inbox` (outlined / filled). |
| Badge | Number of unread Inbox rows (12.3 grouping), "99+" above 99. No badge at 0. iOS native tab badge; Android Material 3 navigation bar badge. |
| App icon badge | iOS: same count, sent in each push payload and set locally when the Inbox is read. Android: the launcher shows the system notification dot; no count is set by the app. |
| Before M2b ships | M2a has no Inbox tab (the M1 three tabs stay). The tab appears with push in M2b, so it is never empty for a whole release (verdict change 1). |
| Floating "+" | Hidden on Inbox (nothing to create there). |

Accessibility: tab label "Inbox, 3 unread" (iOS adds the badge value to the label natively; on Android set `tabBarAccessibilityLabel`).

### 12.3 I1 Inbox  M2b

Purpose: what changed for me, newest first. It records everything sent as a push, plus quieter events that are never pushed. Push toggles (P7) change push only; the Inbox always records.

Entry points: Inbox tab; tapping a push (opens the Inbox tab with the target pushed on top, F6); the dormant welcome card (12.13).

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Header | Large title | "Inbox" | — |
| Header | Subtitle line | Empty, or the offline line | 9.7 |
| Header trailing | ⋯ menu | Label "More" | "Mark all as read". Hidden when nothing is unread |
| Header trailing | Avatar | "Profile and settings" | → P1 |
| Filter | Segmented control | "All" · "Mentions" | Mentions = mentions of you and replies to your comments. Remembered per device |
| Card (conditional) | Notifications-off row | "Notifications are off. You'll only see updates here." · "Turn on" · close "×" | Shown when the system permission is off or was never asked. "Turn on" runs the priming flow (F6). "×" hides it for 30 days |
| List | Day sections | "Today", "Yesterday", then "Mon 1 Dec" (year when not this year) | Sticky uppercase headers as in T1 |
| List | Rows | See row anatomy | Paginated, 50 at a time, the next page loads on scroll |
| List end | Footnote | "That's everything." | Only after the last page |

**Row anatomy**

| Region | Content |
|---|---|
| Leading gutter (16 pt) | Unread dot, 8 pt, `--primary`. Absent when read |
| Avatar | Actor, 40 pt. Grouped rows with 2+ actors: two 28 pt avatars overlapped. System events (reminder, number change): a 40 pt tinted icon tile (bell, phone) |
| Sentence | 16.3 Inbox sentences, `subhead` 15/20. Names and task titles are bold. Unread rows: the whole sentence in `--foreground` semibold. Read rows: regular weight, non-bold words in `--muted-foreground` |
| Excerpt (comments, mentions, replies) | The comment's first 2 lines in quotes, `footnote`, muted. Mentions show as "@Name" |
| Meta line | Project colour dot + project name · relative time ("2m", "3h", "Yesterday", "Mon", "3 Dec") |

**Grouping.** Unread items about the same task on the same day merge into one row:
- Same type: "**Amit** and 2 others commented on **Buy router**". Excerpt = the latest comment.
- Mixed types: "**3 updates** on **Buy router**". Excerpt = the latest item's sentence ("Amit moved it to Done").
- Mentions and assignments never merge with other types (they stay individually visible).
- Once read, a group stays as it was; new items start a new group.

**Interactions**

| Gesture | Result |
|---|---|
| Tap row | Marks the row read and pushes the target inside the Inbox stack: task items → T3 (comment items open the Comments segment, scroll to that comment and highlight it with `--primary` 8% for 1 s); "added to project" → J3; number change → P8; removed from project → T3/J3 unavailable state (9.6) |
| Leading swipe | "Read" / "Unread" (toggles) |
| Long-press | Menu: "Mark as read" / "Mark as unread", "Open project" (only if you are a member) |
| Pull to refresh | Not used (data is live) |
| Tap Inbox tab while on it | Scroll to top, then pop to root |

There is no delete. Rows stay; old ones page in on scroll (retention is forever, decisions-log open 4).

| State | Shows |
|---|---|
| Loading first time | 5 skeleton rows; after 10 s "Still loading…" |
| Empty (All) | Empty state, tray icon: "You're all caught up" / "Assignments, mentions and comments on your tasks show up here." No button |
| Empty (Mentions) | "No mentions yet" / "When someone @mentions you or replies to you, it shows up here." |
| Offline | List from cache; subtitle offline line; "Mark as read" works and syncs later |
| Target gone | Task deleted → 9.6 deleted state. Access lost → "This task isn't available" / "It was removed or you no longer have access." / "Go to Inbox" |

Platform: iOS rows inset grouped off (plain list, like Mail); Android full-bleed with ripple. Swipe actions: iOS native swipe; Android the same component with a tinted background and icon.

Accessibility: each row is one element. Label: "Unread. Karan assigned you Buy router. Home setup. 2 minutes ago." Actions: "Mark as read" / "Mark as unread", "Open project". Day headers are headings. Filter is a segmented control with selected state. When new items arrive while the Inbox is on screen, nothing is announced (the badge is enough); the list does not jump: a pill "New updates" appears at the top if the user has scrolled, tap scrolls up.

testIDs: `inbox.screen`, `inbox.more`, `inbox.mark-all-read`, `inbox.filter-{all|mentions}`, `inbox.notifications-off`, `inbox.notifications-turn-on`, `inbox.notifications-dismiss`, `inbox.section-{dayKey}`, `inbox.row-{groupKey}`, `inbox.row-unread-{groupKey}` (the dot), `inbox.new-updates`, `inbox.skeleton`, `inbox.empty-title`, `inbox.end`.

### 12.4 T3 Task detail: M2 changes

The M1 layout (section 11) stays. M2 adds or changes these regions, in screen order:

| Region | M2 change | Part |
|---|---|---|
| Cover | Hero image above the breadcrumb when a cover is set (12.4.5) | M2b |
| Nav bar trailing | "Share" button before ⋯ (→ T11). ⋯ adds "Unassign me" for assignees | M2a / M2b |
| Header note | Task-only access note under the breadcrumb (12.4.9) | M2a |
| Title row | Completion circle becomes a progress ring in "Everyone completes" (12.4.2) | M2a |
| Status row | Blocked badge after the status pill (12.4.4) | M2a |
| Properties | "Assignees" row, always shown, after Tags (12.4.2) | M2a |
| Banner | Not-on-Karyavali invite banner under the Properties group (12.4.3) | M2a |
| Relations | Section with three groups (12.4.4) | M2a |
| Attachments | Grid section (12.4.5) | M2b |
| Add details | Menu adds "Relation" and "Attachment" | M2a / M2b |
| Activity | Segmented "Comments · History" (12.4.6) | M2a |
| Composer | Pinned at the bottom while Comments is selected (12.4.7) | M2a |

#### 12.4.1 Order of sections

Breadcrumb → header note → title → status → properties (Due date, Priority, Tags, Assignees, Start date) → invite banner → description → Subtasks → Checklist → Relations → Attachments → Add details → activity → footer. Relations come before Attachments because a Blocked badge points at them.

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
| Everyone completes | Someone who is not an assignee, or anyone moving the status to a Done status (pill, drag, Move to…) | — | Alert: "Complete for everyone?" / "Rajesh hasn't marked their part done." (2+: "2 people haven't marked their part done.") / "Complete for everyone" · "Cancel". History "**Karan** completed this for everyone (1 of 3 had marked their part)" |
| Either | Reopening a done task (circle, swipe, status) | — | Moves to the first In progress status if any part is still marked done, else the first Not started status (M1 rule). `doneBy` is kept in Everyone mode so parts already done stay done |

Edge cases (assumption A23):
- An assignee is removed in Everyone mode and every remaining person is done: the task completes, credited to the person who removed the assignee.
- A person is added to a done Everyone task: it stays done.
- Switching Anyone → Everyone on an open task keeps `doneBy` (usually empty). Switching Everyone → Anyone when at least one part is done: the menu item shows the consequence as its subtitle, "Completes the task now", and choosing it completes the task.

Rows and cards: in Everyone mode with 2+ assignees, the meta row adds a ring icon + "1/3" (screen reader "1 of 3 done").

My Tasks: an open Everyone task where your part is done moves out of your date sections into a collapsed section "Waiting on others · {n}" above Completed (12.15).

#### 12.4.3 Not-on-Karyavali invite banner  M2a

Shown under the Properties group when at least one assignee is dormant **and** the viewer has a usable phone number for them (in device contacts or P4 manual contacts). Others see masked numbers (L2), so they could not send anything.

| Region | Content |
|---|---|
| Container | `--muted` surface, radius 12, 12 pt padding, info icon. Not an error colour |
| Text | One person: "Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know." Two: "Rajesh and Priya aren't on Karyavali yet. Send them the task on WhatsApp so they know." Three or more: "3 people aren't on Karyavali yet. Send them the task on WhatsApp so they know." |
| Buttons | "Send on WhatsApp" (tonal) · "Not now" (text) |

- "Send on WhatsApp" (M2b) → T11 with only those dormant people ticked. Their message ends with the install line (12.6).
- "Not now" hides the banner for those people on this task, on this device.
- The banner hides by itself when the people join or are unassigned.
- M2a (T11 not shipped yet), or WhatsApp not installed: the button reads "Send invite" and opens the system share sheet with the task invite text (12.13).

testIDs: `task.invite-banner`, `task.invite-send`, `task.invite-not-now`.

#### 12.4.4 Blocked badge and Relations  M2a

**Blocked badge.** Octagon-alert icon + "Blocked", `--blocked` text on `--blocked-tint`, radius 6. Shown on cards, rows and in the T3 status row when `openBlockerCount > 0` and the task is not in a Done status. In T3, tapping the badge scrolls to Relations and highlights the "Blocked by" rows for 1 s. Screen reader: "Blocked by 1 open task. Button." (T3) / part of the card label (9.1).

**Relations section** (shown once any relation exists):

| Region | Content | Behaviour |
|---|---|---|
| Header | "RELATIONS" | Heading |
| Groups | "Blocked by", "Blocks", "Relates to" (sub-headers, `footnote` muted). Empty groups are omitted | — |
| Row | Status-type icon · title (1 line) · ID · project chip when in another project | Tap → push that task. Done tasks: muted with a check, sorted last |
| Hidden row | Lock icon · "A task you can't see" · subtitle "In another project" only when it is in a different project from this task (a task-only assignee also sees hidden tasks from the same project, with no subtitle) | Not tappable. Still counts towards Blocked. Screen reader: "A task you can't see. Dimmed." |
| Footer | "+ Add relation" | → T12. Owner and Members only |

Remove: trailing swipe "Remove", or long-press → "Open", "Remove relation". No alert (it is quick to add back and History records it). Both tasks' History record the removal.

testIDs: `task.blocked-badge`, `task.relations-header`, `task.relation-{relationId}`, `task.relation-remove-{relationId}`, `task.relation-hidden-{relationId}`, `task.add-relation`.

#### 12.4.5 Attachments and cover  M2b

Limits (decisions-log 2026-12-05): 10 MB per file, images compressed on the phone (long edge 2048 px, JPEG quality 0.8, HEIC converted), **location and other metadata removed from photos before upload**, no video.

**Attachments section** (shown once any attachment exists, or after "Add details" → "Attachment"):

| Region | Content | Behaviour |
|---|---|---|
| Header | "ATTACHMENTS · {n}" | Heading |
| Grid | 3 columns of square tiles, 8 pt gaps, radius 10 | First 6 tiles, then "Show all ({n})" expands in place |
| Image tile | Thumbnail, cropped to fill. Cover image: small "Cover" label bottom-left | Tap → T14 viewer |
| File tile | File-type icon, name (2 lines, middle-truncated), size ("2.4 MB") on `--muted` | Tap → system preview (12.9) |
| Add tile | Dashed outline, plus icon, "Add" | Menu: "Take photo", "Choose photos", "Choose file". Owner and Members only |

Long-press a tile: "Open", "Share…", "Set as cover" / "Remove cover" (images; Owner and Members), "Delete" (uploader or Owner; red). Delete alert: "Delete {name}?" / "It will be removed for everyone." / "Delete" · "Cancel".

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

Attachments in comments: the composer paperclip (12.4.7) adds files to the comment **and** to this grid (one storage object). Task-only assignees and assigned Viewers can attach this way only.

testIDs: `task.attachments-header`, `task.attachment-{attachmentId}`, `task.attachments-show-all`, `task.attachment-add`, `task.attachment-add-camera`, `task.attachment-add-photos`, `task.attachment-add-file`, `task.attachment-menu`, `task.attachment-set-cover`, `task.attachment-delete`, `task.attachment-delete-confirm`, `task.attachment-error`, `task.cover`.

#### 12.4.6 Activity: "Comments · History"  M2a

| Region | Content | Behaviour |
|---|---|---|
| Segmented control | "Comments" · "History" | Default: Comments when the task has comments or more than one person involved (assignees other than you, or a shared project); otherwise History. Opening from a comment push or Inbox item selects Comments |
| Comments list | Oldest first (a conversation), newest just above the composer | Latest 20 top-level comments, then "Show earlier comments ({n})" at the top of the list |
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
| Leading (M2b) | Paperclip button | Label "Attach" | Menu: "Take photo", "Choose photos", "Choose file". Absent in M2a |
| Field | Multiline | Placeholder "Add a comment" | Grows to 5 lines, then scrolls. Max 4,000 characters; counter "{n} left" after 3,800. Links are detected on send |
| Trailing | Send button (circle, arrow up) | Label "Send" (edit mode: check icon, label "Save") | Enabled when text is not empty or an attachment is added |

- The composer rides on the keyboard (14.4). Draft text is kept per task on the device until sent.
- Send: the comment appears at once with a clock and "Sending"; it turns into the relative time when saved. Light haptic. The list scrolls to it.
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
| Body | `body` 17/22. Mention tokens; links underlined and tappable; long words wrap |
| Attachments | Up to 4 thumbnails, 72 pt, in one row; tap → T14 |
| Reactions | Chips "👍 2", wrapping to more lines. Each chip has a 44 pt / 48 dp hit area with 8 pt between chips. Your reaction: chip with a 1.5 pt `--primary` border and semibold count (not colour alone) |
| Footer | Text button "Reply" (top-level comments only, see threads) |

**Threads: one level deep** (assumption A25). A reply belongs to a top-level comment. Replying to a reply adds to the same thread and pre-fills the composer with an @mention of the person you replied to. Replies are indented 40 pt under their comment, oldest first. Threads with more than 3 replies show "Show {n} earlier replies" then the latest 2. There is no separate thread screen.

**Reactions.** A fixed set of six (A26): 👍 Thumbs up, ❤️ Heart, 😂 Laughing, 🎉 Party, 😮 Surprised, 🙏 Thank you. Add one from the long-press menu's reaction bar; tap a chip to add or remove yours; long-press a chip opens a small sheet "Reactions" listing who reacted, grouped by emoji. Reactions are not in History and send no notification (data model: reactions are not audited).

**Long-press menu on a comment.** iOS: native context menu with the reaction bar above the preview (Messages style). Android: modal bottom sheet with the reaction row on top, then the list. Items: "Reply", "Copy text", "Edit" (own), "Delete" (own, red, last).

**Edit.** Own comments, no time limit. The composer switches to edit mode ("Editing comment" bar, text loaded, Save button). Saving shows "Edited" on the comment. Newly added mentions are notified; existing ones are not notified again. History: "**Amit** edited a comment" (tap shows before and after).

**Delete.** Own comments only (assumption A27). Alert: "Delete this comment?" / "It will be removed from Comments for everyone. History keeps a copy of the text." / "Delete" · "Cancel". (The earlier wording "keeps a record that it was deleted" suggested the text goes away; under A27 it stays readable in History, so the alert says so.) A comment with replies leaves a placeholder "This comment was deleted." so the thread still reads; without replies it disappears.

Accessibility: each comment is one element. Label: "Amit, 2 hours ago. Can you check the router? Edited. Reactions: thumbs up 2, including you. 1 reply." Actions: "Reply", "React" (opens the reaction choices as a menu), "Copy text", "Edit", "Delete". Reaction chip: "Thumbs up, 2 people, including you. Button. Double-tap to remove yours." Mention token reads as "Amit" with no "at sign".

testIDs: `comments.list`, `comments.empty`, `comments.show-earlier`, `comments.row-{commentId}`, `comments.reply-{commentId}`, `comments.show-replies-{commentId}`, `comments.reaction-{commentId}-{emojiKey}`, `comments.menu`, `comments.menu-reply`, `comments.menu-copy`, `comments.menu-edit`, `comments.menu-delete`, `comments.react-{emojiKey}`, `comments.delete-confirm`, `comments.deleted-placeholder-{commentId}`, `comments.reactions-sheet`, `comments.sending-{commentId}`. Emoji keys: `thumbs-up`, `heart`, `laugh`, `party`, `surprised`, `thanks`. Activity: `task.activity-comments`, `task.activity-history`.

#### 12.4.9 Task-only view (assignee who is not a member)  M2a

What they see differs from a Member's T3 as follows. Everything else matches the access table (12.1).

| Region | Task-only assignee |
|---|---|
| Breadcrumb | Project icon + name as plain text (not a button; they can't open the project) · ID |
| Header note | Person icon + "You can see this task because it's assigned to you." (`footnote`, muted, one line) |
| Status pill | Works; lists the project's statuses |
| Due date, Priority, Tags | Read-only values |
| Assignees | Read-only; their own line in Everyone mode has "Mark done" |
| Subtasks | Header shows the full count ("SUBTASKS · 1 of 3"). Rows only for subtasks also assigned to them; the rest collapse into one muted line "2 subtasks you can't see" |
| Checklist | Tick and untick only; no "Add item", no delete or reorder |
| Relations | Rows for tasks they can see; others as "A task you can't see" |
| Attachments | View, share; no Add tile; attach through the composer |
| Comments | Full: comment, reply, react, edit and delete their own |
| History | Full |
| ⋯ menu | "Pin" / "Unpin", "Copy task ID", "Unassign me" |
| Share | Available |

"Unassign me" (also offered to Members and Viewers who are assigned): alert "Unassign yourself?" / "You'll stop seeing this task. {creator} will be told." (Members: "You'll stay in the project." replaces the first sentence. The second sentence is left out in M2a, where there is no Inbox yet, and when you are the creator.) / "Unassign" · "Cancel". Then T3 pops for task-only people; Members and Viewers stay on the task. From M2b the creator gets an Inbox item (16.3). This lets anyone back out of an unwanted assignment.

Where task-only tasks appear: My Tasks, Search, Inbox. Never in the Projects tab. In My Tasks "By project" grouping, the section header shows the project name with the same person icon.

testIDs: `task.access-note`, `task.hidden-subtasks`, `task.menu-unassign-me`, `task.unassign-confirm`.

#### 12.4.10 New T3 states

| State | Shows |
|---|---|
| Viewer, not assigned | Fields read-only; Share still available; composer replaced with "You can view this task." |
| Viewer, assigned | Assignee rights on this task (12.1): status, own part, checklist ticks, comments |
| Access lost while open | Content replaced: "This task isn't available" / "It was removed or you no longer have access." / "Go back" |
| Removed from the project while open, still assigned | No replacement: the screen switches live to the task-only view (12.4.9): header note appears, edit controls become read-only, breadcrumb stops being a button. No alert |
| Role changed to Viewer while open | Fields become read-only in place (assignee rights stay if assigned). A title or notes edit in progress is saved if the write is still allowed, else the F8 "Couldn't save your changes" row with "Copy my changes" |
| Deleted while open | Content replaced with the 9.6 deleted state ("This task was deleted" / "{name} deleted it on {date}." / Owner: "Restore"). If the composer held text: an extra "Copy my comment" button |
| Unassigned by someone else while open (task-only) | Same as "Access lost while open" |
| Opened from a push, not cached | M1 skeleton (title + 4 rows) and 2 comment skeletons |
| Assignment pending (offline, dormant) | Clock badge on the avatar; Assignees line "Rajesh · Adds when you're online" (F2) |

#### 12.4.11 T3 testIDs added in M2

`task.share`, `task.cover`, `task.access-note`, `task.assignees-row`, `task.assignee-{personId}`, `task.completion-mode`, `task.completion-mode-any`, `task.completion-mode-all`, `task.part-row-{personId}`, `task.part-mark-done`, `task.part-mark-not-done`, `task.complete-everyone-confirm`, `task.complete-everyone-cancel`, `task.progress-ring`, plus the ids in 12.4.3 to 12.4.9. Existing `task.circle` stays the id for both the circle and the ring.

### 12.5 T10 People picker (sheet)  M2a

Purpose: choose people. One component with two modes. @mentions do not use this sheet; they use the inline list in the composer (12.4.7).

| Mode | Entry points | Result |
|---|---|---|
| Assign | T3 Assignees row; T2 "Assignee" chip | Sets the task's assignees (adds and removes) |
| Add to project | J12 "Add"; J12 task-only row → "Add as Member" (skips the sheet) | Adds members with a role |

Container: large sheet (iOS detent large, Android full-height modal bottom sheet). Own navigation stack for P4.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Leading | "Cancel" (iOS) / "×" (Android) | Discards. With changes: "Discard changes?" · "Discard" · "Keep editing" (also on swipe-down) |
| Nav | Title | "People" | Heading |
| Nav | Trailing | "Done" (Assign) / "Add" (Add to project, disabled until someone is chosen) | Applies |
| Search | Field | "Search names or numbers" | Matches name and any part of the number. A full valid number that matches nobody adds a row "Add {number}" → P4 prefilled |
| Selected strip | Chips: avatar 24 + first name + "×" | — | Horizontal scroll. Tap "×" deselects. Hidden when empty |
| Priming card | Same strings as P3 | "See who's on Karyavali" … "Allow contacts" | When contacts access was never asked. Denied and Limited states as P3 |
| Section "You" | Your row | "You" | Assign mode only |
| Section "In this project" | Members, then pending members (dashed) | Subtitle: role for Viewers ("Viewer"), "Not on Karyavali yet" for pending | Assign mode only. Personal project: section absent |
| Section "On Karyavali" | Contacts on Karyavali not in the project | Subtitle: number label when the contact has several numbers | — |
| Section "Not on Karyavali yet" | Dormant-capable contacts | Subtitle "Not on Karyavali yet" | One row per number |
| Footer row | "Add by phone number" | Person-plus icon | → P4 inside the sheet; the new person returns selected |
| Bottom bar (Assign, conditional) | Toggle row | "Also add to project" / subtitle "{name} will see all tasks in {project}." (2+ people: "{n} people will see all tasks in {project}."; off: nothing else shown) | Only for the Owner, only when a chosen person is not a member, never in Personal. Off by default (owner ruling C1) |
| Bottom bar (Add to project) | Segmented | "Member" · "Viewer" | Role for everyone chosen; default Member. One line under it: "Both see every task in {project}. Members can add and change tasks. Viewers can only look." (the first sentence is the privacy disclosure, as in the Assign toggle) |

Rows: 9.4 person row + trailing check circle (multi-select; filled `--primary` with a check when chosen). Contacts with no number: dimmed, "No phone number", not selectable. iOS: A–Z index scrubber when there are more than 30 contacts. Android: sticky letter headers instead.

Limits: up to 10 assignees per task (A22). Choosing an 11th shows "Up to 10 people can be assigned." under the strip.

Behaviour on Done (Assign):
- Added people are assigned. Not-yet-members get task-only access unless "Also add to project" is on.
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

Purpose and flow: F5 and `features/whatsapp-share.md`. Entry: T3 nav bar "Share"; T3 invite banner (preselects dormant people).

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
| WhatsApp not installed | Primary becomes "Share…" (system share sheet, generic message). "Copy message" stays |
| Offline | Works (WhatsApp sends later); the History event syncs later |

Platform: iOS opens `https://wa.me/…` with `Linking`; Android the same, which goes to WhatsApp or WhatsApp Business when installed.

testIDs: `share.sheet`, `share.cancel`, `share.preview`, `share.preview-expand`, `share.row-{personId}`, `share.without-person`, `share.copy`, `share.copied`, `share.send`, `share.next`, `share.next-open`, `share.next-skip`, `share.progress`, `share.done`.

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

Trigger: moving a task with `openBlockerCount > 0` into a Done status by any path (circle, swipe, status pill, Move to…, drag), or the last assignee marking their part done in Everyone mode.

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

Entry: image tile, comment thumbnail, T3 cover.

Container: full-screen modal (iOS `fullScreenModal`, Android full-screen dialog), black background in both themes.

| Region | Content | Behaviour |
|---|---|---|
| Top bar (fades after 3 s, tap image to toggle) | "Close" (×) · "{n} of {m}" · ⋯ | ⋯: "Share…", "Save to Photos" (iOS) / "Save to device" (Android), "Set as cover" / "Remove cover" (Owner and Members), "Delete" (uploader or Owner, red) |
| Image | Fit to screen | Pinch to zoom up to 4×; double-tap zooms to 2× and back; swipe left/right between the task's images; swipe down closes |
| Bottom caption | "{uploader} · {date}" and, for comment attachments, "In a comment" (tap → closes and scrolls to it) | — |

Files (PDF, documents): no in-app viewer. Tapping a file tile downloads it to the app cache with a progress ring on the tile, then opens iOS Quick Look or the Android "Open with" chooser. No app can open it: "No app on this phone can open this file." · "Share…". Offline and not downloaded before: "Connect to the internet to open this file." on the tile.

Saving: iOS asks for add-only Photos access the first time; Android 10+ saves to Pictures/Karyavali without a permission. iOS access denied: alert "Photos access is off" / "Turn on Photos access for Karyavali in Settings to save." / "Open Settings" · "Cancel".

Deleted while open (by someone else): the viewer moves to the next photo, or closes if it was the last, and the grid no longer shows it. No alert.

Accessibility: image label "Photo, added by Amit on 3 Dec, 2 of 5". With a screen reader, the top bar stays visible (no auto-fade), and swipe-between is replaced by "Next photo" / "Previous photo" actions. Zoom is available through the actions "Zoom in" / "Zoom out".

testIDs: `viewer.screen`, `viewer.close`, `viewer.counter`, `viewer.more`, `viewer.share`, `viewer.save`, `viewer.set-cover`, `viewer.delete`, `viewer.caption`.

### 12.10 J12 Members  M2a

Purpose: who is in this project, and their roles. Entry: J3 ⋯ → "Members"; J3 facepile; J5 "Members". Not available on the Personal project. Push.

| Region | Control | Label / content | Behaviour |
|---|---|---|---|
| Nav | Title, trailing | "Members" · "Add" (person-plus icon, label "Add people") | "Add" → T10 Add to project. Owner only |
| Section "MEMBERS · {n}" | Rows | You first, then Owner, Members, Viewers, Pending; A–Z within each | — |
| Row | Avatar · name · subtitle · trailing role | Subtitle: pending "Not on Karyavali yet". Trailing: "Owner", "Member", "Viewer", or "Pending" | Tap → row menu (below). No chevron on either platform: rows open a menu, not a screen (a chevron promises navigation). At accessibility text sizes the role moves under the name |
| Section "ASSIGNED TO TASKS ONLY · {n}" | Rows | Subtitle "{n} tasks" | Shown when task-only assignees exist. Tap → menu |
| Section | "Transfer ownership…" | — | Owner only, when another active member exists |
| Section | "Leave project" | Destructive text | Everyone (Owner: see below) |
| Section "HISTORY" | Last 5 member events (16.3), then "Show all" | — | → J13 Member history (T8 layout, day groups, no filters) |
| Footer | Text | "Members can add and change tasks. Viewers can only look. Anyone assigned a task can work on that task." | — |

**Row menus**

| Viewer of the screen | Row | Menu |
|---|---|---|
| Owner | Member or Viewer | "Member" ✓ / "Viewer" (role, takes effect at once) · "Remove from project…" (red) |
| Owner | Pending | Same, plus "Send invite" (system share sheet, 12.13) |
| Owner | Task-only row | "Add as Member", "Add as Viewer", "Show their tasks" |
| Anyone else | Task-only row | "Show their tasks" |
| Anyone else | Other members | No menu |
| Member or Viewer | Own row | "Leave project…" |

"Show their tasks" opens J3 List view filtered by that assignee (J4 People filter).

**Alerts**

| Action | Alert |
|---|---|
| Remove | "Remove Amit from Home setup?" / "Amit stays assigned to 3 tasks and can still see those." (no assignments: "Amit won't see its tasks anymore.") / "Remove" (red) · "Remove and unassign" (red; only when they have assignments) · "Cancel" |
| Leave (Member, Viewer) | "Leave Home setup?" / "You'll stop seeing its tasks, except ones assigned to you." / "Leave" (red) · "Cancel". Then J3 and J12 pop to Projects |
| Leave (Owner, others exist) | "Choose a new owner first" / "Home setup needs an owner. Transfer ownership, then leave." / "Transfer ownership…" · "Cancel" |
| Leave (Owner, alone) | "You're the only member" / "You can archive Home setup instead." / "Archive project" · "Cancel" |
| Transfer | "Transfer ownership…" pushes a single-choice list of active members ("Choose the new owner"; pending people are not listed). Choosing → "Make Amit the owner?" / "Amit will manage members and settings. You'll become a Member." / "Make owner" · "Cancel" |

Transfer needs a connection (server callable, so two owners can never race): offline shows "Connect to the internet to transfer ownership." Role changes, removal, adding and leaving work offline and queue like any write; the affected row shows a clock until saved.

| State | Shows |
|---|---|
| Loading | 4 skeleton rows |
| Only you | Members section with your row; a hint row "Add people to share this project." with "Add people" (Owner) |
| Offline | Cached list; subtitle offline line not shown (not a tab root); pending rows show the clock |
| Rejected write | Inline row under the affected person: "Couldn't save this change." · "Try again" |
| Removed while open | 9.6 unavailable project state |

Platform: iOS inset grouped list with trailing role in `--muted-foreground`; row menu as UIMenu from the row. Android: full-bleed list; row menu as a dropdown anchored to the row.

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
| | Switch | "Due date reminders" | Default on |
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
   - Icon tile (people) · title: one person "Karan shared work with you" / several "{n} people shared work with you".
   - Up to 3 lines, newest first: "Karan added you to Home setup" · "Amit assigned you Buy router" · "Karan mentioned you on Fix tap". More: "and {n} more in your Inbox".
   - Buttons: "Open Inbox" (tonal) · "Got it" (text). Either dismisses it for good.
   - Names use L2. Contacts aren't loaded yet on a fresh install, so profile names show until contacts are allowed.
4. **Projects** lists the projects they were added to (now active) next to Personal.
5. (M2b) **Inbox** holds every item created while they were dormant, unread, with the badge. None of these were pushed (they had no device), and no catch-up push is sent.
6. (M2b) The notification priming card appears the first time they open the Inbox (F6 rule: first time an item reaches the Inbox).
7. (M2b) The people who added or assigned them get "**Rajesh** joined Karyavali and can now see **Buy router**" (or "…and joined **Home setup**"). In both parts, their dashed rings become normal avatars everywhere.

There is no accept or decline step: being added makes you a member (decision #5); "Leave project" and "Unassign me" undo it (A31).

testIDs: `welcome-card.card`, `welcome-card.title`, `welcome-card.line-{index}`, `welcome-card.open-inbox`, `welcome-card.dismiss`; `people.invite-{personKey}` on P3 rows.

### 12.14 Saved filters (J3, J4, My Tasks)  M2b

Saved filters are personal (`people/{pid}/savedFilters`) and belong to one place: a project, or My Tasks (A32). Max 10 per place.

**Saving**
- J4 footer gets a text button "Save filter…" (enabled when any filter, sort or group differs from the default).
- My Tasks: View options menu → "Save current view…".
- Both open a text-input dialog: title "Save filter", field placeholder "Name", prefilled with a summary such as "High priority · Mine", buttons "Save" · "Cancel". iOS: UIAlertController with a text field. Android: Material 3 dialog with an outlined field. Duplicate name: "You already have a filter called "{name}"."

**Using**

| Place | Where saved filters show | Behaviour |
|---|---|---|
| J3 | At the start of the chips row, before "Filter": bookmark icon + name | Tap applies it (replaces the current filters, sort and group) and selects the chip. Changing any filter afterwards deselects the chip and the "Filter" chip shows its count |
| My Tasks | View options menu, section "Saved filters", each item with a check when active | Same replace rule |

Manage: long-press a saved chip (or the item's submenu in My Tasks): "Rename", "Update with current filters", "Delete" (alert "Delete "{name}"?" / "Delete" · "Cancel").

**J4 additions in M2**

| Section | Controls |
|---|---|
| People | "Assignee" (people chips + "Add" → T10 in a single-list variant of project people and task-only assignees), "Creator" (same), quick toggle "Mine" |
| More | Switch "Blocked only" |
| Footer | "Save filter…" |

**My Tasks filter.** View options gets "Filter…", which opens J4 in a My Tasks variant: Projects (multi-select of projects that have your tasks), Priority, Due, "Blocked only". No Tags (tags are per project) and no Group by (My Tasks has its own grouping).

testIDs: `filters.save`, `filters.people-assignee`, `filters.people-creator`, `filters.mine`, `filters.blocked-only`, `filters.project-{projectId}`, `save-filter.dialog`, `save-filter.name-input`, `save-filter.save`, `save-filter.cancel`, `save-filter.error`, `project.saved-filter-{filterId}`, `my-tasks.saved-filter-{filterId}`, `my-tasks.save-view`, `my-tasks.filter`, `saved-filter.rename`, `saved-filter.update`, `saved-filter.delete`, `saved-filter.delete-confirm`.

### 12.15 Other M2 changes to M0/M1 screens

| Screen | Change | Part |
|---|---|---|
| 9.1 Card / 9.2 Row | Facepile trailing; Blocked badge; ring "1/3" in Everyone mode; cover (cards). Screen reader label adds "Assigned to Amit and Rajesh" and "1 of 3 done" | M2a / M2b |
| T1 My Tasks | Includes task-only tasks. New collapsed section "Waiting on others · {n}" (Everyone tasks where your part is done) above Completed, rows show the ring. View options: "Blocked only" under Show; "Filter…"; "Saved filters"; "Save current view…". Dormant welcome card (12.13) | M2a / M2b |
| J1 Projects | Projects shared with you appear in the list. Shared projects show a facepile trailing (max 3). Long-press menu adds "Members" (shared projects) and "Leave project…" (non-owners) | M2a |
| J3 Project screen | Facepile (max 3, + "+n") at the trailing end of the sub-header row, next to the segmented control, when the project has 2+ members; label "Members, 4 people"; tap → J12. ⋯ adds "Members". Quick chip "Mine" first in the chips row when the project has 2+ people (members or task-only assignees). Saved filter chips (12.14) | M2a / M2b |
| J4 | People, "Blocked only", "Save filter…" (12.14) | M2a / M2b |
| J5 Project settings | Section "People": "Members ({n})" → J12; "Default completion" menu "Anyone completes" / "Everyone completes" with footnote "Applies to new tasks. Each task can change it." (Owner only). Hidden on Personal | M2a |
| T2 Quick add | Chip "Assignee" → T10 Assign mode; shows the avatar (or "2" with facepile) when set. Chips keep their value across tasks (M1 rule) | M2a |
| T8 Full history | Filters "Comments" and "People" go live (M1 list already names them); "People" covers assignee, completion, membership and number events | M2a |
| X1 Search | See below | M2b |
| P1 | "Notifications" row → P7, value "On" / "Off" (system permission) | M2b |
| P3 People | "Invite" text button on "Not on Karyavali yet" rows (system share sheet, 12.13). Sentence "None of your contacts…" gets its M2 ending | M2a |
| Members and Viewers in a shared project | J3 Board: column ⋯ shows only "Archive all done tasks" (Done columns, Members); no ghost "+ Add status"; no reorder of statuses. J5: details as read-only values, "Members" row, "Archived tasks", "Deleted tasks" (read-only, M1 rule); Statuses, Tags, Default completion and Archive project hidden; footnote "Only the owner can change project settings." T7 Tag picker (Members): choose existing tags only; no "Create" row; when nothing matches: "No tag called "{text}". Only the owner can add tags." Viewers never reach T7 | M2a |

**X1 Search in M2.** Global search covers: every project you belong to, and tasks assigned to you in projects you are not a member of (task-only). Both are on-device, from the cached My Tasks and project listeners (m2-plan decision on search scaling).
- Task-only results show the project chip with the small person icon; tapping opens T3 (task-only view). They never appear in the "PROJECTS" section.
- Matching adds assignee names (L2 as you see them) to title, description, tags, ID and project name. Comments are not searched (not cached).
- "Go to {ID}" also works for task-only tasks.
- The "Searching {n} tasks on this phone." footnote shows while shared projects are still loading their first sync.
- Empty-state body changes to "Find tasks and projects, including tasks shared with you."

testIDs: `search.task-only-chip-{taskId}`; J3 `project.facepile`, `project.chip-mine`; J1 `projects.facepile-{projectId}`; T1 `my-tasks.section-waiting`; J5 `project-settings.members-row`, `project-settings.default-completion`; T2 `quick-add.assignee-chip`.

### 12.16 Push notifications  M2b

| Aspect | Spec |
|---|---|
| Content | Title and body per 16.3. Comment excerpts: first 100 characters, mentions as "@Name" with the sender's profile name (the server can't know the recipient's contact names) |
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
| Badge | iOS app badge = unread Inbox rows, sent in the payload |

---

## 13. Where M2–M4 features will live

Rule: a feature appears only in the milestone that ships it. No disabled "coming soon" controls, no empty sections. Each feature extends a place that already exists.

| Feature | Milestone | Entry point | What appears |
|---|---|---|---|
| Members and roles | M2 | Project ⋯ → "Members"; facepile in the J3 sub-header row once 2+ members (12.15); J5 People section | J12 |
| Invite / dormant assignee | M2 | People picker; inline banner on task | F2 |
| Multi-assignee and completion mode | M2 | Assignees row in T3; J5 default; quick add "Assignee" chip | Second line under Assignees; per-person lines with "Mark done" in "Everyone completes"; the circle becomes a progress ring (12.4.2) |
| Task-only access, "Unassign me" | M2 | Automatic when assigning a non-member; T3 ⋯ → "Unassign me" | Header note in T3; task-only tasks in My Tasks, Search, Inbox (12.4.9) |
| Comments, mentions, threads, reactions | M2 | T3 activity becomes "Comments · History" | Composer, long-press menu |
| Relations, Blocked badge | M2 | T3 "Add details" → "Relation"; card meta row | T12, badge, T13 |
| Attachments, cover | M2 | "Add details" → "Attachment"; composer paperclip; attachment menu "Set as cover" | Thumbnail grid; T14 viewer; card cover and T3 hero |
| Push, Inbox, reminders | M2 (M2b) | Inbox tab; P7 | I1 |
| Share on WhatsApp | M2 (M2b) | T3 nav bar "Share"; invite banner | T11 |
| Number change prompt | M2 | Automatic on contacts refresh; Inbox item | P8 |
| Saved filters | M2 | J4 "Save filter…"; My Tasks view menu "Save current view…" | Named chips at the start of the J3 chips row; "Saved filters" section in the My Tasks menu |
| Global search | M2 | Search tab (unchanged place) | Adds tasks assigned to you in other people's projects, and assignee names (12.15) |
| Dormant first sign-in | M2 | My Tasks after O5 | One-time welcome card; pre-filled Inbox (12.13) |
| Linked task | M3 | T3 ⋯ → "Add to another project…"; J3 ⋯ → "Add a task from another project…" | One-time privacy warning; card with layers icon |
| Move, Copy (+ Clones relation) | M3 | T3 ⋯ → "Move to project…", "Make a copy…" | Project picker sheet |
| Table, Calendar, Swimlanes | M3 | Segmented becomes "Board · List · More ▾" | Views; last used remembered |
| Time spent | M3 | "Add details" → "Time spent" | Row "Time spent · 2h 30m" → log sheet |
| Recurring tasks | M3 | T5 "Repeat" row | Repeat icon in card meta |
| Daily digest | M3 | P7 "Daily summary" | Inbox item each morning |
| Presence | M3 | T3 nav bar: small facepile "Amit is here" | Live avatars, no extra screen |
| Groups | M3 | People picker section "Groups"; P1 → People → "Groups" | Group rows that add several people at once |
| Custom fields | M4 | J5 → "Fields" (owner) | Extra rows in T3 Properties, after Tags |
| Automation rules | M4 | J5 → "Rules" (owner) | History shows "Automation" as actor |
| Import, export | M4 | P1 → "Import and export"; J5 → "Export project" | Wizard sheets |
| Templates | M4 | J2 → "Start from a template" | Template list |

---

## 14. Interaction details

### 14.1 Gestures

| Gesture | Where | Result |
|---|---|---|
| Tap | Card / row | Open task (push) |
| Long-press (300 ms) then move | Card / row (Manual sort) | Drag |
| Long-press and release | Card / row / project row | Context menu (iOS: native context menu with preview; Android: popup menu anchored to the item) |
| Swipe left/right on board content | Board | Page between columns (snap) |
| Swipe on row | List view, My Tasks, Projects | Swipe actions (9.2) |
| Edge swipe / back gesture | Everywhere pushed | Back. Android 14+: predictive back animation supported; sheets close with predictive back too |
| Swipe down on sheet | Sheets | Dismiss (drafts kept) |
| Tap active tab | Tab bar | Scroll to top, then pop to root |
| Pinch | T14 Attachment viewer only | Zoom (double-tap also zooms; actions for screen readers) |
| Pull to refresh | — | Not used (data is live). Exception: P3 People ("Refresh contacts" also as a button) |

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
| Task added in quick add | Impact light | `CONFIRM` (light) |
| Toggle, segmented change | Selection | `CLOCK_TICK` |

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

Easing: iOS-like spring for physical moves; standard ease-out (0.2, 0, 0, 1) for fades. Nothing loops.

### 14.4 Keyboard

- Use react-native-keyboard-controller so sheets and composers ride on the keyboard on both platforms.
- Quick add: keyboard up on open; Return adds; the sheet never covers the chips row (it sits above the keyboard).
- Task title edit: Return commits. Description: Return is a newline; "Done" on the accessory bar commits.
- Forms (O2, O5, J2): primary button attached above the keyboard; "Next" moves between fields; last field's Return submits.
- Tapping outside a field in detail dismisses the keyboard and saves (no explicit Save in detail; everything autosaves).
- Hardware keyboards: Return creates in quick add; Escape closes sheets (free with native sheets). No custom shortcuts (K5 OUT).
- Focus never ends up hidden behind the keyboard, the FAB or the composer (WCAG 2.4.11).

### 14.5 Autosave and confirmation

- Task detail edits save on change (each field change = one write = one History entry). Typing in title/description saves on blur or after 1 s pause.
- No "Save" buttons except in sheets that create something (New project, Add by phone number) or edit grouped data (Edit profile).
- Confirmation alerts only for: delete, archive project, sign out, delete status/tag, change project key, complete while blocked. M2 adds: delete comment, delete attachment, complete for everyone, unassign me, remove from project, leave project, make owner. Role changes, relations, reactions and cover changes do not confirm (quick to reverse, and History records them).

---

## 15. Platform differences (iOS and Android)

| Element | iOS | Android |
|---|---|---|
| Tab bar | UITabBar via native tabs; Liquid Glass on iOS 26; search tab role for Search | Material 3 navigation bar, active indicator pill, labels always shown |
| Headers | Large titles collapsing to inline | Top app bar (medium → small on scroll) |
| Back | "‹ Previous title", edge swipe | "←" icon, system back and predictive back gesture |
| Create | Floating "+" (glass tinted on iOS 26) | Material FAB, same position |
| Context menu | Native UIContextMenu with preview | Popup menu anchored to the item |
| Menus (status, priority, overflow) | UIMenu pull-down | Dropdown menu |
| Sheets | UISheetPresentationController detents (medium, large), grabber | Material modal bottom sheet with drag handle; full-screen dialog for large forms (J2) |
| Alerts | UIAlertController (destructive in red) | Material 3 dialog (destructive text button in error colour) |
| Date picker | Inline UIDatePicker in a sheet | Material 3 date picker inside the sheet |
| Segmented control | UISegmentedControl look | Material 3 segmented buttons |
| Switches | UISwitch | Material 3 switch |
| Lists | Inset grouped style, chevrons on navigation rows | Full-bleed lists, no chevrons, ripple on press |
| Press feedback | Highlight (surface darken) | Ripple |
| Text fields | Rounded fields | Outlined text fields (Material 3) with floating label |
| Typography | SF Pro (system), Dynamic Type text styles | Roboto (system), Material type scale with font scale |
| Icons | Tab bar: SF Symbols. Content: Lucide | Tab bar: Material Symbols. Content: Lucide |
| OTP autofill | `oneTimeCode` suggestion above keyboard | SMS Retriever / User Consent API; Phone Number Hint API on O2 |
| Contacts | Full / Limited (iOS 18) / Denied | Granted / Denied / "Don't ask again" |
| Notifications permission | Asked in context (priming first) | Android 13+ runtime permission, same priming |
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
- All strings go through i18n keys from day one (K6 is OUT, but strings must be ready).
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
| Shell | Offline / syncing | Offline · Changes are saved on this phone / Syncing… |
| Shell | Tab labels | My Tasks · Projects · Inbox · Search |
| T1 | Empty first run | Add your first task / Tasks you create or that are assigned to you show up here. / Add your first task |
| T1 | All done | All done / Nothing left on your plate. Enjoy it. |
| T1 | Sections | Pinned · Overdue · Today · Upcoming · No due date · Completed today ({n}) |
| T1 | View options | Show · Mine · Created by me · Group · By due date · By project · Sort · Due date · Priority · Show completed |
| J1 | Hint (once) | Make a project for home, work or a trip. Tap +. |
| J1 | Empty | No projects / Projects hold your tasks. Start one for home, work or a trip. / New project |
| J1 | Row subtitle | {n} open · updated {time} |
| J1 | Archived row | Archived projects |
| J2 | Title / buttons | New Project / Cancel · Create |
| J2 | Fields | Name · Key · Used in task IDs, like HOME-12. · Description (optional) · Icon and colour |
| J2 | Footnote | Starts with To do, Doing and Done. You can change these later. |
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
| J3 | Column menu | Rename · Change type · Move left · Move right · Add status after · Delete status… · Archive all done tasks |
| J3 | Archive all done | Archive {n} done tasks? / They move to Archived tasks. You can restore them anytime. / Archive · Cancel |
| J4 | Sections | Sort by · Manual · Due date · Priority · Created · Last updated · Group by · Status type · Priority · Due · Tags |
| J4 | Footer | Reset · Show {n} tasks · Show 1 task · No tasks match |
| J5 | Key change | Change key to {KEY}? / Task IDs will show as {KEY}-12. Old IDs won't work in search. / Change key · Cancel |
| J5 | Archive project | Archive {project}? / It moves to Archived projects. You can unarchive it anytime. / Archive · Cancel |
| J6 | Rule | Every project needs at least one Not started and one Done status. |
| J6 | Delete status | Delete {status}? / {n} tasks are in {status}. Move them to: / Delete and move · Cancel |
| J7 | Type help | Done statuses count as complete in My Tasks and progress. |
| J8 | Delete tag | Delete tag "{tag}"? / It will be removed from {n} tasks. / Delete · Cancel |
| J9 | Empty | No archived tasks / Archive done tasks to keep your project tidy. They wait here. |
| J10 | Empty / non-owner | No deleted tasks / Deleted tasks can be restored from here. · Only the project owner can restore tasks. |
| T2 | Placeholders | New task · Notes |
| T2 | Suggestion | Due {Today/Tomorrow/Fri} |
| T2 | Counter | {n} added |
| T2 | A11y labels | Add task · Open details · Project · Status · Due date · Priority · Tags |
| T3 | Rows | Due date · Priority · Tags · Assignees · Start date · Add · None |
| T3 | Placeholders | Add notes · Add subtask · Add item · Add details |
| T3 | Section headers | Subtasks · {n} of {m} / Checklist · {n} of {m} / Relations / History |
| T3 | Menu | Pin · Unpin · Copy task ID · Archive · Delete |
| T3 | Errors | A task needs a title. · Subtasks can go 3 levels deep. · Couldn't save your changes. · Copy my changes · Dismiss |
| T3 | Archived | This task is archived. Unarchive |
| T3 | Delete | Delete this task? / It will be removed for everyone. The owner can restore it from Deleted tasks. / Its {n} subtasks will be deleted too. / Delete · Cancel |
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
| P3 | Not asked | See who's on Karyavali / Karyavali checks your contacts' numbers to show who's here. Names stay on this phone. / Allow contacts · Add by phone number |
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
| T3 (M2) | Task-only | You can see this task because it's assigned to you. · {n} subtasks you can't see · A task you can't see · In another project |
| T3 (M2) | Unassign me | Unassign me · Unassign yourself? / You'll stop seeing this task. {creator} will be told. · You'll stay in the project. / Unassign · Cancel |
| T3 (M2) | Relations / attachments | Relations · Blocked by · Blocks · Relates to · + Add relation · Remove · Remove relation · Attachments · {n} · Show all ({n}) · Add · Take photo · Choose photos · Choose file · Set as cover · Remove cover · Share… · Cover |
| T3 (M2) | Attachment errors | {name} is over 10 MB. · Videos can't be attached. · Waiting to upload · Try again · Remove · Cancel upload · Delete {name}? / It will be removed for everyone. / Delete · Cancel |
| T3 (M2) | Activity / composer | Comments · History · No comments yet. · Show earlier comments ({n}) · Add a comment · Attach · Send · Save · Replying to {name} · Editing comment · {n} left · Sending · Waiting to send · Couldn't send. You no longer have access to this project. |
| T3 (M2) | Mentions | {name} can't see this task. / Add to project and send · Send anyway · {name} can't see this task, so they won't be notified. / Send anyway · Edit · {name} may not be able to see this task. · On this task |
| T3 (M2) | Changed while open | Copy my comment · Camera is off / Turn on the camera for Karyavali in Settings to take a photo. / Open Settings · Cancel |
| J3 / J5 / T7 (M2) | Members and Viewers | Only the owner can change project settings. · No tag called "{text}". Only the owner can add tags. |
| T3 (M2) | Comment | Reply · Copy text · Edit · Delete · Edited · Show {n} earlier replies · This comment was deleted. · Reactions · Delete this comment? / It will be removed from Comments for everyone. History keeps a copy of the text. / Delete · Cancel |
| T3 (M2) | Lost access | This task isn't available / It was removed or you no longer have access. / Go back |
| T10 (M2) | Picker | People · Done · Add · Search names or numbers · You · In this project · On Karyavali · Not on Karyavali yet · Add by phone number · Add {number} · No one matches "{q}" · Also add to project · {name} will see all tasks in {project}. · {n} people will see all tasks in {project}. · Member · Viewer · Both see every task in {project}. Members can add and change tasks. Viewers can only look. · Priming card: P3 "Not asked" strings · Up to 10 people can be assigned. · Discard changes? / Discard · Keep editing |
| T11 (M2) | Share | Share on WhatsApp · Send to · Send without choosing a person · Copy message · Copied · Send to {n} people · Send to {name} · Choose someone · Choose a chat on WhatsApp · Share… · Show full message · Not on Karyavali yet · Gets the install link · Next: {name} · Open WhatsApp · Skip · {n} of {m} sent · Shared with {names} |
| T11 (M2) | Last message line | Open in Karyavali: {appLink} · Get Karyavali and sign in with this number to see it: {appLink} |
| T12 (M2) | Add relation | Add relation · Blocked by · Blocks · Relates to · This task can't be done until the one you pick is done. · The task you pick can't be done until this one is done. · Connected, with no order. · Search tasks or IDs · Recent · In this project · This task · Already related · {ID} already waits for this task · No tasks match "{q}" |
| T13 (M2) | Alert | Complete while blocked? / {task} is blocked by {blocker} ({ID}, {status}). · {task} is blocked by {n} open tasks: {list}. · {task} is blocked by a task you can't see. / Complete anyway · Cancel |
| T14 (M2) | Viewer | {n} of {m} · Share… · Save to Photos · Save to device · Set as cover · Remove cover · Delete · In a comment · No app on this phone can open this file. · Connect to the internet to open this file. · Photos access is off / Turn on Photos access for Karyavali in Settings to save. / Open Settings · Cancel |
| J12 (M2) | Members | Members · Add people · Owner · Member · Viewer · Pending · Assigned to tasks only · {n} tasks · Transfer ownership… · Leave project · History · Show all · Send invite · Add as Member · Add as Viewer · Show their tasks · Remove from project… · Add people to share this project. |
| J12 (M2) | Footer | Members can add and change tasks. Viewers can only look. Anyone assigned a task can work on that task. |
| J12 (M2) | Remove | Remove {name} from {project}? / {name} stays assigned to {n} tasks and can still see those. · {name} won't see its tasks anymore. / Remove · Remove and unassign · Cancel |
| J12 (M2) | Leave | Leave {project}? / You'll stop seeing its tasks, except ones assigned to you. / Leave · Cancel · Choose a new owner first / {project} needs an owner. Transfer ownership, then leave. / Transfer ownership… · Cancel · You're the only member / You can archive {project} instead. / Archive project · Cancel |
| J12 (M2) | Transfer | Choose the new owner · Make {name} the owner? / {name} will manage members and settings. You'll become a Member. / Make owner · Cancel · Connect to the internet to transfer ownership. |
| J12 (M2) | Errors | Couldn't save this change. · Try again |
| J5 (M2) | People | Members ({n}) · Default completion · Applies to new tasks. Each task can change it. |
| J4 / J3 / T1 (M2) | Filters | People · Assignee · Creator · Mine · Blocked only · Save filter… · Save current view… · Filter… · Saved filters · Waiting on others · {n} |
| Save filter (M2) | Dialog | Save filter · Name · Save · Cancel · You already have a filter called "{name}". · Rename · Update with current filters · Delete "{name}"? |
| P7 (M2) | Notifications | Notifications · Push notifications · Assignments / When someone assigns you a task or adds you to a project · Mentions and replies / When someone @mentions you or replies to your comment · Comments / New comments on tasks you're assigned to, created or commented on · Status changes / When tasks you're assigned to, created or commented on move to another status · Due date reminders · Reminders · Remind me · At due time · 1 hour before · 1 day before · More settings · Everything still shows up in your Inbox. |
| P7 (M2) | Footnote / card | Tasks without a time are reminded at 9:00 on the due date (the day before with "1 day before"). · Get notified / Hear about assignments, mentions and replies. / Turn on notifications · Notifications are off / Turn them on in Settings to hear about assignments and mentions. / Open Settings |
| P8 (M2) | Progress / result | {n} of {m} · Moving {n} tasks… · Moved {n} tasks to {name}'s new number. · Will finish when you're online. · Couldn't move the tasks. Try again. |
| Welcome card (M2) | Dormant first sign-in | {name} shared work with you · {n} people shared work with you · {name} added you to {project} · {name} assigned you {task} · {name} mentioned you on {task} · and {n} more in your Inbox · Open Inbox · Got it |
| Invite (M2) | Share sheet texts | See the 12.13 table (project, task, general) |
| X1 (M2) | Empty body | Find tasks and projects, including tasks shared with you. |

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

**Inbox and push sentences.** Recipients follow decision #7. The "#7 set" is the task's assignees, its creator, people @mentioned in the comment, and people who have commented on the task (the source task's people for Linked tasks arrive in M3). Rules for every row: the actor never gets their own event; people who can't see the task get nothing; dormant people get the Inbox item only (no device); one push per person per event, the strongest reason wins (mention > reply > assignment > comment > status).

| Event | Recipients | Push title | Push body | Inbox sentence | P7 switch |
|---|---|---|---|---|---|
| Assigned | The person assigned | {actor} assigned you a task | {task} · {project} · Due {date} | **{actor}** assigned you **{task}** | Assignments |
| Unassigned | The person removed | — | — | **{actor}** unassigned you from **{task}** | Inbox only |
| Assignee unassigned themselves | The task's creator | — | — | **{name}** unassigned themselves from **{task}** | Inbox only |
| Mentioned | Each person @mentioned who can see the task | {actor} mentioned you | {task}: "{excerpt}" | **{actor}** mentioned you on **{task}** + excerpt | Mentions and replies |
| Reply | Author of the comment replied to | {actor} replied to you | {task}: "{excerpt}" | **{actor}** replied to your comment on **{task}** + excerpt | Mentions and replies |
| Comment | #7 set | {actor} commented on {task} | "{excerpt}" | **{actor}** commented on **{task}** + excerpt | Comments |
| Status moved | #7 set | {actor} moved {task} to {status} | {project} | **{actor}** moved **{task}** to **{status}** | Status changes |
| Completed (Done type) | #7 set | {actor} completed {task} | {project} | **{actor}** completed **{task}** | Status changes |
| Added to project | The person added | {actor} added you to {project} | You're a {role}. {n} open tasks. | **{actor}** added you to **{project}** | Assignments |
| Role changed | The person | — | — | **{actor}** made you a {role} in **{project}** | Inbox only |
| Removed from project | The person | — | — | **{actor}** removed you from **{project}** | Inbox only |
| Member left | The Owner | — | — | **{name}** left **{project}** | Inbox only |
| Ownership transferred | The new owner | {actor} made you the owner of {project} | You now manage its members and settings. | **{actor}** made you the owner of **{project}** | Assignments |
| Dormant person joined | Everyone who assigned or added them while dormant | {name} joined Karyavali | They can now see {task}. · They joined {project}. | **{name}** joined Karyavali and can now see **{task}** · …and joined **{project}** | Assignments |
| Due reminder | Assignees (the creator when unassigned) whose part is not done, task not in a Done status | {task} is due today · {task} is due at {time} · {task} is due tomorrow | {project} | **{task}** is due today · …at {time} · …tomorrow | Due date reminders |
| Number changed (local) | You (written by the app) | — | — | **{name}**'s number changed. Review | Inbox only |

Never notified: reactions, relations, attachments added outside a comment, cover changes, part done or not done, completion mode changes, History-only edits (title, dates, priority, tags, notes, checklist).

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
| Screen readers | Every control has a label, role and state. Cards and rows are single elements with a composed label (9.1) and custom actions (Move to…, Complete, Pin, Open, Delete). Decorative icons hidden. Headings marked (`accessibilityRole="header"`) for screen titles and section headers so rotor/heading navigation works. |
| Reading order | Header → subtitle/offline line → filters/chips → content → floating "+" → tab bar. Board: status strip, then current column header, its cards, its "Add task", then next column. In T3: breadcrumb, title, status, properties, description, sections, activity, composer. |
| Announcements | Live-region announcements for: task added ("Task added"), moved ("Moved to Done"), completed, sync failed, OTP errors, filter results count change ("12 tasks"). Not for every keystroke. |
| Drag alternatives (2.5.7) | Every drag has a non-drag path: "Move to…" menu, status pill, custom actions; reorder within a column via "Move up / Move down" custom actions. |
| Focus | Visible focus ring (`--ring`, 2 pt, offset 2 pt) for keyboard and switch control users; focus not hidden behind sticky UI (2.4.11); after closing a sheet, focus returns to the control that opened it; after deleting a task, focus moves to the next item. |
| Authentication (3.3.8) | OTP field allows paste and system autofill; no puzzles; resend available. |
| Redundant entry (3.3.7) | "Change" on O4 returns with the number filled; quick add keeps chips across tasks. |
| Motion | Respect Reduce Motion (iOS) and "Remove animations" (Android): animations fall back per 14.3. Nothing auto-plays or loops. |
| Transparency | Respect Reduce Transparency: Liquid Glass surfaces become solid `--card`. |
| Increase Contrast / bold text | With iOS Increase Contrast, `--border` switches to `--input` value and muted text darkens one step (high-contrast token set in design-tokens.md). Bold Text honoured via system font. |
| Time limits | None, except OTP validity set by the service; the countdown is announced at start, not every second. |
| Haptics | Never the only feedback; every haptic pairs with a visual change. |
| Language | Strings support RTL layout mirroring even though localisation is OUT (i18n-ready). |
| Unread (M2) | Inbox unread = dot + semibold sentence + "Unread." at the start of the label. Tab badge count is part of the tab label |
| Progress ring (M2) | Never arcs alone: the "1 of 3 done" text sits next to it in T3 and in the meta row; the label says "Mark your part done. 1 of 3 done." with checkbox role and state. For someone who is not an assignee: "Complete for everyone. 1 of 3 done." (button role) |
| Layout at 200% (M2) | Inbox sentences and meta lines wrap with no line limit; facepiles show max 2 + "+n"; the per-person list stacks "Mark done" under the name; reaction chips wrap; the attachment grid drops to 2 columns; the composer grows to 3 lines before scrolling so the comment above stays visible; J12 roles move under the name; T12's type control becomes a radio list; banners stack their two buttons |
| Mentions (M2) | When the suggestion list opens, announce the count ("3 people"); each row is a button with name and subtitle; the list is reachable by swiping right from the field |
| Touch targets (M2) | Every M2 control meets 44 pt / 48 dp, including reaction chips, the "×" on composer attachment chips, the per-person "Mark done", the Assignees second line and the invite banner buttons. Every swipe action (Inbox read/unread, relation remove) is also in the long-press menu and the screen reader actions |
| Comments (M2) | Each comment is one element with actions (12.4.8). Mention tokens read as names. Your reaction is marked by a border and bold count, and "including you" in the label |
| New content (M2) | A comment you send is announced "Comment sent" (or "Waiting to send"). Comments arriving from others are announced politely only while the composer has focus, at most once per 10 s ("New comment from Amit"). The Inbox never announces arrivals |
| Images (M2) | Attachment tiles and the cover have labels ("Photo, added by Amit on 3 Dec"); file tiles read name, type and size. The viewer has next, previous and zoom actions, and its controls do not auto-hide with a screen reader on |
| Timing (M2) | Sheets that close by themselves (T11 "Shared with…", P8 result) stay open with a "Done" button while a screen reader is on (WCAG 2.2.1) |
| Composer (M2) | The composer is never covered by the keyboard and never hides the focused comment (2.4.11). The send button is 44 pt / 48 dp; its disabled state is announced ("Send, dimmed") |
| Pickers (M2) | People picker rows use checkbox role and state; dimmed rows say why ("No phone number"). The selected strip is a list with "Remove {name}" buttons |
| Non-dismissable sheet (M2) | P8 can always be left with "Decide later" (and Android back), so it never traps focus |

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
| Inbox row (M2) | "Unread. Karan assigned you Buy router. Home setup. 2 minutes ago." | Actions: Mark as read, Open project |
| Progress ring (M2) | "Mark your part done. 1 of 3 done." (not an assignee: "Complete for everyone. 1 of 3 done.") | Role checkbox, state unchecked (not an assignee: button) |
| Blocked badge in T3 (M2) | "Blocked by 1 open task" | Button; scrolls to Relations |
| Comment (M2) | "Amit, 2 hours ago. Can you check the router? Edited. Reactions: thumbs up 2, including you. 1 reply." | Actions: Reply, React, Copy text, Edit, Delete |
| Reaction chip (M2) | "Thumbs up, 2 people, including you" | Button; double-tap removes yours |
| People picker row (M2) | "Rajesh, not on Karyavali yet, not selected" | Role checkbox |
| Attachment tile (M2) | "Photo, added by Amit on 3 Dec" | Actions: Open, Share, Set as cover, Delete |
| Member row (M2) | "Amit, Member" | Hint "Double-tap for options" |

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
| E13 | A task-only assignee can't read `projects/{id}`, but T3 needs the project's name, key, colour, statuses and tags (status pill, tags row, breadcrumb, My Tasks grouping, Search chip) | A Function-maintained projection, e.g. `projectCards/{projectId}` `{name, key, color, avatar, columns, tags, accessIds}`, where `accessIds` = members + current task-only assignees. Rule: readable when `pid in accessIds` |
| E14 | Task-only view shows "SUBTASKS · 1 of 3" and "2 subtasks you can't see" without reading the hidden subtasks | Denormalise `subtaskCount` and `subtaskDoneCount` on the parent. Subtask queries by an assignee must add `assigneeIds array-contains pid` so rules allow them |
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
| E26 | Member events need a project-level History (J12, J13) | `projects/{id}/audit/{eventId}` written by `onMemberWrite` (types `member_added`, `member_role_changed`, `member_removed`, `member_left`, `owner_transferred`, `member_joined`, `default_completion_changed`). Adding via "Also add to project" also writes a task-level entry |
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
| E40 | Tags are project-doc fields that only the Owner can write (current rules) | So Members cannot create tags from T7 (12.15). If the owner wants Members to create tags, the rules need a narrow exception for adding to `tags`; flagged as a product question, not assumed |
| E41 | Rights changing while T3 is open (12.4.10) | T3 should derive its mode (member, viewer, task-only, none) from live listeners on the member doc and the task's `assigneeIds`, not once on mount |

---

## 19. Assumptions

Calls I made without asking, per the brief. Each is easy to reverse.

| # | Assumption |
|---|---|
| A1 | Default launch tab after sign-up is My Tasks; later launches reopen the last tab. |
| A2 | The Personal project is created automatically, named "Personal", owned by the user, renamable and archivable like any other. |
| A3 | Its key is `ME` (IDs read "ME-12"). |
| A4 | Pin uses a pin icon and the word "Pin" for projects and tasks (glossary K8 says pin/star; one word avoids confusion with priority). |
| A5 | Priority has four levels plus "None" (unset), default None. |
| A6 | Tapping the project title in J3 opens Project settings (same as ⋯ → Project settings), as in Messages/Notes folder headers. |
| A7 | Due dates are date-only by default; time is optional. |
| A8 | Quick add date suggestions are English only and applied only when the user taps the suggestion chip (no silent parsing). Treat as M1 stretch. |
| A9 | Concurrent edits to the same field: last write wins; History shows both. No conflict dialog in v1. |
| A10 | Archive is available on any task, not only done ones; archived tasks are read-only until unarchived. |
| A11 | Viewers cannot comment (read-only role), except on tasks assigned to them (A37). |
| A12 | Superseded by A24 (written before task-only access was accepted). |
| A13 | Deleted tasks have no permanent-delete action in the UI (retention is forever by decision). |
| A14 | Country default comes from device region, India as fallback. |
| A15 | Board columns default to To do / Doing / Done for new projects (data model). |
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
| A35 | Removing a member keeps their assignments (and so task-only access) unless the Owner picks "Remove and unassign". |
| A36 | Task-only assignees tick but don't add or delete checklist items, attach files only through comments, can Share, and can "Unassign me". |
| A37 | A Viewer who is assigned a task gets assignee rights on that task only. |
| A38 | Inbox grouping merges unread items per task per day; mentions and assignments never merge. Rows are never deleted. |
| A39 | Comments read oldest first (conversation); History stays newest first (M1). |
| A40 | Photos lose location metadata before upload; any file type except video can be attached; the cover is never set automatically. |
| A41 | Transfer ownership needs a connection; other member changes queue offline. |
| A42 | The Inbox tab ships with push in M2b; M2a keeps the three M1 tabs. |

---

## 20. Decisions I challenge

These are the decisions in `features/decisions-log.md` that I believe hurt the experience. This spec follows the decisions as logged; the alternatives are proposals for the owner.

| # | Decision | Problem | Proposed alternative |
|---|---|---|---|
| C1 | **#5 Assigning someone not yet a member auto-adds them as Member** | Assigning one task to "Plumber Rajesh" or "Dad" gives them every task in the project, including private ones. People will learn this only after it has happened. This is the most likely trust-breaking moment in the app. | Default to **task-only access**: an assignee who is not a member sees only that task (the security rules already allow read when `pid in assigneeIds`). Offer "Also add to project" as a toggle in the picker. If #5 stays, keep the disclosure line this spec adds in F2 step 5. |
| C2 | **#13 / K9 No undo for card moves** | On a phone, accidental drops, mistaken completion taps and wrong swipes are frequent. Reading History to find and manually reverse a move is a lot of work for a one-second mistake, and it makes people afraid of the board. | A 5-second **"Undo" snackbar/toast** after move, complete, archive and delete (not after field edits). Implemented as a compensating write, recorded in History as "undid", so the audit trail stays complete. Android Snackbar is the native pattern; iOS gets a small bottom toast. |
| C3 | **I3 OUT (no mute) with #7 automatic recipients** | Anyone who commented once gets every later comment and status push on that task, forever, with no way to stop it short of turning off all notifications. People will turn off push entirely, which also kills assignment alerts. | A single **"Mute this task"** item in the task ⋯ menu (and on the push's long-press action). Not a follow system, not notification schemes: one switch per task. |
| C4 | **#11 Audit entries use server time only** | A task completed on a flight at 7:00 shows "completed at 11:40" in History. Teammates will read it as fact. | Keep server time as the authoritative order, but store the client time as a hint and show "Done offline around 7:00, saved 11:40" when the gap exceeds 10 minutes. |
| C5 | **A5 Projects can be archived only, never deleted** | Test projects and mistakes stay forever in "Archived projects". With retention forever this list only grows. | Allow the owner to **delete a project** (soft delete, restorable for 30 days from Archived projects), or at least delete projects that never had another member. |


## Owner rulings on challenged decisions (2026-11-29)

| Challenge | Ruling |
|---|---|
| C1 task-only access for assignees | **Accepted**: assignees get task-only access; 'Also add to project' is an explicit option. Remove the picker warning line. |
| C2 Undo toast | Rejected: no undo. |
| C3 Mute this task | Rejected. |
| C4 phone-time hint | Rejected: server time only. |
| C5 delete project | Rejected: archive only. |
