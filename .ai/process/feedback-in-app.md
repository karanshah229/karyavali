# Feedback through Karyavali itself

From 2026-12-16 the owner files feedback as tasks in Karyavali (prod) and the assistant works through
them in the web app, https://karyavali.web.app. API and MCP access come in a later version.

## Set-up (once)

1. The owner signs in on the web app with their own number (only they get the SMS code).
2. They create a project, for example "Karyavali feedback". Suggested statuses: To do, In progress,
   Needs your answer, Ready to check, Done.

## How tickets are worked (from 2026-12-18)

The project is **Karyavali-dev** (KD-…). The assistant is the orchestrator: it checks for tickets, gives
each one to its own agent in a git worktree, answers the agents' questions, merges, tests and replies
on the ticket. The ticket is the main place to talk; the owner is asked only about complex decisions.

| Step | Who | Status |
|---|---|---|
| File a task: what happened, what you expected, a screenshot, light or dark, phone or web | Owner | To do |
| Read it fully, comment with the plan, start an agent | Assistant | In progress |
| Something only the owner can decide: ask in a comment that starts with "Claude:"; the status stays | Assistant | (unchanged) |
| Fix, test (gates, light, dark, 200 %, Pixel or browser), commit with the task ID | Agent | In progress |
| Released: comment with what changed and which version has it | Assistant | In review |
| Nothing for the owner to check (process or docs only, or a question answered) | Assistant | Done |
| Check it on the phone or web | Owner | Done |

Statuses of Karyavali-dev since KD-9 (2026-12-18): To do, In progress, In review, Done. Tickets move
one stage at a time; the owner moves In review to Done.

- **Checks:** 15 minutes after a check that found something new, otherwise 30 minutes, then 1, 2 and 4 hours
  while nothing new turns up.
- **Builds and releases:** 07:00–23:00 the owner is using the laptop, so release only after a batch of
  changes; at night build as needed.
- **Devices:** the Pixel only, no emulator.
- Agents never use the owner's browser, prod or the phone; the orchestrator runs one Pixel pass after merging.

## Rules

- The assistant uses the owner's signed-in browser, so its comments carry the owner's name: each one
  starts with "Claude:".
- It works only in the feedback project: no other project, people or deletions, and project settings only when a ticket asks (KD-9 added In review).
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
