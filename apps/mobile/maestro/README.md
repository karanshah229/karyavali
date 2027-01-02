# Maestro E2E, screenshots and device accessibility

Everything runs from `apps/mobile/`. Three commands (quality gates in `.ai/engineering/m0-plan.md`):

| Command | What it does |
|---|---|
| `npm run e2e` | Maestro flows in `maestro/flows/` (tagged), artifacts in `maestro/artifacts/e2e-*` |
| `npm run screenshots` | Screen tour in light, dark and 200% font; pixel-diff against `maestro/screenshots/baseline/<device>/` |
| `npm run screenshots:approve` | Copies `current/` → `baseline/` (then commit the baseline) |
| `npm run a11y:android` | Screen tour at font scale 1.0 and 2.0; uiautomator checks; report in `maestro/artifacts/a11y-*` |

Each takes a target:

| Option | Target |
|---|---|
| (none) | The only attached physical phone. Takes the shared phone lock first |
| `--emulator` | The `karyavali_e2e` emulator: created if missing, booted headless on port 5580 (`emulator-5580`). No lock |
| `--device <serial>` | A specific device (`ANDROID_SERIAL` works too) |
| `--apk <path>` | Install this APK first (`../../scripts/android-install.mjs`, answers Play Protect "Don't send") |
| `--no-lock-wait` | Fail at once if another project holds the phone lock, instead of waiting |

Examples:

```bash
npm run e2e -- --emulator --apk android/app/build/outputs/apk/release/app-release.apk
npm run e2e -- --emulator --include-tags people
npm run e2e -- --emulator maestro/flows/onboarding-new-user.yaml
npm run e2e -- --device 32231JEGR12038 --dark          # whole suite under system dark mode
npm run screenshots -- --emulator
npm run screenshots -- --compare-only --threshold 0.1 --max-diff 0.002
npm run a11y:android -- --emulator
npm run a11y:android -- --from maestro/artifacts/a11y-2026-11-29-13-00-00   # re-check saved dumps
KV_TOUR_STEPS=delete-account,delete-account-confirm npm run screenshots   # only these tour steps (steps that start from any screen)
```

All three scripts always restore the device's font scale and dark mode, force-stop the app, and
leave the phone awake on the home screen. On a physical phone they hold the lock for the whole run.
They stop when the installed app is not a dev build (`karyavali-dev`): the live app has the same package name.

## Requirements

- Maestro CLI 2.12+ in `%USERPROFILE%\.maestro\bin` (or `MAESTRO_BIN`).
- Java 17+: `MAESTRO_JAVA_HOME`, else `JAVA_HOME`, else the known local Zulu 17. The scripts pass it
  to Maestro per command and start Maestro without a shell (Windows-safe `-e` values). Nothing
  global is changed.
- Android SDK: `ANDROID_HOME` / `ANDROID_SDK_ROOT`, else `%LOCALAPPDATA%\Android\Sdk`.
- A release APK with the `com.karyavali.app` id, built for `arm64-v8a` (phone) and `x86_64`
  (emulator): `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64` (see
  `apps/mobile/README.md`).
- `pngjs` (present in `node_modules`); `pixelmatch` is used when installed (adds anti-aliasing
  detection), otherwise the same YIQ colour rule is built in.

## Test users (dev project only)

Firebase phone-auth test numbers on `karyavali-dev` (no SMS; the codes are dev-only test codes).

| n | Default number | Role |
|---|---|---|
| 1 | +91 90000 00001 | Main user: onboarding, profile, appearance, people |
| 2 | +91 90000 00002 | Second user (the emulator in two-user runs); "On Karyavali" contact |
| 3 | +91 90000 00003 | Spare in Maestro; owns the Play store demo projects ("Moving house", "Family trip") that `scripts/store-graphics.mjs --capture` signs in to on the web |
| 4 | +91 90000 00004 | Screenshot and accessibility tour |
| 5 | +91 90000 00005 | Never signs in: the "Not on Karyavali yet" contact. Do not use it to sign in |
| 6 | +91 90000 00006 | Throwaway (KD-36): `delete-account.yaml` signs it up and deletes the account; it holds nothing worth keeping |

Environment variables (all optional): `KV_COUNTRY_CODE` (91), `KV_PHONE_<n>` (national digits),
`KV_CODE_<n>` or `KV_CODE` (123456), `KV_NAME_<n>`. The runner turns them into Maestro variables
`PHONE_n`, `E164_n`, `SHOWN_n` (regex for the number as Profile shows it), `CODE_n`, `NAME_n` and
`CONTACTS_PERMISSION` (allow).

Flows have no `env:` defaults on purpose: in Maestro 2.12 a flow's own `env:` overrides `-e`, so
values come only from the runner. To run a flow with plain `maestro test`, pass them yourself,
e.g. `-e PHONE_1=9000000001 -e CODE_1=123456 -e NAME_1="Asha E2E" -e SHOWN_1=".*0[ -]?0[ -]?0[ -]?0[ -]?1$" -e CONTACTS_PERMISSION=allow`.

### Cleaning up test clutter (dev only)

Flows archive their project at the end, but a run that fails first leaves it behind, and archived
ones still count. `scripts/e2e-cleanup.mjs` (repo root) lists, and with `--delete` deletes, only
projects that are not Personal, whose owner and members are all test users 1-4, whose name is
"<prefix a flow types before ${RUN}> <run id>", and that were last updated over 3 hours ago
(`--min-age-hours`). It also removes the test users' inbox rows, pins and saved filters for those
projects. It refuses any project but `karyavali-dev` and is a dry run by default:

```sh
node scripts/e2e-cleanup.mjs --project karyavali-dev            # list what would go
node scripts/e2e-cleanup.mjs --project karyavali-dev --delete   # delete it
node --test scripts/e2e-cleanup.test.mjs                       # selection rules (no Firebase)
```

It needs Application Default Credentials for karyavali-dev (`gcloud auth application-default
login`) and firebase-admin from `functions/node_modules`.

## Flows and tags

| Flow | Tags | Covers |
|---|---|---|
| `onboarding-new-user.yaml` | onboarding, smoke | Cleared app → Welcome → Phone (Send code disabled until valid) → Code → Your profile (name, photo skipped; Done disabled until a name) → First-time setup (language; contacts slide, system dialog "Don't allow"; notifications slide, "Not now") → My Tasks; Personal project in Projects. Later runs pass through the returning-user path |
| `sign-out-and-in.yaml` | auth, smoke | Sign out alert (Cancel, copy), sign out → Welcome, sign in again → same name and number, no profile step |
| `delete-account.yaml` | account | KD-36 as user 6: Settings › Delete account shows the plan (Personal under "Deleted"), Continue disabled until the word is typed, delete → Welcome; signing in again starts a new account ("Your profile" step, empty Projects but a new Personal); deletes it again to leave nothing behind |
| `profile-edit-name.yaml` | profile | Edit profile: Save disabled until changed / when empty, save a new name, restore it |
| `appearance-dark.yaml` | profile, appearance | Dark applies, stays after restart, back to System. Needs the options to expose `checked` |
| `people-permission-denied.yaml` | people | Contacts revoked; "Allow contacts" → system dialog "Don't allow" → "Contacts are off" with Add by phone number and Open Settings; the Add sheet opens |
| `people-manual-add.yaml` | people, two-user | User 2 signs in, user 1 adds user 2 (→ "On Karyavali") and user 5 (→ "Not on Karyavali yet"); reruns accept the duplicate message |

### M1 flows (tag `m1`)

Each M1 flow signs in as user 1, creates its own project named `<Name> <RUN>` with key
`<letter><RUNKEY>` (both from the runner, unique per run), and archives the project at the end, so
reruns never collide and the Projects list stays short.

| Flow | Tags | Covers |
|---|---|---|
| `m1-projects-quick-add.yaml` | m1, board | J2 create, empty board (To do / Doing / Done, "Add your first task"), T2 from "+" (sheet stays open, "2 added"), T2 from the Doing footer (status follows the column), strip counts, pin / unpin (Pinned section) |
| `m1-move-to.yaml` | m1, board | Hold a card → Change Status in the selection bar → Doing; Complete → Done (KD-57) |
| `m1-archive-delete.yaml` | m1, board | Archive → J9 Archived tasks → restore; Delete (confirm) → J10 Deleted tasks → restore |
| `m1-statuses-tags.yaml` | m1, settings | J6/J7 add "Review" (In progress), rename, move a task into it, delete with fallback to To do; J8 tag create / rename / delete |
| `m1-list-filter.yaml` | m1, board | List view, J4 priority filter, Reset, "High priority" chip, sort by Due date ("Sorted by" note, order) |
| `m1-task-detail.yaml` | m1, task | T3 rename, priority, due Tomorrow, new tag, checklist add + check, subtask add + drill in, History sentences (§16.3), archive from the menu (pops back, card leaves the board) |
| `m1-my-tasks.yaml` | m1, task | T1 sections Overdue / Today / Upcoming / No due date (yesterday picked in the system date picker), New task (T3 draft, D7/D8) from the My Tasks "+" |
| `m1-search.yaml` | m1, task | X1 finds the task and the project; tapping opens T3 |
| `m1-double-tap.yaml` | m1, task | KD-43: double tap on the board "+" opens one New task and leaving it lands on the board; same for New project |

### M2a flows (tag `m2a`)

Same pattern as M1 (user 1, own project per run, archived at the end). They pick people through
the picker's search field (`subflows/m2a/pick-person.yaml`): scrolling the sheet can dismiss it.
User 1's "Ravi Contact" (user 2) and "Not Joined Contact" (user 5) come from `people-manual-add`.

| Flow | Tags | Covers |
|---|---|---|
| `m2a-comments.yaml` | m2a, comments | Comments tab, comment, reply ("Replying to You"), react from the long-press menu and toggle the chip off, edit ("Edited"), delete a comment with a reply (placeholder), History "commented / edited / deleted a comment" |
| `m2a-comments-pinned.yaml` | m2a, comments | KD-38: the composer pinned under the task (none on History); 12 comments, scroll back up the thread (composer still there), reply to "Note 2" from its menu with the keyboard up (the comment and Send on screen), the reply lands in its thread |
| `m2a-relations.yaml` | m2a, task | T12 "Blocked by" from Add details, Blocked badge, T13 "Complete while blocked?" Cancel then "Complete anyway", History, remove the relation from its menu |
| `m2a-complete-everyone.yaml` | m2a, task | You + Ravi Contact in "Everyone completes"; status pill → Done → "Complete for everyone?" (Cancel keeps it open, confirm → Done) |
| `m2a-assign-filter.yaml` | m2a, members | T10 Assign mode (You; a non-member with "Add as a Member" off), History "assigned", "Mine" chip appears and filters, J4 People filter |
| `kd41-default-assignee.yaml` | m2a, members | KD-41: J5 "Default assignee" menu (None checked, Whoever creates the task, You), a new task starts with "Assignees: You" and History "You assigned yourself", a subtask added to it starts with "Assignees: You" too; back to None, the next draft has no one |
| `kd94-approver.yaml` | m2a, members | KD-94: J5 "Approver" menu (Same as my account checked, then You), the task's row "You · from the project", No approver on the task and back, the approver finishes in one tap. Asking, Approve and Send back need two people (integration tests, and by hand in two browsers) |
| `kd104-approve.yaml` | m2b, members, two-user | KD-104 slice 4: user 1 adds Ravi Contact (user 2) as a Member, is the approver, and gives them two tasks; user 2 finishes both; user 1's Inbox has Approve and Send back in both rows: one is approved, the other sent back with a reason, and no task opens; user 2's Inbox has both answers and the task shows the reason. Makes its own data; needs the contact Ravi Contact, as the other two-user flows |
| `kd94-account-approver.yaml` | m2a, members | KD-94: P1 "Approver" set to You; a new project's menu has "Same as my account" checked and shows "From your account"; No approver there wins; a task says "You · from the project"; the account goes back to No approver |
| `kd87-photo-preview.yaml` | m2b, attachments | KD-87: puts `fixtures/located-photo.jpg` in the gallery (`addMedia`), takes it in the system photo picker, then the preview: crop by buttons, rotate, square, undo, redo, Back asks "Discard changes?", Add; the same preview from a comment, closed and added. Dragging, ten large photos, the camera and offline are for the Pixel by hand. The photo stays in the phone's gallery |
| `kd87-draw.yaml` | m2b, attachments | KD-87 slice 3: draws two lines with a finger, undo, then arrow, box, text and block by buttons, crop and rotate with the marks and back, Add, and the result opened from the task. Compare `kd87-draw-07-hide` with `kd87-draw-09-opened`. Dragging marks and handles, TalkBack and Hindi text are for the Pixel by hand |
| `kd87-voice.yaml` | m2b, attachments | KD-87 slice 4, needs 0.8.0: records the room for a few seconds, pause, go on, Home and back (paused, nothing lost), Back asks, listen, add to the task and play it there; a comment that is only a voice note; then the microphone refused. A real call, a Bluetooth headset, the sound itself, offline, TalkBack and five minutes are for the Pixel by hand |
| `kd91-photo.yaml` | m2b, attachments | KD-91: Add details → Needs a photo, the circle opens "Add a photo to finish", closing it writes nothing, the Owner's "Complete without a photo". The camera, the gallery, an upload that is slow, offline or interrupted, and a second person are for the Pixel by hand (the server part: `functions/test/integration/photo.test.ts`) |
| `kd68-my-tasks-board.yaml` | m2a, task | KD-68: My Tasks ⋯ → View has Board, List, Table and Calendar, no Swimlanes; Board has Personal, then the project; the Status on the cards; hold selects; "Add task" opens New task in the project of the column; the view is still Board after a restart. Ends on List |
| `kd68-my-tasks-table.yaml` | m2a, task | KD-68: My Tasks as a Table: each row read out with its project and Status; the Project header sorts up and down and the Sort sheet shows the same; ID switched on in Columns; hold selects and a tap ticks; view, sort and columns are still there after a restart. Ends on List with the columns and sort of the start. Changing a value in its cell is in `e2e:web` and by hand: screen readers and Maestro read a row as one element |
| `kd68-my-tasks-calendar.yaml` | m2a, task | KD-68: My Tasks as a Calendar: today's task read out with its project; no Sort button; holding a row opens its menu with "Change due date" and no "Select"; "Add task" on an empty day opens New task with that day; the view is still there after a restart. Ends on List. Dragging a row to a day is in `e2e:web` and by hand: Maestro can't hold and move in one touch |
| `kd101-default-project.yaml` | m2a, task | KD-101: Settings "Default project" is Personal; a new project picked there is where "+" in My Tasks starts, also after a restart and for the next draft; the task is in that project; archiving the project brings Personal back. Ends on Personal |
| `kd98-time-and-subtasks.yaml` | m2b, share | KD-98: the message of a task has its open subtasks; Settings "Show times as" → Date and time: Projects and History show it, also after a restart, a long press on a History entry shows the time passed (by the pictures). Ends on Time passed. Nothing is sent. Needs the KD-98 rules |
| `kd102-people-while-searching.yaml` | m2a, members | KD-102: in "Add people", with the keyboard up, both test contacts are visible at once; the role and "Add" come above the keyboard once someone is chosen. Nobody is added |

| Hybrid | Tags | Covers |
|---|---|---|
| `m2a-invite-share` | m2a, members, invite | T3 invite banner for a dormant assignee and J12 pending row → "Send invite" open the system share sheet; the hybrid checks the focused window is the chooser, saves `artifacts/m2a-share-sheets/*.png` and closes it with Back only (nothing is sent). The opening tap is an adb tap on our own button, so the focus guard never meets the sheet mid-run |
| `m2a-two-device` | m2a, two-device | `devices: 2`, run by `npm run e2e:pair` (skipped by `npm run e2e`): A = user 1 on the emulator, B = user 2 on the phone. Share via J12 → B sees it live; J5 default completion; Everyone completes with both parts (ring, "Waiting on others"); @mention comment, thread reply, reaction, edit, delete seen live; task-only access (every subtask, comment, status, Unassign me); Viewer read-only live; transfer ownership; Remove and unassign |

`npm run e2e:pair` (`scripts/e2e-pair.mjs`) boots the emulator, takes the phone lock for the whole
run, optionally installs `--apk` on both, streams `logcat-a.txt` / `logcat-b.txt` and restores both
devices. `KV_PAIR_FROM=<step file>` resumes the two-device hybrid part-way (debugging).

### M2b, M3 and M4 flows (tags `m2b`, `m3`, `m4`)

Same pattern as M1/M2a. First run on b5212f5 (2026-12-05); results and open app bugs in
`.ai/engineering/progress-log.md`.

| Flow | Tags | Covers |
|---|---|---|
| `m2b-saved-filters.yaml` | m2b, board | J4 High → "Save filter" dialog → saved chip; Reset; chip re-applies; long-press → Delete |
| `m2b-notification-settings.yaml` | m2b, profile | P7 switches checked state, kept after reopening; reminders off hides "Remind me"; lead menu |
| `m2b-nudge.yaml` | m2b, task, two-user | KD-39: user 1 adds Ravi Contact (user 2) as a Member; no Nudge without assignees; user 1 assigns themself, Ravi Contact and Not Joined Contact, ⋯ → Nudge ("Remind … to finish it") → alert "Nudged Ravi Contact" with the WhatsApp offer for the other ("Not now"); the item is then dimmed ("Nudged today…"); user 2's Inbox row "… nudged you: …" opens the task, and user 2 (a Member, not the creator) nudges it too the same day (user 1 and user 5, whom user 2 sees by masked number, not themself; then dimmed); user 1's Inbox gets user 2's nudge |
| `kd57-select.yaml` | m1, board | KD-57: hold a card selects it, a tap adds another, nothing opens; Change Status and Complete change both at once, Reopen brings them back; More with one ticked has Archive and Delete; Back stops selecting. Needs the KD-57 rules on karyavali-dev |
| `kd58-archive-delete-restore.yaml` | m1, board | KD-58: two tasks at once: Archive (asks; Cancel keeps the selection) → J9, hold and tap to select → Restore; Delete (asks) → J10 → Restore. Needs the KD-58 rules on karyavali-dev |
| `kd59-bulk-assign.yaml` | m1, board, members | KD-59: two tasks at once: Assign (nobody ticked, "People already assigned stay") to You, then Ravi Contact; Unassign Ravi ("On 2 of 2 tasks"); Unassign me (asks). Needs the KD-59 rules on karyavali-dev |
| `kd60-bulk-fields.yaml` | m1, board | KD-60: two tasks at once: due tomorrow, moved 7 days later, Priority High, a new tag, no date, Pin and Unpin. Needs the KD-60 rules on karyavali-dev |
| `kd77-see-subtasks.yaml` | m2a, task, two-user | KD-77: user 1 assigns a task with a subtask to Ravi Contact, who is not in the project; user 2 sees the subtask in the task (not in My Tasks), opens it ("Subtask of …"); KD-79: the project is in Projects ("Shared tasks · 2 open") and opens with those two tasks; unassigned, task and project are gone. Needs the KD-77 rules, index and functions on karyavali-dev |
| `kd77-edit-subtasks.yaml` | m2a, task, two-user | KD-77: user 2, assigned to the task but not in the project, changes the subtask's priority, assigns it to themself by name, adds a subtask and deletes the subtask from ⋯; user 1 no longer has it. Needs the KD-77 slice 2 rules and functions on karyavali-dev |
| `kd61-bulk-nudge.yaml` | m2b, board, two-user | KD-61: two tasks for Ravi Contact (user 2), ticked together: Nudge → "Nudged 1 person"; a third one with them the same day asks "Nudge about 1 of 3 tasks?"; user 2 has one Inbox row "… nudged you about 2 tasks in …" that opens the list of the two. Needs `nudgeTasks` on karyavali-dev |
| `kd62-bulk-move.yaml` | m3, board | KD-62: three tasks ticked together, More → Move to project → "Move 3 tasks to …?" → "Moved 3 tasks to …"; the Inbox row with the result opens the other project, where they are. Needs `startBulkJob`, `onBulkJobRun` and the `bulkJobs` rules on karyavali-dev |
| `kd63-bulk-copy-show.yaml` | m3, board | KD-63: two tasks ticked together, More → Make a copy → Project: the target → "Copy 2 tasks" → "Copied 2 tasks to …"; then More → Show in another project → the target → "Added 2 tasks to …" (the privacy alert does not show: nobody else is in it); the target has two tasks and two Linked tasks. Needs the KD-63 version of `startBulkJob`, `onBulkJobRun` and `onTaskWrite` on karyavali-dev |
| `kd64-bulk-export.yaml` | m4, board | KD-64: two of three tasks ticked together, More → Export → "2 tasks" → CSV → the file card with its name; closing it stops selecting. Uses one of the test user's 10 exports a day. Needs the KD-64 version of `exportData` on karyavali-dev |
| `kd89-bulk-share.yaml` | m2b, share | KD-89: three tasks ticked together, two for Ravi Contact, one of them also for Not Joined Contact, one for nobody: More → Share on WhatsApp → "Send to 2 people", "2 tasks", "1 task · Not on Karyavali yet", "1 task has nobody else assigned"; the Template row starts with "Simple list" and takes Detailed (KD-98); Cancel keeps the selection; one ticked task opens T11 with its templates. Nothing is sent. Needs WhatsApp on the device |
| `kd65-copy-subtasks.yaml` | m3, task | KD-65: four tasks added in a row keep their order (KD-84); a subtask on the first; ⋯ → Make a copy with Subtasks on → the copy stays, with its subtask and the relation to the original |
| `kd76-not-created-by-me.yaml` | m2a, task, two-user | KD-76: user 1 gives user 2 a task; user 2 adds one of their own and filters My Tasks by "Not created by me": only user 1's task shows. Resets the filter before and after |
| `kd90-filter-project-people.yaml` | m2a, task | KD-90: a task shared with Ravi in a new project and one in Personal; My Tasks filtered by project, then by person, and Search by assignee, show only the shared one. Resets the filters |
| `kd49-nudge-everyone.yaml` | m2b, project, two-user | KD-49: J3 ⋯ "Nudge everyone" dimmed with nothing to nudge; user 1 adds Ravi Contact as a Member and two tasks for him (one also for Not Joined Contact); the item says "Remind 1 person about their open tasks", the confirm "Nudge 1 person about 2 open tasks?" (Cancel sends nothing), Nudge → alert "Nudged 1 person" with the WhatsApp offer ("Not now"); the item and T3's Nudge are then dimmed; user 2 has ONE Inbox row "… nudged you about 2 tasks in …" that opens the project filtered to them |
| `m3-views.yaml` | m3, board | More ▾ → Table (rows, "2 tasks"), Calendar ("No due date · 1"), Swimlanes, back to Board |
| `m3-time-repeat.yaml` | m3, task | T20 30m from Add details (total, entry, T3 row); T21 from the Repeat row (KD-86), Every day; complete → "Next one: …" and a new open card |
| `m3-linked-move-copy.yaml` | m3, task | Two projects: Show in another project (T15/T18) → original to Doing → Linked card follows into Doing; Move to project (T19, new ID); Make a copy (T16, Clones relation) |
| `m3-groups.yaml` | m3, people | P3 → Groups → New (T10 group mode, name + Ravi Contact) → row "1 person" → P10 → Delete group |
| `m4-fields-rules.yaml` | m4, settings | J18/J19 Select field Room (Kitchen/Garden); J20/J21 rule When completed → Set Room Garden; T3 value; J4 FIELDS filter; completing runs the rule, History Automation tile |
| `m4-rules.yaml` | m4, settings | J20/J21 rule When completed → Set priority High (no fields needed); completing runs it; History Automation tile |
| `m4-templates.yaml` | m4, board | J2 → Template → J22 Trip → J23 preview → Use → Create → Ideas/Planning/Booked, starter tasks, Cost field |

| Hybrid | Tags | Covers |
|---|---|---|
| `m2b-attachments` | m2b, attachments | Emulator only. Pushes `fixtures/test-photo.png`, T3 → Add details → Attachment → Choose photos (adb tap) → system photo picker: taps the photo and the picker's Add → the preview's Add (KD-87) → upload, Set as cover, T14 viewer, Delete. The camera path is not driven |
| `m2b-share-export` | m2b, m4, share | T3 Share → T11 primary (adb tap): WhatsApp chat picker when installed, else the share sheet; J5 → Export project CSV → file row → Share… → share sheet. Both closed with Back only |
| `kd89-bulk-share` | m2b, share | Needs WhatsApp (else it checks nothing). The sheet of `kd89-bulk-share.yaml` → "Send to 2 people" (adb tap) → WhatsApp, closed with Back → "Next: …", "1 of 2 sent" → Skip → the selection is gone and History has the share |
| `m4-import` | m4, import | Emulator only. Pushes `fixtures/import-small.csv` to Download; P11 → Import → Choose a file (adb tap) → document picker: taps the file (Downloads root if needed) → wizard to the end → 3 tasks in the new project |
| `m2b-push-inbox-pair` | m2b, m3, two-device | `devices: 2` (`npm run e2e:pair -- --hybrid m2b-push-inbox-pair`). B in background; A shares a project and assigns "Ping" to B → push on B (`dumpsys notification`, our package) → tap it in the shade → T3 on the Inbox tab (no push within 120 s: fails at the end but goes on with `03b`, the Inbox row opened from the tab); A @mentions B → unread row, "Inbox, n unread", Mentions filter, Mark all as read; presence pill on both; B leaves → pill gone |

Shared helpers for windows outside the app: `maestro/hybrid/_lib/system-ui.mjs` (no `hybrid.mjs`,
so it is not loaded as a hybrid). Fixtures: `maestro/fixtures/`.

### Hybrid flows (`maestro/hybrid/<name>/`)

Some steps need adb, which Maestro cannot run: each hybrid is a `hybrid.mjs` that runs its own
Maestro steps and adb actions in between (`scripts/test-tools/hybrid.mjs`). `npm run e2e` runs them
after the flows when no flow files are named (filtered by `--include-tags` / `--exclude-tags`);
`--hybrid board-drag` (or `all`, `none`) picks them explicitly, and with no flow files runs only
hybrids.

| Hybrid | Tags | Covers |
|---|---|---|
| `board-drag` | m1, board | `adb shell input draganddrop` from a To do card into the peeking Doing column (long-press drag, F3) |
| `offline-sync` | m1, offline | Emulator only (skipped on the phone): `svc wifi/data disable`, create + move a task ("Pending"), network back on (always, also on failure), "Pending" clears, and after clearing app data and signing in again the task is still in Doing (F8) |
| `board-drag-feel` | m1, board, feel | Raw touch events (`input motionevent`): fast flick (reported only), drag cancelled mid-way (card stays, no ghost), hold at the right edge (board pages, card lands in a later column), hold at the left edge (pages back), app still in the foreground (catches crashes). Edge holds stop 40 px from the screen edge to stay out of the system back-gesture strip |
| `kd87-draw-12mp` | attachments, large-photo | KD-87 slice 3: makes a 12-megapixel photo, adds it with a block on it, reads the app's memory meanwhile and prints the size, time and PNG size the app logged (`[karyavali] marks`). Fails above 400 MB more than at the lowest reading. Sharpness and the pixels under the block: "Save to device" in the viewer, pull the file, `node scripts/marks-photo.mjs check` |

When a hybrid Maestro step fails, `failure.png` and `failure.xml` (uiautomator dump) are saved next to that step's output, taken at the moment of failure.

`maestro/flows/config.yaml` sets the order and `continueOnFailure`. Subflows:

| Subflow | Does |
|---|---|
| `subflows/as-user-<n>.yaml` | Opens the app signed in as test user n on My Tasks, signing out someone else first |
| `subflows/as-user.yaml` | The generic version (PHONE, SHOWN, CODE, NAME, CONTACTS_PERMISSION) |
| `subflows/sign-in.yaml` | Welcome → … → My Tasks, filling "Your profile" for a new number |
| `subflows/setup.yaml` | Goes past First-time setup (O6) with "Next" / "Not now"; no system prompt. Used by `sign-in` and `as-user` |
| `subflows/sign-out.yaml` | Profile → Sign out → confirm → Welcome |
| `subflows/open-profile.yaml` | Header avatar → Profile |
| `subflows/pick-country.yaml` | Country sheet → COUNTRY_NAME / COUNTRY_REGION |
| `subflows/m1/create-project.yaml` | Projects → New project → NAME, KEY → Create → project screen |
| `subflows/m1/quick-add.yaml`, `add-tasks.yaml`, `close-quick-add.yaml` | T2: type TITLE + Add (sheet stays open); two tasks from the project "+"; dismiss |
| `subflows/m1/card-select.yaml` | Hold a card by TITLE → selecting, with the bar (Complete, Change Status) |
| `subflows/m1/card-menu.yaml` | Hold a card by TITLE → bar → More (Open, Pin, Move up / down, Archive, Delete) |
| `subflows/m1/project-menu.yaml` | Project ⋯ → ITEM (a testID) |
| `subflows/m1/open-task.yaml`, `open-projects.yaml`, `archive-project.yaml` | Open T3 by title; Projects tab; archive the open project (cleanup) |

Dynamic testIDs (task, tag, status ids) are not known to a flow: cards and rows are found by their
unique title text, default statuses by their fixed ids (`todo`, `doing`, `done`), and a new status
by a regex that excludes those (`task-menu.status-(?!todo|doing|done).*`).

Selectors are the testIDs in `src/constants/test-ids.ts` (`<screen>.<element>`); native tabs are
tapped by label. E2E flows also call `takeScreenshot` at key points; those land in the run's
artifacts folder (`<run>/<time>/<flow>/takeScreenshot/*.png`), not in the baselines.

## Screenshots

The screen tour is `maestro/tour/steps/NN-<screen>.yaml`. Steps run one at a time (they continue
from each other), and after each the script takes `screencap` and a uiautomator dump: uiautomator
cannot dump while Maestro's driver is running, so one-flow-per-screen is what makes the dumps
possible. The tour uses test user 4 with cleared app data and revoked permissions every time, so
screens are deterministic. "Your profile" is only seen while user 4 is new; afterwards that step is
reported as skipped and its baseline as "missing" (not a failure).

M1 steps 14–27 continue the tour in the project "Tour board" (key TOURB; step 14 seeds three tasks, but the dev account currently holds only TOURB-1 "Water the plants", which is what the baselines show), created by
step 14 the first time user 4 runs it and reused afterwards: board, list, filters, quick add,
project settings, statuses, add-status sheet, tags, archived tasks, deleted tasks, new project,
task detail, search results, My Tasks with tasks. The List view is switched back to Board inside
the tour, because the view is remembered per project.

Step 253 (KD-86, `253-task-next-repeat`) sets "Water the plants" to repeat every day and completes it: "Next one appears
tomorrow". Step 26 stops the repeat and opens the task again. When the tour ends between them, do that by hand, or step 14
doesn't find the task in To do.

M2a steps 28–31 use the project "Tour shared" (key TOURS) with "Plan the trip" assigned to You and
one comment: J12 Members, T10 People picker (contacts off, so the priming card), T3 scrolled to
Assignees and Comments, (301, KD-38) a reply open in the pinned composer, T12 Add relation. The data is created once per dev account by
`subflows/m2a/tour-seed.yaml` (step 28 runs it when the project is missing); run
`npm run e2e -- --emulator maestro/tour/seed-m2a.yaml` once before a first M2a tour so that steps
05/06/27 (which list it) are the same on every run. T13 needs a relation and is not in the tour.

Step 271 (KD-77; it sorts between 27 and 28) opens "Book the hall", a subtask of "Plan the reunion" in
"Tour family" of user 1, which user 4 is assigned to without being in the project: open to edit, with the
link to the task above. Made once per dev account by `npm run e2e -- --emulator
maestro/tour/seed-kd77.yaml`; without it the step is skipped. Step 272 (KD-79) opens the project itself
from Projects, with those two tasks only. With that data, "Tour family" is also in the Projects list of
every later step.

M2b/M3/M4 steps 32–43 continue in "Tour shared" and the account screens: T20 Time spent, J14 Table,
J15 Calendar (day cells, month title and agenda masked: they follow today), J16 Swimlanes (the view is
put back to Board in step 36), J18 Fields, J20 Rules, J21 New rule, I1 Inbox, P7 Notifications, P11
Import and export, P9 Groups, J22 Templates. Attachments, the photo preview (KD-87), the viewer and push need data or another
app and are covered by the hybrids, not the tour.

Steps 39 and 391 to 393 (KD-104) show a filled Inbox: before step 39 the tour writes sample rows into
the Inbox of user 4 (`scripts/test-tools/inbox.mjs`) and deletes them at the end. That needs
Application Default Credentials for karyavali-dev and `npm ci` in `functions/`; without them the tour
says so and shows the rows that are there.

Steps 041–043 (KD-1; they sort between 04 and 05) are O6 First-time setup. The contacts and
notifications slides show on every run, because the app data is cleared; the language slide, like "Your
profile", only while user 4 is new. Step 54 is P14 Language, which has the same list of languages.

Steps 55–57 (F-4d ix) show P15 WhatsApp templates, P16 the Detailed built-in (preview with the
example task) and T11 for "Plan the trip" with the template list open. Step 561 (KD-30; it sorts
between 56 and 57) taps P15's floating "+" and shows the new template.

Steps 451–452 (KD-49; they sort between 45 and 46) show the J3 "Nudge everyone" confirm in
"Tour nudge" (key TOURN, "Call the plumber" assigned to user 2 as "Tour helper") and the "Remind on
WhatsApp" list in "Tour WhatsApp" (key TOURW, "Fix the tap" assigned to user 5 as "Tour newcomer",
so the item opens the list without sending). Both projects are made once per dev account by
`subflows/kd49/tour-nudge-seed.yaml` (contacts are off, so people are added by number); the tour
never sends a nudge, so the item is never dimmed. Step 46 closes the list. Step 45's menu now
also lists "Nudge everyone" (dimmed on Tour board: nobody else is assigned there).

Step 453 (KD-89, `453-select-share`) stays in "Tour WhatsApp": it closes that list, adds "Order new tiles" once and shows
Share on WhatsApp for the two tasks. Step 454 (KD-98, `454-select-share-template`) opens its templates and picks Detailed
for this share. Nothing is sent. Step 46 closes the sheet and the selection.

KD-60: `155-select-due` closes that picker and shows the Due date sheet for the two tasks (step 156 closes
it). Nothing is saved. "Move by days" is only there when a task has a date, so the tour has no picture of it.

KD-62 has no tour step: Move to project is a menu item, the project picker the tour already shows, an alert and a message.

KD-63: `156-select-copy` closes that sheet and shows Make a copy for the two tasks (step 157 closes it). Nothing
is copied. Show in another project is a menu item, the project picker the tour already shows, and alerts.

KD-64: `157-select-export` closes that sheet and shows Export for the two tasks (step 16 closes it). No file is made.

KD-101: `082-default-project` closes the Approver menu of step 081 and opens Default project in Settings; step 083 closes it.
Nothing is picked.

KD-98: `083-time-style` opens Show times as in Settings; step 09 closes it. Nothing is picked.

KD-68: `491-my-tasks-view-menu` closes the sort sheet and opens the View choices of My Tasks; `492-my-tasks-board`
picks Board, `493-my-tasks-table` Table and `494-my-tasks-calendar` Calendar. The phone remembers the view, so step 50 puts List back.

KD-90: `481-my-tasks-filter-project` and `511-search-filter-project` open the Project row of the filter sheet that
steps 48 and 51 leave open (user 4 has tasks in more than one project); steps 49 and 52 close it.

KD-61 has no tour step: Nudge has no screen of its own (a button, a message, KD-49's WhatsApp list), and the tour never
sends a nudge.

KD-59: `154-select-assign` cancels that question and shows the People picker for the two tasks (step 155
closes it).

KD-58: `153-select-delete` shows the question for two tasks (step 154 cancels it) and
`231-select-deleted` selects in Deleted tasks; an empty list first gets the deleted task "Old shopping
list", so the baseline of step 23 has a row from the second run on.

List screens create from the floating "+" (KD-30), never a header "+". The FAB keeps the testID the
header button had (`share-templates.new`, `people.add-button`, `groups.new`, `group.add-people`,
`members.add`, `rules.add`, `fields.add`, `tags.add`), so flows tap it by id; while a list is empty
the FAB is not there, so flows tap `<id>|<empty-state id>` (`members.only-you-hint` for a project with
only you; `people.empty-add` or `people.add-by-phone` for People).

Themes: `light`, `dark` (system `cmd uimode night yes`; the app is on Appearance "System"),
`large` (light at `font_scale 2.0`). Files: `current/<device>/<screen>-<theme>.png`, where device is
the phone model (`pixel-6a`) or `emu-karyavali-e2e`.

Masked before comparing: status bar and navigation bar (from `dumpsys window` insets), an open
keyboard (the `ime` inset; Gboard's look varies), any focused text field (cursor blink), every node
whose resource-id matches `ids` in `maestro/screenshots/masks.json` (code countdown, version,
loading skeletons) and every text matching `texts` there (today's date on My Tasks, "updated 4 days
ago", History times). Masks of baseline and current are combined, so a mask added later also covers
older baselines. Options: `--threshold` (per-pixel colour tolerance,
default 0.1, env `KV_SHOT_THRESHOLD`), `--max-diff` (fraction of pixels allowed to differ, default
0.002, env `KV_SHOT_MAX_DIFF`), `--themes light,dark,large`, `--device-name`.

Results: `diff/<device>/report.html` (baseline / current / diff side by side) and `report.md`.
Exit 1 when a screen differs beyond `--max-diff` or changed size; 3 when the tour failed part-way.

Approving: look at the report, then `npm run screenshots:approve` (all devices in `current/`, or
`-- --device-name pixel-6a`; `-- --only board,task-dark` approves only those screens) and commit `maestro/screenshots/baseline/`. `current/` and `diff/` are
git-ignored.

## Device accessibility

`npm run a11y:android` walks the same tour at font scale 1.0 and 2.0 and checks each screen's
hierarchy (only `com.karyavali.app` nodes):

| Check | Level | Rule |
|---|---|---|
| missing-label | error | Clickable / editable / checkable node with no text, content-desc or hint and no readable child text |
| touch-target | error | Clickable node under 48 x 48 dp (px / (density / 160)); nodes cut by the screen edge are skipped |
| duplicate-label | error | Two or more controls on one screen with the same label but different ids |
| text-clipped | error | Text partly outside its (non-scrolling) container |
| text-not-scaled | error | At 2.0, text no taller than at 1.0 (fixed height or `allowFontScaling={false}`) |
| text-ellipsized | warning | Text ending in "…" |
| low-contrast | warning | Estimated from the screenshot (dominant vs most different colour in the text bounds) under 4.5:1; heuristic |

Exceptions go in `maestro/a11y-allowlist.json` with a `reason`:

```json
{ "allow": [{ "check": "touch-target", "screen": "code", "id": "onboarding-code\\.change", "reason": "Inline text link; hitSlop gives 48 dp" }] }
```

Report: `maestro/artifacts/a11y-<time>/report.md` / `.json`, with every dump and screenshot next to it
(re-check without a device via `--from`). Exit 1 on any non-allowed error, 3 when the tour failed.

## Emulator

`--emulator` (or `node scripts/test-tools/emulator.mjs start|stop|status|create`) uses the AVD
`karyavali_e2e`: created from the newest system image in `<sdk>/system-images` (here
android-37.0 google_apis_playstore x86_64) with `avdmanager` when cmdline-tools are installed,
otherwise by writing the AVD files directly. Pixel 6a-like screen (1080 x 2400, 420 dpi), 4 GB RAM.
It boots headless (`-no-window -gpu swiftshader_indirect`, `--window` to see it) on console port 5580,
with animations off and the screen kept on. Other AVDs are not touched. `KARYAVALI_AVD`,
`KARYAVALI_EMU_PORT` override name and port.

First boot is slow (several minutes, and "System UI isn't responding" can show while it settles);
later boots reuse the AVD. If adb shows `emulator-5580 offline` after boot, `adb reconnect offline`.

## Shared phone

The Pixel is shared with lendshelf. The lock file is `D:\projects\Personal_projects\.phone-lock`
(`../../scripts/phone-lock.mjs`): the scripts wait (retry every 60 s) while another project holds
it, refresh it every 5 minutes while running, and release it at the end or on Ctrl+C. Never delete
another project's lock line. Only `com.karyavali.app` is installed, cleared or stopped; other apps
are never touched.

## Focus guard

Every Maestro run started by the scripts (flows, tour steps, hybrid steps) is watched about every
500 ms: the focused window (`dumpsys window` → `mCurrentFocus`) must be `com.karyavali.app`.
Allowed besides: the permission controller (flows only ever answer "Don't allow"), and the launcher
or no focus while Maestro starts the app or relaunches it (up to 2 min). Any
other window (a Gboard dialog, Play Protect, a system dialog, another app) stops the run: on a
physical device at the first sighting, on the emulator at the second (its focus flickers under
load; a system "isn't responding" dialog there is dismissed with Back = Wait instead). The run
fails with `[guard] STOPPED: focused window is "…"` and `foreign-window.png` is saved in the run's
output folder.

The guard **detects, it does not prevent**: a tap already on its way in the same half second can
still land in the foreign window (that is how a Gboard notice was once accepted). Flows must
therefore never tap where the keyboard may be (bottom of the screen while typing): call
`hideKeyboard` before tapping anything below a text field, and select by id, not by position. The
only foreign dialog the tooling ever answers is Play Protect's "Don't send" during an APK install
(`scripts/android-install.mjs`).

## Writing flows: lessons from the first runs

- The phone fields default to the device region (+1 on the US emulator). Every number entry
  goes through `subflows/pick-country.yaml` (Country sheet → `COUNTRY_NAME` / `COUNTRY_REGION`,
  default India / in; `KV_COUNTRY_NAME`, `KV_COUNTRY_REGION`).
- `hideKeyboard` on Android presses Back when no keyboard is up, which leaves the screen (on
  "Your profile" it leaves the app). Use it only right after `inputText`.
- The tour runs with the keyboard as the screen leaves it (autofocus), so screenshots include it.
- Cards and rows expose a merged accessibility label ("<title>. <KEY-n>. <status>…"), so flows match `<title>.*` and check the status through that label rather than a parent column id.
- On a phone the keyboard can cover the next field or a sheet: dismiss it right after typing (Key field in J2, tag search in T7).
- Maestro's on-device driver can outlive the CLI and block `uiautomator dump`; `dumpUi()` stops `dev.mobile.maestro` and retries (only between our own runs, under the lock).
- At 200% font, rows lower on a screen (Project settings → Statuses, Tags) are below the fold:
  `scrollUntilVisible` before tapping them.
- At 200% font a tap on a field that already holds text can put the cursor inside it, and
  `eraseText` deletes only what is before the cursor. Clear with the field's clear button
  (`pick-person`) or tap and erase twice (`sign-in`, whose phone field starts with the last number).
- On a loaded emulator a tap can arrive as a long press (project row → project menu). Tour step 14
  checks for the menu and taps again; it never taps inside the menu.
- The phone may be attached over wireless debugging (serial `adb-<serial>-…._adb-tls-connect._tcp`).
  Everything works with that serial; separate `adb shell` calls are slower (~1 s), so timed gestures
  run as one on-device script (`board-drag-feel`), and the Pixel's log buffer holds only about a
  minute, so `e2e` and the tour stream `logcat.txt` while they run.
- Tab bar items are tapped by label ("My Tasks"); the testIDs of the tab roots
  (`my-tasks.screen` …) tell which tab is showing.

## Known limits

- Maestro `launchApp` grants all permissions unless told otherwise; flows set `contacts` explicitly.
- Firebase phone auth may open a reCAPTCHA browser step on devices without Play Integrity; the
  flows wait up to 120 s for the code screen. The app should set
  `appVerificationDisabledForTesting` only in dev builds if this proves flaky.
