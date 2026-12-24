# Feedback through Karyavali itself

From 2026-12-16 the owner files feedback as tasks in Karyavali (prod) and the assistant works through
them in the web app, https://karyavali.web.app. API and MCP access come in a later version.

## Set-up (once)

1. The owner signs in on the web app with their own number (only they get the SMS code).
2. They create a project, for example "Karyavali feedback", with the statuses below: To do, Needs input,
   In progress, Testing, User review, Done.

## How tickets are worked (from 2026-12-18)

The project is **Karyavali-dev** (KD-…). The assistant is the orchestrator: it checks for tickets, gives
each one to its own Claude Code session, answers the sessions' questions, merges, tests and replies on
the ticket. The ticket is the main place to talk; the owner is asked only about complex decisions.

| Step | Who | Status |
|---|---|---|
| File a task: what happened, what you expected, a screenshot, light or dark, phone or web | Owner | To do |
| Read it fully, comment with the plan, start the task's session | Orchestrator | In progress |
| Something only the owner can decide: ask in a comment that starts with "Claude:" | Orchestrator | Needs input |
| The owner answers; the task goes back to where it was | Owner, then orchestrator | (previous) |
| Fix, test (gates, light, dark, 200 %), open a PR with the task ID | Session | In progress |
| Merge, run the gates and the Pixel pass, build the release | Orchestrator | Testing |
| Released: comment with what changed and which version has it | Orchestrator | User review |
| Nothing for the owner to check (process or docs only, or a question answered) | Orchestrator | Done |
| Check it on the phone or web; if something is wrong, comment and move it back to In progress | Owner | Done |

Statuses of Karyavali-dev from 2026-12-24 (they replace KD-9's four): To do, Needs input, In progress,
Testing, User review, Done. Needs input, Testing and User review have the status type In progress; In review
is renamed User review. Tasks move forward one stage at a time; Needs input can come from any stage and
returns to it. Only the owner moves User review to Done.

### One session per task (from 2026-12-24)

Every task, and every subtask of an RFC, gets its own Claude Code session, started by the orchestrator from
the repository folder with the desktop app's session tool and named after the task ("KD-40 · Short title").
The owner can open any of them in the Claude desktop app to watch or steer it; their words there win over
the orchestrator's brief, and the session reports what changed. Each session works in its own git worktree.
Sessions don't use the browser, so the orchestrator puts the task's notes and the owner's comments in the
brief and forwards later comments. At most 3 sessions work at once; a session is archived when its task is
Done.

- **Checks:** 15 minutes after a check that found something new, otherwise 30 minutes, then 1, 2 and 4 hours
  while nothing new turns up.
- **Builds and releases:** 07:00–23:00 the owner is using the laptop, so release only after a batch of
  changes; at night build as needed.
- **Devices:** the Pixel only, no emulator.
- Sessions never use the owner's browser, prod or the phone; the orchestrator runs one Pixel pass after merging.
- **Pull requests (from 2026-12-24):** one branch and PR per task, linked in a task comment; the orchestrator
  merges it once the gates pass. Nothing is pushed straight to main. An RFC's PR waits for the owner's approval.

## Starting the orchestrator

The prompt is stored in [orchestrator-prompt.md](orchestrator-prompt.md). Start a new Claude Code session in
the repository folder and either type "Follow .ai/process/orchestrator-prompt.md", or run in PowerShell:

```powershell
claude (Get-Content -Raw .ai/process/orchestrator-prompt.md)
```

The prompt is all a new orchestrator needs: no hand-over notes. It holds lasting rules and lessons only;
where the work stands is read from the tasks, branches, pull requests and the progress log.

Change the prompt and this document together, so they never disagree. For another app, copy the prompt into
that repository and change what is specific to this one (project name and link, accounts, phone, release steps).

## Big features (RFCs, from 2026-12-24)

A task tagged **RFC**, or one too big for a single task, gets an RFC before any code: follow
[rfcs/README.md](../rfcs/README.md).

- The task's session writes the RFC from the template and opens it as a pull request; the task gets a
  comment with a summary, the PR link and numbered questions. It is in Needs input while questions are open,
  and in User review once the RFC is ready to approve.
- The orchestrator merges the RFC's PR only after the owner approves on the task.
- After approval the task goes back to In progress and gets one subtask per slice, each with its own
  session. Each subtask is worked like any other task; the RFC's Progress table is updated as slices are
  released.
- A session working a slice reads the whole RFC first and writes any design change back into it.

## Rules

- The assistant uses the owner's signed-in browser, so its comments carry the owner's name: each one
  starts with "Claude:".
- It works only in the feedback project: no other project, people or deletions, and project settings only when a ticket asks (KD-9 added In review; the owner asked on 2026-12-24 for the six statuses above).
- Tasks created by anyone else are read, then confirmed with the owner before any work.
- Tests never run on prod; a fix is reproduced on karyavali-dev.

## How Claude's comments look (KD-29)

Comments show markdown (as the notes do), so the owner can scan them:

- Start with "Claude:" and a one-line answer.
- Then short `###` headings, only when there are 2 or more sections.
- `- ` bullets for lists of 3 or more items; **bold labels** for key facts (**Version:** 0.5.1).
- Paragraphs of at most 2–3 sentences.
- Questions for the owner as a numbered list (`1. `), so answers can say "1: yes".
- End with a "To check:" part, its steps as bullets.

```
Claude: fixed in 0.5.1, ready to check.

### What changed
- **Comments** show headings, lists and code.
- **Previews** (Inbox, push) show plain text.

To check:
- Open KD-29 on the phone and read this comment.
- Dark mode and 200 % text: nothing runs off the screen.
```
