# Share a task via WhatsApp (F11, redefined)

Status: decided behaviour, message format PROPOSED (needs your review).

## Behaviour

| Situation | What Share does |
|---|---|
| Task has assignees | A sheet lists them with checkboxes (all ticked by default). Pick one or more, then WhatsApp opens with the prefilled message to each chosen person. |
| Several people picked | WhatsApp cannot address several chats at once, so it opens once per person, in turn, with a "Next: Amit" prompt in the app between each. |
| Task has no assignee | WhatsApp opens with the prefilled text and no recipient; you choose the chat. |
| Person has no WhatsApp number / WhatsApp not installed | Fall back to the system share sheet with the same text. |
| Unregistered assignee | Message includes the install link, so they can sign up and see the task. |

No guest links and no non-member access. Sharing sends text only; access to the task still comes from project membership (assigning auto-adds as Member).

Implementation note: use the `https://wa.me/<number>?text=<encoded>` link for a known recipient, and `https://wa.me/?text=<encoded>` for the picker.

## Message format (proposed)

Since F-4d ix (D11) this is the "Detailed" built-in template; users can pick other templates or write their own (ux-spec 12.6.1).

Uses WhatsApp bold with asterisks. Kept to about six short lines. A line is left out when its field is empty.

```
Hi Rajesh,

*Buy router*  (HOME-12)
Project: Home setup
Due: Fri 5 Dec  ·  Priority: High
Status: In progress
Also assigned: Amit, Karan

"Get the dual-band one, under 5k"

Open in Karyavali: https://<link>
```

Rules:
- Greeting uses your contact name for that person (WhatsApp-style naming); omitted for the no-recipient case.
- Description excerpt: first 120 characters, trimmed at a word boundary, with "…" if cut.
- Dates are written in the sender's locale; "Today" and "Tomorrow" are used when applicable.
- Blocked tasks add a line: "Blocked by: Configure network".
- Install/app link is always included; for registered members it deep-links to the task.
- Under the 1,000-character guideline; never includes comments or attachments.

## Open subtasks (KD-98)

"Detailed" and "Reminder" have a line for them under the checklist, and own templates can use the field "Open subtasks" (`{subtasks}`):

```
Checklist: 2 of 5 done
Subtasks: Compare prices, Order it
```

| Case | What the message has |
|---|---|
| Done, archived or deleted subtask | Not named |
| Subtask of a subtask | Not named, as on the task's page: without the one above it, its title says little |
| No open subtask | No line |
| Long list | The first 10, fewer when they take more than about 300 characters, then "and 3 more" |
| Link too long (one task) | Fewer names, so that the link stays within the limits below; at least one, the rest is counted |
| Subtasks the sender can't see | Not named and not mentioned |
| Not all stored on this device | Sending waits for the server, at most 5 seconds and not when offline. If some are still missing, the sheet says so |

Templates people made themselves are not changed. An app from before KD-98 doesn't know the field: in an own template that has it, that app shows the hint "Not a field, sent as written" and sends the text `{subtasks}` as it is.

## Several tasks in one message (KD-89)

Select tasks, then More › "Share on WhatsApp" (ux-spec 9.9a). Each person gets one message with only the selected tasks assigned to them, in the app language of the sender. The sheet starts with this text, called "Simple list"; a template can be picked instead (below).

```
Hi Rajesh,

2 tasks for you in Karyavali:

1. *Buy router*
Due: Fri 5 Dec
https://<link to the task>

2. *Call the plumber*
https://<link to the task>
```

| Case | What the message has |
|---|---|
| Person not on Karyavali yet | No task links (they can't open them); at the end "Get Karyavali and sign in with this number to see them: https://<app link>" |
| Any chat ("Send without choosing a person") | Every selected task, no greeting: "5 tasks in Karyavali:" |
| No due date | No "Due" line |
| Too long for one link | Numbered messages: "12 tasks for you in Karyavali (1/2):". The task numbers go on in the next one, the greeting is only in the first, the install line only in the last. Every task is in exactly one message |
| One task too long all by itself | Its title is cut with "…"; the link stays (with a template: see below) |
| Linked task | Left out, and the sheet says so |

### With a template (KD-98)

The "Template" row of the one-task sheet, with "Simple list" as its first choice. Each task is then written with the template; the line with the number of tasks and the numbers before the tasks stay.

```
Hi Rajesh,

2 tasks for you in Karyavali:

1. *Buy router*  (HOME-12)
Project: Home setup
Due: Fri 5 Dec  ·  Priority: High

Open in Karyavali: https://<link to the task>

2. *Call the plumber*  (SHOP-3)
Project: Shop

Open in Karyavali: https://<link to the task>
```

- **What is offered.** The built-ins and all of your own templates. Templates belong to a person, not to a project (only the place where one is used by default can be a project), so all of them fit tasks of several projects.
- **What it starts with.** Always the simple list. The defaults for sharing one task (task, Status, project, account) are not looked at, and the pick counts for this share only, as in the one-task sheet. There is no "Use for this task" here.
- **Greeting once.** The app looks at the fields in the template, not at its words, so it works in every language (`splitShareTemplate` in `packages/shared`):

| Part of the template | In the message |
|---|---|
| Lines above the first line with a field of a task | Once, at the top |
| Lines below the last line with a field of a task | Once, at the end |
| Everything between | For each task |
| A line right above or below that part, without a blank line between ("To do:" over "{title}") | For each task, unless a line with "Their name" is between: "Hi {name}," is said once also without a blank line under it |

| Case | What happens |
|---|---|
| Name and task in one sentence ("{name}, please do {title}"), or the name between two lines about the task | It can't be split safely: the template is used as written and the name comes with every task. The sheet says so under the row |
| A greeting without the name and without a blank line under it ("Hello all," over "{title}") | Nothing tells it from a label, so it comes with every task. A blank line fixes it |
| Any chat | A line with only the name is left out, as for one task |
| No field of a task in the template, or all of them empty for a task | That task is written as in the simple list, so none is missing |
| Person not on Karyavali yet | No task links; the install line once at the end, when the template has the link field |
| "Blocked by" in the template | Read when such a template is picked; sending waits for it, at most 1.5 seconds, then goes without |
| "Open subtasks" in the template | As for one task, for each of them; read when such a template is picked |
| One task too long all by itself | Nothing is cut away: its text goes on in the next message, broken at a line or a space, and the sheet says so. On the web this is common for "Detailed" in Hindi with notes |
| The template's own words fill more than half a message | They are sent in pieces like the tasks, below the line with the number of tasks |

**Length.** The text travels in the link, encoded, where a Hindi letter takes 9 characters. WhatsApp names no limit. A browser hands the text to WhatsApp's desktop app with a second link, and Chrome's code for Windows has a limit of 2,048 characters for those. So a link is at most 1,900 characters on the web (by estimate about 10 tasks in English, 3 in Hindi) and 4,000 on phones, where WhatsApp takes it from the app itself. The phone number is our own choice, not measured (`SHARE_URL_MAX` in `domain/share-list.ts`).

**History.** One record per task with everyone it was opened for (`recordShare`, unchanged). The records are queued on the phone first and sent ten at a time. The queue has no limit any more; it used to keep the last 50.

## Open points

- Final app name and link domain.
- Whether to log "Shared via WhatsApp to X" in the audit trail (recommend yes).
- Whether multi-person Share needs the in-app "Next" step or can be a single picker later.
