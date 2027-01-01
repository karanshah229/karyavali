# Glossary — Jira term → our term

Status: **CONFIRMED 2026-11-29**. Terms marked ✅ were chosen by you; terms marked *(default)* are my proposals that you did not object to. Use these words in UI copy, docs, code names and commit messages.

## Core terms

| Jira concept | Our term | Notes |
|---|---|---|
| Project | **Project** ✅ | Top-level container. |
| Issue / ticket | **Task** ✅ | One word everywhere. No issue types. |
| Sub-task | **Subtask** *(default)* | A task with a parent. Any task can be a parent; there is no Epic. |
| Board | **View** ✅ | Board view (Kanban), List view, Table view, Calendar view, Swimlane view. |
| Column / workflow status | **Status** ✅ | A Kanban column. A status either **counts as done** or not (D5, 2026-12-12). Any status to any status. New projects start with To do, In progress, Done. |
| Issue links (blocks, relates to, duplicates) | **Relations** ✅ | Blocked by, blocks, relates to, clones, cloned by. |
| Cross-project clone (our mirror) | **Linked task** ✅ | A task from another project shown on your view. Read-only except where you place it and your comments. |
| Activity / audit log | **History** ✅ | Tab on every task next to Comments. Complete and append-only. |
| User | **People** ✅ | Picker title. Includes contacts and project members. |
| Dormant user | **Not on Karyavali yet** ✅ | Neutral label; never shown as an error. |
| Project roles | **Owner / Member / Viewer** ✅ | |
| (no Jira term; KD-103) | **Own tasks only** | Someone in the project who sees just the tasks assigned to them and their subtasks. Not a role: they got in by being assigned, and stay until removed. In their own list the project reads "Shared tasks". |

## Task fields

| Jira concept | Our term | Notes |
|---|---|---|
| Assignee | **Assignee** *(default)* | Can be several. |
| Reporter | **Creator** *(default)* | |
| Labels | **Tags** *(default)* | Coloured, per project. |
| Priority | **Priority** *(default)* | Four fixed levels. |
| Due date / start date | **Due date / Start date** *(default)* | |
| Checklist | **Checklist** *(default)* | Private to-dos inside one task. |
| Work log | **Time spent** *(default)* | Log time only; no estimates. |
| Comments | **Comments** *(default)* | Threads, reactions, @mentions. |
| Attachments | **Attachments** *(default)* | |
| Photo preview (KD-87) | **Photo**, with **Crop**, **Rotate**, **Free**, **Original**, **Square**, **Draw**, **Arrow**, **Box**, **Text**, **Hide**, **Add** | The screen before a photo is added. What Hide puts on it is a **Block**; not "blur" or "redact". Not "editor", "trim" or "send" |
| Voice note (KD-87) | **Voice note**, with **Record voice note**, **Pause**, **Go on**, **Stop**, **Record again**, **Add** | Something said instead of typed, on a task or a comment. Not "audio", "voice message" or "recording" (that is only what runs while the microphone is on) |

## Other

| Jira concept | Our term | Notes |
|---|---|---|
| Filters | **Saved filters** *(default)* | No query language. |
| Team / Group | **Group** *(default)* | A named set of people to add at once. |
| Notification scheme | **Notifications** *(default)* | Simple settings, push and inbox. |
| Sharing | **Share** *(default)* | Sends a task summary over WhatsApp; not a link to the app. |
| My work across projects | **My Tasks** *(default)* | |
| (no Jira term; KD-39) | **Nudge** | Anyone who can change a task's Status (members of the project or not) reminds its assignees to finish it. Once per task per day for each person who nudges. Also for many ticked tasks at once (KD-61). When the task waits for approval, it reminds the approver to approve it (KD-91). Verb and noun: "Nudge", "nudged you". |
| (no Jira term; KD-49) | **Nudge everyone** | The project ⋯ action: an Owner or Member nudges everyone with open tasks in the project at once; each person gets one reminder for all their tasks. Once per project per day for each person who nudges. Inbox: "nudged you about {n} tasks in {project}". |
| Bulk change | **Select** / **Selected** | Tick several tasks, then change them together with the selection bar (KD-48). The words "bulk" and "multi-select" are not shown to users. |
| Approval | **Approver** | The one person who can move a task to Done (KD-94). Set on the account, a project or a task; the nearest wins. **No approver** switches it off there |
| Pending approval | **Waiting for approval** | The work is finished and the approver has been asked. Not a Status. Filter in a project: the same words; in My Tasks "Waiting for **my** approval". In the daily summary: "{n} to approve" (KD-91) |
| Approve / reject | **Approve** / **Send back** | "Send back" opens the task again, with an optional reason; the task then says "{name} **sent this back**". Do not say "reject" |
| (no Jira term; KD-91) | **Needs a photo** | A new photo is part of finishing the task. While it uploads: **Waiting for the photo** |

## Dropped (do not use these words)

Sprint, Backlog, Epic, Story, Bug as a type, Story points, Estimate, Workflow, Transition, Component, Version, Release, Resolution, Watcher, Follower, Dashboard (not in v1), Board as a screen name.

## Watch-outs

- **Linked task** (cross-project card) and **Relations** (blocked by, relates to) are different features on purpose. Do not call either one "link" alone.
- **Share** means WhatsApp. Do not use it for linked tasks.
- **Status** is the column. Do not say "type" or "status type" in the UI (D5): a status "Counts as done" or not, and filters say "Done" / "Not done". The data keeps `statusCategory` (open / in_progress / done); open is the status tasks start in.
- In code and data (`data-model.md`), the field names use English technical words (`mirror`, `columns`, `audit`). Only user-facing text uses this glossary. A mapping table: mirror → Linked task, columns → Statuses, audit → History, links → Relations, people → People.
