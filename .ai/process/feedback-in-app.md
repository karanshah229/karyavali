# Feedback through Karyavali itself

From 2026-12-16 the owner files feedback as tasks in Karyavali (prod) and the assistant works through
them in the web app, https://karyavali-prod.web.app. API and MCP access come in a later version.

## Set-up (once)

1. The owner signs in on the web app with their own number (only they get the SMS code).
2. They create a project, for example "Karyavali feedback". Suggested statuses: To do, In progress,
   Needs your answer, Ready to check, Done.

## One task at a time

| Step | Who | Status |
|---|---|---|
| File a task: what happened, what you expected, a screenshot, light or dark, phone or web | Owner | To do |
| Pick the top task (priority, then order) and read it fully | Assistant | In progress |
| Something is unclear: ask in a comment that starts with "Claude:" and in the chat | Assistant | Needs your answer |
| Fix, test (gates, light, dark, 200 %, Pixel or browser), commit with the task ID | Assistant | In progress |
| Comment with what changed and which version has it | Assistant | Ready to check |
| Check it on the phone or web | Owner | Done |

## Rules

- The assistant uses the owner's signed-in browser, so its comments carry the owner's name: each one
  starts with "Claude:".
- It works only in the feedback project: no other project, people, settings or deletions.
- Tasks created by anyone else are read, then confirmed with the owner before any work.
- Tests never run on prod; a fix is reproduced on karyavali-dev.
