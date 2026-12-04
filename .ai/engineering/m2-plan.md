# M2 Collaboration — build plan (DRAFT, awaiting owner approval)

Scope: `product/milestones.md` M2. Flows: `design/ux-spec.md` F2–F6, F9. Screen outlines: ux-spec §12, entry points §13. Data model: `architecture/data-model.md` (members, task-only access by assignment, phone number change, notification recipients, Functions table).

Exit (from milestones): you and a friend run a shared project, assign to each other, comment, get notified. Tested with two accounts at once: emulator and Pixel.

## M1 result (2026-12-04)

All M1 exit criteria met: personal projects work offline with full History. On 3c2ed71, 8/8 M1 flows and 6/6 M0 flows pass on emulator and Pixel. The drag, edge-paging and offline hybrids pass on both. There are 78 screenshot baselines per device (26 screens × light/dark/200%), and device a11y ran on 26 screens at font 1.0 and 2.0. Open a11y and UI points are carried into phase 0 below.

## Split

The milestones risk table says to split M2 if it grows heavy. It is the heaviest milestone, so it ships in two usable halves:

| Part | Contents | Usable result |
|---|---|---|
| M2a Shared work | Members and roles (G1, G2, G9), invite unregistered contacts and pending membership (L1, G6), assign with task-only access, multi-assignee and completion mode (B7, F12, L3), comments with edit/delete, @mentions, threads, reactions (F1–F5), relations with Blocked badge and warn-and-override (C2, C3, C10) | Two people share a project, assign and comment; they see changes live but get no push yet |
| M2b Reach | Push, Inbox, due-date reminders (I1, I4, I5), share on WhatsApp (F11), number-change prompt (L7), attachments and cover (B18, B20), saved filters (H4), global search (H6) | Full M2 exit: notified on the other phone |

## Phase 0 — before feature work

1. **M1 carry-over fixes** (mobile, small):
   - Segmented controls (Board/List, status Type, Letters/Emoji) and the Quick add Notes field are 40 dp. Raise them to 48 dp, or 44 dp plus hitSlop.
   - Filter and sort shows "Due date" and "Priority" twice. Rename the group-by chips ("Group by priority").
   - Project settings header truncates at 200% font ("Project setting.."). Fix it.
   - Decide whether icons scale with font size (currently they don't) and whether avatar initials stay fixed (then allowlist them).
   - Teach the a11y checker to count `hitSlop`, so 36–40 dp chips with slop stop being reported.
2. **UX spec for M2 screens** (design agent): full specs for I1 Inbox, T10 People picker, T11 WhatsApp share, T12 Add relation, T13 Complete while blocked, J12 Members, P7 Notifications, P8 Number changed, the T3 "Comments · History" activity and composer, attachments grid and cover. Strings and History sentences for comment and people events (§16.3). Then a fresh validator agent reviews them (Apple-quality bar), as for M1.
3. **Decisions to settle** (orchestrator proposes, owner confirms):

| Question | Proposal |
|---|---|
| Completion modes | Two modes: "Anyone completes" (default, already decided) and "Everyone completes" (progress ring "1 of 2"). No others in v1. |
| Invite for people not on Karyavali | The system share sheet with a prefilled message and the app link, sent from the user's own phone. No server-sent SMS (cost, spam rules). |
| Attachments | Firebase Storage, rules mirror task access, 10 MB per file, images compressed on device, no video in v1. |
| Push | Firebase Cloud Messaging through React Native Firebase (already in the stack), with tokens on `people/{pid}/devices`. |
| Cost | Write `architecture/costs.md` now. Open question 5: M2 adds Storage, FCM and more Function runs. |
| Search scaling | M2 global search keeps on-device search but adds tasks the user is assigned to in other people's projects. Revisit open-questions scale note if reads grow. |

## Agents and ownership (as M1)

| Agent | Owns | Delivers |
|---|---|---|
| backend-m2 | `functions/`, `packages/shared/`, rules, indexes, storage rules | Members subcollection + `onMemberWrite`, task-only access rules, comment docs + `onCommentWrite`, relations + `openBlockerCount`, completion mode, History event set for people/comments/relations, FCM fan-out per decided recipients, `sendDueReminders`, `reassignPerson`, storage rules, emulator tests |
| mobile-people | `src/features/members/`, people picker, invite, P7/P8, Inbox | J12, T10, F2 invite, I1, P7, P8, push registration and handling |
| mobile-task | `src/features/tasks/`, comments, relations, attachments, share | T3 activity "Comments · History", composer with @mentions and reactions, T12/T13, attachments and cover, T11 WhatsApp share, saved filters |
| e2e | `apps/mobile/maestro/`, test scripts | M2 flows, including a **two-device hybrid** (emulator user A, Pixel user B: share, assign, comment, receive push) |

Same shared rules as M1: feature-local strings, cross-area requests go through the orchestrator, and the orchestrator commits.

## Order

1. Phase 0 items 1–3 run in parallel (carry-over fixes, UX spec, decisions).
2. backend-m2 publishes shared types and rules for members, comments and relations first, then the mobile agents wire to them.
3. M2a: release APK, then e2e on both devices, then close M2a.
4. M2b: push and Inbox first (they unlock the exit test), then WhatsApp, attachments, saved filters, search, number change.
5. Release APK, then the two-device exit test, screenshots and a11y, then close M2.

## Risks

| Risk | Handling |
|---|---|
| Two-device tests need two live accounts at once | Test numbers for user A and user B, one on each device. The phone lock is held for the whole hybrid. |
| Push on a shared, dev-only Pixel | Only `com.karyavali.app` notifications. Never tap other apps' notifications. |
| Task-only access widens the rules surface | Rules tests for every role × access path before any UI work |
| iOS is untested (no device) | Android-first as in M0/M1. iOS build check stays in CI. |
