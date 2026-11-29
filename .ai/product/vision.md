# Vision

An open-source, collaborative Kanban app for personal and small-group projects. It borrows Jira's good ideas (projects, tickets, relations, boards) and drops the weight.

## Why (pain points with Jira for personal use)

- Cloning tickets from external boards into your own project board is painful.
- Collaboration on a single ticket does not really work.
- Story points and other ceremony add nothing for personal projects.
- The UI is complex.

## Core ideas

- **Phone contacts are the social graph.** Anyone saved in your phone contacts (and registered) appears in the app and can be added to projects or assigned tasks. No usernames, no invites by email.
- **OTP login** by phone number.
- **Mobile-first** (React Native), simple surface, advanced options revealed progressively.
- **Real collaboration on a task**: multiple people can work on one task (details to confirm).
- **Task relations**: linked to, child issue, relates to, blocks, etc.
- **Kanban view** as the default way to see a project.
- **Open source.**

## Stack (stated so far)

React Native, shadcn-style UI, Firebase backend, OTP phone auth.

## Prior art

`.ai/old/kamdhenu_handoff.md` — an earlier, simpler app by the same author. Reusable ideas: active vs dormant users, WhatsApp-style contact naming, multi-assignee with completion policies, granular assignee permissions, relationships, shared lists, reminders, recurrence, offline-first. Not all of it needs to carry over; each is a decision in the inventory.
