# Karyavali UX spec — validated IA, flows and M0/M1 screens

Status: **v1.0, validated 2026-11-29** by the UX validator. Replaces `design/ia-proposal.md` as the design source of truth. Visual tokens live in [design-tokens.md](design-tokens.md).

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
12. M2 screens needed by the flows (outline)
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
```

Solid lines are M0/M1. Dotted lines arrive in M2 or later.

### Tab bar by milestone

| Milestone | Tabs (leading to trailing) | Notes |
|---|---|---|
| M0 | My Tasks · Projects · Search | All three show empty states; the shell exists so M1 slots in. |
| M1 | My Tasks · Projects · Search | Full function. |
| M2 | My Tasks · Projects · Inbox · Search | Inbox inserted third. Search stays trailing (iOS 26 places the search tab apart at the trailing edge), so My Tasks and Projects keep their positions. |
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
| T10 | People picker | Choose assignees, mention targets, members | Assignees row; Members; @ in composer | Sheet (large) | M2 |
| T11 | Share on WhatsApp | Pick recipients, preview, send | Task detail Share button | Sheet (medium) | M2 |
| T12 | Add relation | Blocked by, blocks, relates to | Task detail "Add details" | Sheet (large, search) | M2 |
| T13 | Complete while blocked | Warn and override | Completing a blocked task | Alert (iOS) / dialog (Android) | M2 |
| J12 | Members | Roles, remove, leave, transfer ownership | Facepile; J5 | Push | M2 |
| P7 | Notifications | Push toggles, reminder lead time | P1 | Push | M2 |
| P8 | Number changed | Choose what happens to old-number tasks | Contacts refresh detects change; Inbox item | Sheet (medium, not swipe-dismissable) | M2 |
| — | Saved filters | Save and reuse filters | J4 "Save filter"; My Tasks filter menu | Inline in menus | M2 |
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
2. **T10 People picker** opens. If contacts access was never asked, a priming card sits at the top of the list: "See your contacts here" / "Karyavali checks their numbers to show who's here. Names stay on this phone." / "Allow contacts". Project members and "Add by phone number" are listed below it, so the picker works either way.
3. Type "Raj". Results: "Plumber Rajesh" with a dashed avatar ring and the subtitle "Not on Karyavali yet". If the contact has two numbers, two rows: "Plumber Rajesh (Mobile)", "Plumber Rajesh (Work)".
4. Tap the row. A check appears and a chip "Rajesh" joins the selected strip at the top.
5. The first time you assign someone who is not a member of this project, a footnote appears above the Done button: "Rajesh will be added to Home setup as a Member and will see its tasks." (decision #5; see challenge C1).
6. Tap "Done". The Assignees row shows Rajesh with the dashed ring.
7. An inline banner appears under the Assignees row: "Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know." Buttons: "Send on WhatsApp" and "Not now". "Send on WhatsApp" runs F5 with only Rajesh ticked; the message includes the install link. "Not now" hides the banner for this person on this task.
8. History records "You assigned Rajesh" and "Rajesh was added to the project (joins when they sign up)".
9. When Rajesh signs up, the dashed ring becomes a normal avatar everywhere. The creator gets an Inbox item: "Rajesh joined Karyavali and can now see Buy router."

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
- **Offline:** identical; the move is saved on the phone.

### F4. Open a task, comment with an @mention, read History (M2)

1. **T1 My Tasks** → tap "Buy router". **T3** pushes; tab bar slides away.
2. Below the details, a segmented control: "Comments · History". Comments is selected when the task has comments or other people; History otherwise. The composer is pinned at the bottom whenever Comments is selected.
3. Tap the composer ("Add a comment"). Keyboard rises; the composer rides on it.
4. Type "@am". A suggestion list appears above the composer: project members first, then contacts (decision #10). Each row: avatar, name, and "Not on Karyavali yet" where true.
5. Tap "Amit". The text becomes a token "@Amit" (primary colour, deleted as one unit by backspace).
6. If Amit is not a project member: before sending, an inline line above the composer: "Amit isn't in this project. Add them so they can see this?" with "Add and send" and "Send without adding". (Assumption A12.)
7. Tap send (arrow button, enabled when text is not empty). The comment appears at once with a small clock "Sending"; it turns to a timestamp on sync. Amit gets a push "Karan mentioned you" and an Inbox item.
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

1. Push arrives: title "Karan assigned you a task", body "Buy router · Home setup · Due Fri".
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
   - Question: "What should happen to tasks you assigned to the old number?"
   - Option card 1, selected by default: **"Keep as is"** / "Past tasks stay with the old number. New tasks use the new number."
   - Option card 2: **"Move my tasks to the new number"** / "4 open and 9 done tasks you created will move to the new number." (counts computed on device from cache)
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

## 12. M2 screens needed by the flows (outline)

Full specs come with M2. These outlines fix the structure so M1 leaves room for them.

| Screen | Structure |
|---|---|
| I1 Inbox | Large title "Inbox", trailing menu "Mark all as read", filter segmented "All · Mentions". Day-grouped rows: unread dot (plus bold text, not colour alone), actor avatar, sentence ("**Karan** assigned you **Buy router**"), project + relative time. Several events on one task collapse: "**Amit** and 2 others commented on **Buy router**". Swipe leading: "Read"/"Unread". Empty: "You're all caught up" / "Assignments, mentions and comments on your tasks show up here." |
| T10 People picker | Large sheet. Title "People" (glossary). Search field. Selected chips strip. Sections: "You", "In this project", "On Karyavali", "Not on Karyavali yet", then "Add by phone number" row. Contacts priming card when not asked. Index scrubber on iOS. "Done" applies. |
| T11 Share on WhatsApp | See F5. |
| T12 Add relation | Large sheet. Segmented "Blocked by · Blocks · Relates to". Search field over tasks you can see (all projects). Rows with status icon. Tap adds and closes. |
| T13 Complete while blocked | See F3. |
| J12 Members | List: person rows with role trailing ("Owner", "Member", "Viewer", "Pending" for not on Karyavali yet). Tap → role menu, "Remove from project". Own row: "Leave project". Owner: "Transfer ownership…". "Add people" → T10. |
| P7 Notifications | Toggles: "Assigned to me", "Mentions", "Comments on my tasks", "Status changes on my tasks", "Due date reminders" (+ "Remind me" lead time: "At due time", "1 hour before", "1 day before"), "Daily summary" (M3) with time. |
| P8 Number changed | See F9. |

---

## 13. Where M2–M4 features will live

Rule: a feature appears only in the milestone that ships it. No disabled "coming soon" controls, no empty sections. Each feature extends a place that already exists.

| Feature | Milestone | Entry point | What appears |
|---|---|---|---|
| Members and roles | M2 | Project ⋯ → "Members"; facepile in the nav bar once 2+ members; J5 People section | J12 |
| Invite / dormant assignee | M2 | People picker; inline banner on task | F2 |
| Multi-assignee and completion mode | M2 | Assignees row in T3; J5 default | Second line under Assignees; "Mark my part done" button replaces the circle's meaning in "Everyone completes" (circle shows a progress ring "1 of 2") |
| Comments, mentions, threads, reactions | M2 | T3 activity becomes "Comments · History" | Composer, long-press menu |
| Relations, Blocked badge | M2 | T3 "Add details" → "Relation"; card meta row | T12, badge, T13 |
| Attachments, cover | M2 | "Add details" → "Attachment"; composer paperclip; attachment menu "Set as cover" | Thumbnail grid; card cover |
| Push, Inbox, reminders | M2 | Inbox tab; P7 | I1 |
| Share on WhatsApp | M2 | T3 nav bar "Share" | T11 |
| Number change prompt | M2 | Automatic on contacts refresh; Inbox item | P8 |
| Saved filters | M2 | J4 "Save filter…"; My Tasks view menu and J3 "Filter" chip list saved filters | Named chips at the start of the chips row |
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
| Pinch | — | Not used |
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
- Confirmation alerts only for: delete, archive project, sign out, delete status/tag, change project key, complete while blocked.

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

### 16.3 History sentences (M1 set; M2 adds comment and people events)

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
| E12 | Undo (if challenge C2 accepted) | Compensating write with `meta.undoOf: eventId`; History shows "undid". |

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
| A11 | Viewers cannot comment (read-only role). |
| A12 | @mentioning a non-member offers "Add and send" or "Send without adding"; without adding, the person is notified only if they can already see the task. |
| A13 | Deleted tasks have no permanent-delete action in the UI (retention is forever by decision). |
| A14 | Country default comes from device region, India as fallback. |
| A15 | Board columns default to To do / Doing / Done for new projects (data model). |
| A16 | Content icons use Lucide; tab bar icons use SF Symbols on iOS and Material Symbols on Android. |
| A17 | Statuses: minimum one Not started and one Done per project. |
| A18 | Project keys are unique among the projects you own, 2–5 characters, A–Z and 0–9, starting with a letter. |
| A19 | Inbox replaces nothing in M1; notification permission is never asked in M0/M1. |
| A20 | Recently-used tags and projects are not shown as suggestions in M1 (keeps quick add predictable). |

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
