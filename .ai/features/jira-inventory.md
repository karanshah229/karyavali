# Jira feature inventory

Status: `?` undecided · `IN` v1 · `LATER` post-v1 · `OUT` not planned.
**Lean** = my suggestion, not a decision. Decision column is filled only after you answer.

We go category by category. Order below = review order.

## A. Core entities
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| A1 | Project (container, key like ABC) | IN | **IN** |
| A2 | Project key + sequential ticket IDs (ABC-12) | IN (short IDs) | **IN** |
| A3 | Issue types (Epic/Story/Bug/Task/Sub-task) | OUT (single Task) | **OUT** |
| A4 | Parent/child hierarchy (Epic > Story > Sub-task) | IN (2+ levels) | **IN** (depth TBD) |
| A5 | Project categories / archive / delete | LATER (archive IN) | **IN** (archive only; categories OUT) |
| A6 | Project templates (Scrum/Kanban/etc.) | OUT | **IN** |
| A7 | Company-managed vs team-managed projects | OUT | **OUT** (assumed) |
| A8 | Project avatar / colour / description | IN | **IN** |

## B. Task fields
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| B1 | Summary (title) | IN | **IN** |
| B2 | Description (rich text) | IN (light markdown) | **IN** (markdown, GitHub-style subset, KD-11 2026-12-18) |
| B3 | Status | IN | **IN** |
| B4 | Resolution | OUT | **OUT** |
| B5 | Priority | IN (4 levels) | **IN** |
| B6 | Assignee (single) | IN | **IN** |
| B7 | Multiple assignees | IN | **IN** (completion mode per task, with default) |
| B7a | Default assignee per project (Jira "Default assignee" / component lead) | IN | **IN** (KD-41, owner 2026-12-24: None, whoever creates the task, or one of the project's people; new tasks and, since the owner's answer of 2026-12-24, new subtasks) |
| B8 | Reporter / Creator | IN (creator) | **IN** |
| B9 | Labels | IN (tags) | **IN** |
| B10 | Due date | IN | **IN** |
| B11 | Start date | LATER | **IN** |
| B12 | Story points / estimates | OUT | **OUT** |
| B13 | Time tracking (original/remaining estimate, work log) | OUT | **IN**: log time spent only; no estimates or remaining time |
| B14 | Components | OUT | **OUT** |
| B15 | Fix versions / affects versions | OUT | **OUT** |
| B16 | Environment field | OUT | **OUT** |
| B17 | Custom fields | LATER | **IN** (heavy; candidate to phase late in v1) |
| B18 | Attachments (files, images) | IN (images/files) | **IN**, with video and voice notes since 2026-12-29 (KD-87; built so far: photo preview with crop, rotate and marks (draw, arrow, box, text, hide), smaller pictures, and voice notes; video planned) |
| B19 | Checklists (not native Jira, popular add-on) | IN | **IN** |
| B20 | Cover image on card | LATER | **IN** |

## C. Relations
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| C1 | Child task / subtask | IN | **IN** |
| C2 | Blocks / is blocked by | IN | **IN** |
| C3 | Relates to | IN | **IN** |
| C4 | Duplicates / is duplicated by | IN | **OUT** |
| C5 | Clones / is cloned by | LATER | **IN** (created by Copy) |
| C6 | Caused by / causes | OUT | **OUT** |
| C7 | Custom link types | OUT | **OUT** |
| C8 | Links to web URLs / remote links | IN (simple URL) | **OUT** |
| C9 | Link tasks across projects | IN | **IN** (as linked mirror) |
| C10 | Auto-block: blocked task can't be completed | ? | **IN as warn + override** |
| C11 | Move task between projects | IN | **IN** (reversed from OUT, conflict #3) |
| C12 | Clone/copy task | IN | **IN** (reversed from OUT, conflict #2) |

## D. Views & boards
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| D1 | Kanban board | IN | **IN** |
| D2 | List view | IN | **IN** |
| D3 | Table / spreadsheet view | LATER | **IN** |
| D4 | Calendar view | LATER | **IN** |
| D5 | Timeline / roadmap (Gantt) | OUT | **OUT** |
| D6 | Scrum board / sprints / backlog | OUT | **OUT** |
| D7 | Swimlanes (by assignee/priority) | LATER | **IN** |
| D8 | Quick filters on board | IN | **IN** |
| D9 | WIP limits | OUT | **OUT** |
| D10 | Custom columns per project | IN | **IN** |
| D11 | Drag-and-drop reorder / move | IN | **IN** |
| D12 | Card layout customisation | OUT | **OUT** |
| D13 | "My tasks" cross-project view | IN | **IN** |
| D14 | Cross-project combined board | LATER | **IN for My Tasks only** (KD-68, 2026-12-29: my own tasks, a column per project); **OUT** everywhere else |

## E. Workflow
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| E1 | Status categories (To do / In progress / Done) | IN (3 categories) | **IN** |
| E2 | Custom workflows, transitions, conditions, validators | OUT | **OUT** (any column to any column) |
| E3 | Post-functions / automation rules | LATER | **IN** (same as J1) |
| E4 | Required fields on transition | OUT | **OUT** |
| E5 | Archive done tasks | IN | **IN** |
| E6 | Recurring tasks (not native Jira) | LATER | **IN** |

## F. Collaboration
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| F1 | Comments | IN | **IN** |
| F2 | @mentions | IN | **IN** |
| F3 | Edit/delete comments | IN | **IN** |
| F4 | Comment threads/replies | LATER | **IN** |
| F5 | Emoji reactions | LATER | **IN** |
| F6 | Activity / history log per task | IN | **IN, as a complete audit trail** (every change: who, when, field, old to new value; append-only, not editable or deletable by users) |
| F7 | Watchers / followers | IN | **OUT** as a button; recipients are automatic (see log 2026-11-29 #7) |
| F8 | Real-time co-editing of a task (the thing Jira lacks) | IN | **IN** |
| F9 | Presence ("Rohan is viewing") | LATER | **IN** (Realtime Database for presence only, #14) |
| F10 | Internal vs public comments | OUT | **OUT** |
| F11 | Share task via link | LATER | **IN, redefined**: Share via WhatsApp (prefilled summary), not a guest link. See features/whatsapp-share.md |
| F12 | Per-assignee completion state | IN | **IN** (via per-task completion mode) |
| F13 | Approver: only a named person moves a task to Done (Jira: approvals, workflow conditions) | OUT | **IN** (KD-94, owner 2026-12-27: on the account, a project or a task; [RFC](../rfcs/KD-91-approval-or-photo.md)) |
| F14 | Needs a photo to finish a task (no Jira term) | | **IN** (KD-91, owner 2026-12-27: from the camera or the gallery; slice 3 of the same RFC) |
| F15 | Finding and being reminded of what waits for approval: filter, daily summary, Nudge (Jira: approval queues) | | **IN** (KD-91, owner 2026-12-27: slice 4 of the same RFC) |

## G. People & access
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| G1 | Project members | IN | **IN** |
| G2 | Roles (admin/member/viewer) | IN (3 roles) | **IN** |
| G3 | Permission schemes (granular) | OUT (or per-assignee perms, see Kamdhenu) | **OUT** |
| G4 | Groups / teams | LATER | **IN** (named sets of contacts) |
| G5 | Contacts-only people directory | IN | **IN** |
| G6 | Invite non-registered contact (SMS) | ? | **IN** |
| G7 | Public project / guest access | OUT | **OUT** |
| G8 | Issue-level security | OUT | **OUT** |
| G9 | Leave / remove member, transfer ownership | IN | **IN** |
| G10 | Delete account (in the app) | IN | **IN** (KD-36, owner 2026-12-22, for Google Play) |

## H. Search & filters
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| H1 | Text search | IN | **IN** |
| H2 | Filter by status/assignee/tag/priority/due | IN | **IN** |
| H3 | JQL | OUT | **OUT** |
| H4 | Saved filters | LATER | **IN** |
| H5 | Sort / group by | IN | **IN** |
| H6 | Global search across projects | IN | **IN** |

## I. Notifications
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| I1 | Push notifications (assigned, mentioned, comment, status) | IN | **IN** (recipients: assignees, creator, @mentioned, past commenters, mirror source people) |
| I2 | Email notifications | OUT | **OUT** |
| I3 | Notification schemes | OUT (simple toggles) | **OUT** |
| I4 | In-app inbox | IN | **IN** |
| I5 | Due-date reminders | IN | **IN** |
| I6 | Custom reminders (Kamdhenu: WhatsApp destination) | LATER | **OUT** |
| I7 | Digest / summary | LATER | **IN** |
| I8 | Nudge: anyone who can change a task's Status, members or not, reminds its assignees to finish it while it is open (KD-39; not a Jira feature) | — | **IN** (2026-12-24; once per task per day per person who nudges) |
| I9 | Nudge everyone: an Owner or Member nudges everyone with open tasks in a project at once, one Inbox row and push per person (KD-49; not a Jira feature) | — | **IN** (2026-12-24; once per project per day per person who nudges) |

## J. Automation, integrations, reporting
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| J1 | Automation rules | LATER | **IN** (no limit on runs: the pause at 100 runs an hour goes away with KD-48, 2026-12-24) |
| J2 | Webhooks / REST API | LATER | **OUT** |
| J3 | GitHub / Slack etc. integrations | OUT | **OUT** |
| J4 | Dashboards & gadgets | OUT | **OUT** |
| J5 | Reports (burndown, velocity, CFD) | OUT | **OUT** |
| J6 | Import (CSV/Jira JSON) | LATER | **IN** |
| J7 | Export (CSV/JSON) | LATER | **IN** |
| J8 | Bulk edit | LATER | **IN** (KD-48, 2026-12-24: 16 bulk actions on tasks, see `../rfcs/KD-48-bulk-actions.md`) |
| J9 | Issue templates | LATER | **OUT** |
| J10 | Forms (intake) | OUT | **OUT** |
| J11 | Linked mirror of another project's task (fixes "cloning from external boards") | IN | **IN** (category sync for status) |

## K. Platform & UX
| ID | Jira feature | Lean | Decision |
|---|---|---|---|
| K1 | Offline-first with sync | IN | **IN** |
| K2 | Dark/light theme | IN | **IN** |
| K3 | Web app | ? | **IN** (owner, 2026-12-16; was OUT for v1). Same Expo code base; see `.ai/engineering/web.md` |
| K4 | Tablet layout | LATER | **OUT** |
| K5 | Keyboard shortcuts | OUT (mobile) | **OUT** (text box Enter keys on desktop web are IN: KD-3, 2026-12-18) |
| K6 | Localisation | LATER | **OUT** (build with i18n-ready strings anyway) |
| K7 | Home-screen widgets | LATER | **OUT** |
| K8 | Pin / star projects and tasks | IN | **IN** |
| K9 | Undo | LATER | **OUT** (accepted: no undo, #13) |

## L. From Kamdhenu (not Jira, but you built them)
| ID | Feature | Lean | Decision |
|---|---|---|---|
| L1 | Active vs dormant users (unregistered contacts) | ? | **IN** |
| L2 | WhatsApp-style contact naming (local name > profile name > masked number) | IN | **IN** |
| L3 | Completion policy: shared vs all-assignees | IN | **IN** (per-task setting, default TBD) |
| L4 | Per-assignee granular permissions | ? | **OUT** |
| L5 | Recurring tasks | LATER | **IN** (same as E6) |
| L6 | Reminders with WhatsApp destination | LATER | **OUT** |
| L7 | Contact phone-number-change migration | ? | **IN** (reversed from OUT, conflict #6) |
| L8 | Private organisation of assigned tasks without touching owner's list | IN | **OUT** |
