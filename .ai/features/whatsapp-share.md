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

## Several tasks in one message (KD-89)

Select tasks, then More › "Share on WhatsApp" (ux-spec 9.9a). Each person gets one message with only the selected tasks assigned to them, in the app language of the sender. There are no templates for it.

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
| One task too long all by itself | Its title is cut with "…"; the link stays |
| Linked task | Left out, and the sheet says so |

**Length.** The text travels in the link, encoded, where a Hindi letter takes 9 characters. WhatsApp names no limit. A browser hands the text to WhatsApp's desktop app with a second link, and Chrome's code for Windows has a limit of 2,048 characters for those. So a link is at most 1,900 characters on the web (by estimate about 10 tasks in English, 3 in Hindi) and 4,000 on phones, where WhatsApp takes it from the app itself. The phone number is our own choice, not measured (`SHARE_URL_MAX` in `domain/share-list.ts`).

**History.** One record per task with everyone it was opened for (`recordShare`, unchanged). The records are queued on the phone first and sent ten at a time. The queue has no limit any more; it used to keep the last 50.

## Open points

- Final app name and link domain.
- Whether to log "Shared via WhatsApp to X" in the audit trail (recommend yes).
- Whether multi-person Share needs the in-app "Next" step or can be a single picker later.
