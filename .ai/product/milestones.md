# v1 milestone phasing (APPROVED 2026-11-29)

Goal: every milestone ends with something you can use. Power features arrive last and stay hidden until needed (progressive disclosure), which answers the "Jira is too much" concern (conflict #12).

Item IDs refer to `features/jira-inventory.md`.

## Overview

```mermaid
flowchart LR
  M0[M0 Foundations] --> M1[M1 Solo board]
  M1 --> M2[M2 Collaboration]
  M2 --> M3[M3 Connect and see]
  M3 --> M4[M4 Power]
```

| Milestone | Theme | Usable result |
|---|---|---|
| M0 | Foundations | Sign in with OTP, contacts load, empty app shell, audit pipeline proven |
| M1 | Solo board | A complete personal Kanban app, offline |
| M2 | Collaboration | Share projects and tasks with contacts, notifications, WhatsApp share |
| M3 | Connect and see | Cross-project mirrors, more views, time, recurrence |
| M4 | Power | Custom fields, automation, import/export, templates |

## M0 Foundations

- Expo React Native app, shadcn-style component kit, navigation, dark/light theme (K2)
- Firebase project, OTP login, internal user ID with phone as attribute
- Device contacts with hashed matching, WhatsApp-style naming (L2)
- Firestore offline persistence (K1), security rules baseline
- Cloud Functions scaffold and the **audit trail pipeline** (F6) built first, since retrofitting it is costly
- Data model written to anticipate: multi-assignee, mirrors, membership-by-assignment, identity by ID
- Licence chosen, repo, CI, README with Blaze requirement

Exit: log in on two phones, see each other as contacts, a test write produces an audit entry.

## M1 Solo board

- Projects: create, short IDs, avatar/colour/description, archive (A1, A2, A5, A8)
- Tasks: title, rich description, priority, tags, due and start date, creator (B1-B3, B5, B8-B11)
- Custom columns with categories (D10, E1), Kanban with drag-and-drop (D1, D11), List view (D2)
- Subtasks (C1), checklists (B19), archive done (E5)
- My Tasks across projects (D13), search, filters, sort and group, quick filters (H1, H2, H5, D8), pin/star (K8)
- Full audit trail visible on each task (F6)

Exit: you can run your own personal projects in it, offline, with full history.

## M2 Collaboration

- Members and roles, leave/remove/transfer (G1, G2, G9)
- Invite unregistered contacts, pending membership (L1, G6); assign auto-adds Member
- Multi-assignee with per-task completion mode and default (B7, F12, L3)
- Comments, edit/delete, @mentions, threads, reactions (F1-F5)
- Links: relates to, blocked by with warn-and-override (C2, C3, C10)
- Attachments and cover image (B18, B20)
- Push, inbox, due-date reminders (I1, I4, I5), recipients per conflict #7
- Share via WhatsApp (F11), phone-number-change prompt (L7)
- Global search, saved filters (H6, H4)

Exit: you and a friend run a shared project, assign to each other, comment, get notified.

## M3 Connect and see

- Linked mirrors with category sync (J11, C9), Move and Copy plus Clones link (C11, C12, C5)
- Table, Calendar, Swimlanes (D3, D4, D7)
- Time spent logging (B13)
- Recurring tasks (E6), daily digest (I7)
- Presence via Realtime Database (F9)
- Groups of people (G4)

Exit: one person's task appears on another's board without cloning.

## M4 Power

- Custom fields (B17)
- Automation rules (J1, E3)
- Import and export CSV/JSON, including from Jira (J6, J7)
- Project templates (A6)

Exit: a Jira export imports into a project; a simple rule runs.

## Risks and rules

| Risk | Handling |
|---|---|
| Mirrors, multi-assignee and audit trail touch the data model everywhere | Design the full model in M0 even though mirrors ship in M3 |
| Audit trail is server-written | Build and test it in M0, before features multiply the event types |
| M2 is the heaviest milestone | Split into M2a (members, assign, comments) and M2b (notifications, WhatsApp, search) if it slips |
| Custom fields and automation add UI weight | Hidden behind project settings; not shown on a new project |
| Contacts permission denied | Define a fallback in M0 (manual number entry) |

## Not scheduled

Everything marked OUT in the inventory, including undo, email, API, integrations, dashboards, reports, bulk edit, localisation, tablet layout, widgets.

