# RFCs: big features, written down before they are built

An RFC is a markdown file in this folder that describes one big feature before any code is written. It is
reviewed as a pull request, linked from a Karyavali task, and kept up to date while the feature is built in
slices. It is the feature's memory: a session that picks up a slice weeks later reads the RFC, not old chats.

## When to write one

- The task is tagged **RFC**, or
- the work will not fit one task: it takes more than one release, adds Firestore data or security rules,
  or adds a new group of screens.

Small fixes and single-screen changes stay ordinary tasks.

## How it works

| Step | Who | Task status | RFC status |
|---|---|---|---|
| Create a task, tag it RFC, and write a brief in the notes: the problem, what good looks like, anything known to be out of scope | Owner | To do | |
| Write `KD-40-short-slug.md` from [TEMPLATE.md](TEMPLATE.md) on branch `rfc/kd-40-short-slug`, open a PR, and comment on the task with a summary, the PR link and numbered questions | The task's session, then the orchestrator | Needs input | Draft → In review |
| Answer on the task (or inline on the PR); the RFC is revised until no questions are left | Owner, then the session | Needs input | In review |
| RFC ready: comment that it's ready to approve | Orchestrator | User review | In review |
| Approve on the task ("approved") | Owner | | |
| Merge the PR. Log the decisions in [decisions-log](../features/decisions-log.md) and the [inventory](../features/jira-inventory.md). Add one subtask per slice, each naming its slice number, and start a session for each | Orchestrator | In progress | Approved |
| Build each slice like an ordinary task (its own session, PR, Testing, release in batches). After each one, update the Progress table | Sessions and orchestrator | In progress | In progress |
| All slices released | Orchestrator | User review | Done |
| Check it | Owner | Done | |

No code is written for an RFC task until the owner approves it. A dropped RFC keeps its file with Status
**Dropped** and one line on why.

## Rules

- **Name:** the task key and a short lowercase slug, for example `KD-40-recurring-reports.md`.
- **Scope fence:** the Non-goals section is binding. Work outside it needs the owner's yes and a Changelog line.
- **Changes during the build:** anything learned that changes the design is written into the RFC in the same
  commit as the code, with a Changelog line. A change to scope or to a confirmed decision is asked on the
  task first.
- **Slices:** each slice can be released on its own and says how it is checked (gates, light, dark, 200 %,
  Pixel or browser).
- **Words:** what the user sees follows [the glossary](../product/glossary.md).

## Other projects

Copy this README and TEMPLATE.md into that repository's `.ai/rfcs/`; the steps are the same.
