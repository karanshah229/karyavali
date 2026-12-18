# Decisions log

Newest last. Format: `date · ID · decision · reason`.

2026-11-28 · setup · Docs live in `.ai/`; scope is governed by `features/jira-inventory.md`.
2026-11-28 · A1 · IN · Top-level container is called **Project**.
2026-11-28 · A3/A4 · A3 OUT, A4 IN · Single Task type; any task can have subtasks (nesting depth to settle). Tags for flavor.
2026-11-28 · L1/G6 · L1 IN, G6 IN · Unregistered contacts can be added/assigned; they see tasks on signup. Invite nudge needed.
2026-11-28 · K3 · OUT for v1 · Mobile only (React Native iOS+Android); use an RN port of shadcn.
2026-11-28 · B7/F12/L3 · IN · Multi-assignee. Completion mode is a **per-task setting** (e.g. any-one-completes vs everyone-completes, combined state). A project-level or global **default** applies; exact default and mode list still to settle.
2026-11-28 · J11/C9/C11 · IN · Cross-board: add another person's task to your project as a **linked mirror** (no clone). Status stays in sync; shows on your board. Mirror semantics (who can edit, what if source is deleted) still to design.
2026-11-28 · C2/C10 · IN · Blocked-by shows a Blocked badge; completing warns but can be overridden.
2026-11-28 · G2/G3/L4 · G2 IN, G3 OUT, L4 OUT · Project roles only (Owner/Member/Viewer). No per-assignee permission toggles.
2026-11-28 · D10/E1/E2 · D10 IN, E1 IN, E2 OUT · Custom columns per project, each mapped to a category (open / in progress / done); no transition rules.
2026-11-28 · B11/B17/B18/B19 · all IN · Start date, custom fields, attachments, checklists.
2026-11-28 · D3/D4/D7 · all IN · Table, Calendar and Swimlanes views alongside Kanban and List.
2026-11-28 · F4/F5/F9/F11 · all IN · Threaded replies, emoji reactions, presence, share-task link.
2026-11-28 · note · Every optional item in batch 2 was accepted, so v1 is large. Plan: keep all as IN but phase them into milestones once the review ends (M1 core, M2 collaboration, M3 extras such as custom fields, presence, swimlanes).
2026-11-28 · F6 · IN (upgraded) · Every task keeps a **complete audit trail**, as in Jira: each change records actor, timestamp, field, old and new value. Covers field edits, status moves, assignee and completion changes, links, checklist, attachments, comments (edit/delete included), and moves between projects. Append-only.
2026-11-28 · F6 · Audit trail is written by **Cloud Functions triggers** (tamper-proof). Consequence: Firebase Blaze plan required, also for anyone self-hosting.
2026-11-28 · I1/I4/I5/I7 · all IN · Push, in-app inbox, due-date reminders, daily digest.
2026-11-28 · H1/H2/H4/H5/H6/K8/E5 · all IN · Search, filters, saved filters, sort/group, global search, pin/star, archive done.
2026-11-28 · E6/L5/J1/J6/J7/G4 · all IN · Recurring tasks, automation rules, import/export, groups of people.
2026-11-28 · stated · Story points: disliked by the author (leaning OUT, B12, pending confirmation).
2026-11-28 · A2/A5/A6/A8/B1-B3/B5/B6/B8-B10 · IN · Short IDs, project archive, templates, avatar/colour/description, rich description, priority, tags, show creator, plus assumed basics (title, status, assignee, due date). A7 company/team-managed OUT.
2026-11-28 · B13 · IN · Time tracking (estimates and logged time) is wanted. Story-point-style estimation stays OUT (B12); how time tracking differs needs a design note.
2026-11-28 · B4/B12/B14/B15/B16 · OUT · Resolution, story points, components, versions, environment.
2026-11-28 · B20/C5 · IN · Cover image on card, clones link. C6/C7 OUT.
2026-11-28 · C3 · IN · Relates-to link. C4 duplicates, C8 web-URL links, C11 move task, C12 copy task left OUT (unticked); revisit if missed. Note: C9 mirrors cover cross-project sharing.
2026-11-28 · D8/D11/D13 · IN · Board quick filters, drag-and-drop, My Tasks across projects. D5/D6/D9/D12/D14/E4 OUT.
2026-11-28 · F2/F3 · IN · @mentions, edit/delete own comments. F7 followers and F10 internal comments OUT, so non-assignees are notified only via @mention or creator role.
2026-11-28 · L2 · IN · WhatsApp-style contact naming.
2026-11-28 · G9/L7/L8 · OUT (unticked) · Leave/remove/transfer ownership, number-change migration, private organising of assigned tasks. G9 flagged: without leave/remove, membership is incomplete; asked again.
2026-11-28 · I2/I3/I6/L6/J2/J3/J4/J5/J8/J9/J10/K7/K9 · OUT · Email, mute settings, custom reminders, WhatsApp reminders, webhooks/API, integrations, dashboards, reports, bulk edit, templates, forms, widgets, undo. Revisit post-v1.
2026-11-28 · G1/G5/K1/K2/E3 · IN (assumed) · Members, contacts directory, offline-first, dark/light theme, automation.
2026-11-28 · G9 · IN · Leave project, remove member, transfer ownership (reversed earlier OUT).
2026-11-28 · K4/K5/K6/H3 · OUT · Tablet layout, keyboard shortcuts, localisation, JQL.
2026-11-28 · milestone · Feature walkthrough COMPLETE. Next: glossary confirmation, v1 milestone phasing, data model.
2026-11-29 · #1 · Mirror status uses **category sync**: shows the source status label read-only; you place the mirror in any of your own columns; open / in progress / done category stays in sync.
2026-11-29 · #2/#3 · C11 Move and C12 Copy now IN. Copy creates a Clones link (C5). Moves are recorded in the audit trail.
2026-11-29 · #4 · F11 redefined: no guest link. **Share = WhatsApp** with a concise prefilled task summary (spec in features/whatsapp-share.md). Guest access G7 stays OUT, so the conflict is gone.
2026-11-29 · #5 · Assigning someone not yet a member **auto-adds them as Member**; for an unregistered contact it is pending and activates on signup.
2026-11-29 · #6 · Identity = internal user ID, phone number is an attribute. L7 now IN: on a contact number change, ask which tasks to move (reassign all mine vs keep history under old number).
2026-11-29 · #7 · Notification recipients for comment/status: assignees and creator, @mentioned people, people who have commented, and the people on a mirrored task's source. No follow button (F7 stays OUT).
2026-11-29 · #8 · B13 Time tracking = **log time spent only**; no estimate and no remaining time.
2026-11-29 · #9 · PROPOSED, unobjected: checklist = private to-dos inside one task, no assignee; subtask = its own task with its own assignee; per-person completion = same task, several people. UX must keep these distinct.
2026-11-29 · #10 · Assign and @mention pickers show phone contacts (registered or invitable) plus current project members, even if not in your contacts (shown by profile name).
2026-11-29 · #11 · Audit entries use **server time only**; offline edits appear at sync time. Device edit time is not stored.
2026-11-29 · #13 · Accepted: no undo for card moves; the audit trail shows what happened.
2026-11-29 · #14 · Presence uses **Realtime Database for presence only**; Firestore holds tasks and projects.
2026-11-29 · #15 · Blaze plan is an accepted requirement (Cloud Functions, SMS OTP). Document in README and add a cost estimate in architecture/. No lite mode.
2026-11-29 · #17 · All assumed-IN basics confirmed: title, status, assignee, due date, subtasks, Kanban, List, comments, members, contacts directory, live collaboration, offline-first, dark/light theme.
2026-11-29 · #12 · **Approved** v1 phasing M0 to M4 as in product/milestones.md. Conflict review complete; no open conflicts.
2026-11-29 · data model · Subtask depth: model allows unlimited, UI creates and shows up to 3 levels.
2026-11-29 · data model · Mirror: holder can only place it in their own columns and comment; title, status and fields change only in the source. Mirror comments are a separate thread on the mirror.
2026-11-29 · data model · Source deleted or holder loses source access: mirror is frozen as a greyed snapshot, removable by the holder.
2026-11-29 · data model · Default completion mode is "anyone completes" (project can override via defaultCompletionMode).
2026-11-29 · data model · Draft v0.1 written in architecture/data-model.md; awaiting review.
2026-11-29 · open 1 · Mirror privacy accepted: holder deliberately shares title, status and due date with their whole project; one-time warning shown.
2026-11-29 · open 2 · Search is on-device only over cached tasks.
2026-11-29 · open 3 · Offline-created tasks show a "pending" short ID until sync assigns the number.
2026-11-29 · open 4 · Retention: audit entries and deleted tasks kept forever (you chose this over the 30-day purge I suggested); purgeDeleted function removed.
2026-11-29 · open 6 · App name stays Karyavali. Licence: MIT.
2026-11-29 · glossary · CONFIRMED. View (not Board), Status for columns with types Not started / In progress / Done, History for the audit trail, Linked task for the mirror, Relations for blocked-by/relates-to/clones, People, Owner/Member/Viewer, "Not on Karyavali yet" for dormant people. Other terms accepted by default. See product/glossary.md.
2026-11-29 · #5 revised · UX challenge C1 accepted: assigning someone gives **task-only access** by default (they see and work on that task: status, own completion, comments, checklist). An "Also add to project" option adds them as Member. Replaces auto-add-as-Member.
2026-11-29 · UX C2-C5 · Rejected (kept): no undo (#13), no per-task mute, server time only (#11), projects archive-only (A5).
2026-11-29 · UX spec · Accepted the validator's IA changes (design/ux-spec.md): tabs My Tasks · Projects · Search (Inbox added in M2), auto-created Personal project, 4-screen onboarding, task detail as push screen, floating +, Move to… alternative to drag, data-model additions (responsibleIds, nullable priority, dueHasTime/startHasTime, personal_<pid> id, private manual contacts).
2026-11-30 · J11 · Tasks in archived projects are hidden from My Tasks and from Search's default scope (orchestrator call; consistent with archived projects being read-only and out of lists).
2026-12-05 · M2 plan · APPROVED by the owner (engineering/m2-plan.md). M2 ships as M2a (shared work) then M2b (reach).
2026-12-05 · B7/F12/L3 · Completion modes settled: "Anyone completes" (default) and "Everyone completes" only. Closes the open question on the mode list.
2026-12-05 · L1/G6 · Invite mechanism: the system share sheet with a prefilled message and app link, sent from the user's phone. No server-sent SMS. Closes the open question on invites.
2026-12-05 · B18/B20 · Attachments in Firebase Storage, rules mirror task access, 10 MB per file, images compressed on device, no video in v1.
2026-12-05 · I1/I4/I5 · Push via Firebase Cloud Messaging through React Native Firebase; device tokens at people/{pid}/devices.
2026-12-05 · owner · Standing instruction: do not wait for approvals or plans; build the entire app (M2-M4), then wait for owner testing.
2026-12-05 · A27 · Deleted comment text stays readable in History (F6 complete audit trail covers comment deletes); the delete alert says History keeps a record. Orchestrator call under the owner's standing instruction.
2026-12-05 · F3 moderation · Owners cannot delete other people's comments in v1; authors only.
2026-12-05 · {appLink} · Configurable constant in the app; until a domain exists it points to the GitHub repository's releases page. No invite tokens (access comes from the phone number).
2026-12-05 · A27 revised · Validator challenge accepted: History shows "deleted a comment" to everyone; the deleted text is visible only to its author. The server keeps the full text in an author-only/audit store, so F6 still holds. Replaces the earlier 2026-12-05 A27 entry.
2026-12-05 · E40 · Members may create tags (narrow rules exception on the project's tags only); renaming/deleting tags stays Owner-only.
2026-12-05 · C3 / moderation · Kept: no per-task mute (push collapse per task reduces noise), no owner deletion of others' comments in v1. Revisit if testers turn push off.
2026-12-05 · P7 lead time · Kept: one global "Remind me" lead time is not I6 custom reminders.
2026-12-05 · #7 mirrors (A49) · The person who added a Linked task receives the original's status changes; the original's people get nothing from the Linked task.
2026-12-05 · E55 presence · Stricter than a signed-in read: a Function mirrors each task's access list into Realtime Database (taskAccess/{taskId}/{pid}), and presence rules require the reader to be on it.
2026-12-05 · M3 spec validated · Challenges settled: (1) T3 menu item renamed "Show in another project…" (spec updated). (2) T18 privacy alert stays once per account; T15/T17 footnotes carry the disclosure. (3) Repeats copy the task's open subtasks (unchecked) — overrides A63's "subtasks not carried over". (4) Presence has no opt-out for now; add a P1 switch if testers object. (5) Table columns: show/hide only, fixed order — no reorder in J17 (overrides 12A.10 drag handles and "Move up/Move down"). (6) A Linked task keeps updating after its adder leaves the project, as long as the adder can still see the original (A46).
2026-12-05 · J6 · Import v1 = Jira "CSV (all fields)", generic CSV and Karyavali JSON. No Jira JSON (needs the REST API).
2026-12-05 · B17 / D12 · Custom fields never show on cards or rows (D12 stays OUT); they appear in T3, Table, filters, sort and grouping.
2026-12-05 · M4 spec validated · Challenges settled (override §12B where they differ): (1) Members get a read-only J20 Rules list (sentences only; Owner still the only editor). (2) "Archive the task" action only after When = "A task is completed", "All subtasks are done", or a move into a Done status. (3) Import rows with Archived = Yes become archived tasks. (4) Runaway guard pauses a rule at 100 runs in an hour (was 500). (5) J24 subtitle says "Notes written by others are included." (6) Opening a CSV from outside the app (share sheet / "Open in") deferred to after v1.
2026-12-09 · Prod · karyavali-prod set up for the owner and their close circle (owner approved, after the green device pass): Firestore asia-south1, RTDB asia-southeast1, Storage us-central1 (same as dev), 27 functions asia-south1, Identity Platform phone sign-in with SMS allowed to India only and no test numbers, its own PHONE_HMAC_SECRET. Same app id com.karyavali.app as dev; prod APKs are signed with a new upload key kept outside the repository (~/.karyavali), dev APKs with the debug key, so switching needs an uninstall. Distribution is a sideloaded APK. App Check is not enforced: Play Integrity rejects APKs that are not from Play, so it waits for a Play release (with per-IP sign-up quotas and the phone sign-up kill switch). The existing ₹1,000/month account-wide budget (alerts at 50/90/100%) covers prod.
2026-12-12 · Owner feedback round 1 · Decisions D1–D18 recorded in .ai/process/owner-feedback-2026-12-12.md. K6 Localisation moves from OUT to IN (en, hi, fr, de; app and server text). Status 'type' leaves the UI (Counts as done switch); tasks with no project go to the Personal project; five tabs with Search centre and Settings as a tab; personal WhatsApp templates with task > status > project > global precedence; Time spent days = 24 h.
2026-12-16 · K3 · **IN** (was OUT for v1) · Owner: build the web version from the same React Native code, so the owner files feedback as tasks in Karyavali and the assistant works through them in the web UI. API and MCP stay OUT for now (a later version). Approach, web differences and gates: `.ai/engineering/web.md`.
2026-12-16 · K3 contacts · Owner: the web shows contacts already synced, mobile browsers offer the contact picker where supported, adding by hand always exists. Built as: the phone saves names of contacts who are on Karyavali (no one else) to the owner's private area, behind a switch "Names on the web app" that is on when contacts are allowed from the new card and off for people who allowed contacts before. Changes the earlier rule "names never leave the phone"; PRIVACY.md and the permission text updated.
2026-12-16 · K3 links and push · Task links are https web addresses that open the Android app when installed; karyavali:// links keep working. Browsers are a third device platform (`web`) for push.
2026-12-18 · KD-1 / D18 revised · Owner: the intro slides don't help; removed, with "Replay intro". First-time setup replaces them: language (new sign-up), why contacts, why notifications. The system prompt opens only from the button on its slide; "Not now" and a refusal both move on. Permission slides come once per device while undecided (also after an update and for existing accounts), never for a permission already decided; no contacts slide on the web. After the notifications slide the automatic "Get notified?" cards wait a day (orchestrator call). Spec: design/ux-spec.md O6.
2026-12-18 · KD-2 · Project row of a task: always opens for people who can move the task, also when Personal is their only project. The move sheet lists the task's own project first, checked ("This task is here now"), then the others or "No other projects". In a new task the Project menu keeps D7's "No project" with the line "Kept in Personal", and the task is not written while that menu is open, so the menu cannot vanish and the choice is where the task is created. Before the server has made Personal, New task says so instead of showing a blank screen.
2026-12-18 · KD-2 archived Personal · Personal stays archivable (A2). New task in an archived project (Personal from My Tasks) shows a notice with Unarchive instead of losing the task in silence; unarchiving saves the typed title. Leaving without it shows a toast that the title was not saved.
2026-12-18 · KD-11 notes format · Notes stay markdown text, not a rich-text editor: stored as plain text, written with the formatting bar or by hand, shown formatted when editing ends (same data, no migration). Now supported, as in GitHub-flavoured markdown: headings H1–H4 (bar: Heading → H1…H4; ##### and deeper show as H4), strikethrough ~~ ~~, inline code and ``` code blocks, > quotes, lists nested up to 3 levels, [text](url) links (web and mail addresses only), --- rules, and task items - [ ] / - [x] shown but not ticked in the notes (the task's Checklist stays the list to tick). Not supported, shown as typed: tables (a pasted table becomes GitHub pipe text, ready if tables are added later), images inside notes (pictures are attachments, KD-8), HTML, footnotes. Web: the notes box grows with the text (taller on wide windows), Ctrl/Cmd+Enter = Done, and Ctrl/Cmd+Z undoes typing and the bar's changes (React's controlled textarea broke the browser's undo; the box now keeps its own text). K9 Undo (of actions) stays OUT.
2026-12-18 · KD-8 paste into notes · A pasted image (or file) with no text next to it becomes an attachment of the task through the normal path (re-encoding, 10 MB limit, upload queue, History line); nothing goes into the text, and "Added to Attachments" shows under the box. Copies that carry text and a picture of it (Word, Excel) paste as text. Pasted formatted text (web pages, Google Docs, Word) becomes the notes' markdown; plain text pastes as before. Phones: React Native's text box has no paste event or keyboard image insertion, so the bar shows "Paste image" while the clipboard holds an image; Gboard's image insertion and rich-text paste on phones would need a native text-box module (later, if asked). Not in a new task before it is written (it has no attachments yet).
