# KD-96 · Look into someone's account to help them

**Task:** KD-96 (subtask of KD-95) · **Status:** In review · **Started:** 2026-12-27 · **PR:** [#107](https://github.com/karanshah229/karyavali/pull/107) · **Approved:** (date)

You can open Karyavali as someone else sees it, without their code, to find out what is wrong and later to fix it. This is
usually called "impersonation" or "log in as". Here it is called **Help session**. The person allows it, it ends by itself, and
everything done in it is on record.

## 1. Problem

From the ticket: "an admin account switcher which can login into any customer's account without needing their password or OTP
and perform actions for them. We will use this feature to enhance the user experience and fix account and data related issues."

Today a tester describes a problem in words, and we guess. We can't see their screen or their data.

It is also the most dangerous feature we could add. Whoever controls it can read every account. People keep family tasks,
photos and phone numbers here, and our privacy policy lists who can see each of them; "the people who run Karyavali" is not on
that list. So the design starts from the limits.

## 2. Goals and non-goals

Goals:

- See the app as the person sees it: the same lists, access and errors.
- Later: make a correction for them, clearly marked as made by support.
- The person knows, agrees, and can stop it.
- A stolen phone, browser or link of the operator is not enough to open an account.

Non-goals:

- Opening an account secretly.
- Signing in as the person with their own session, or changing their number, deleting their account or exporting their data.
- Several operators, roles or a support desk. There is one operator: the owner.
- Watching someone's screen live.

Inventory: new row needed, "Help session".

## 3. What the user sees

**The person who needs help**

1. Settings › Help › **Allow a help session**. The app says what support can see and for how long, and shows a code of 8
   characters, valid for 15 minutes. They send it to the operator.
2. While it is open, a line at the top says "Karyavali support is looking at your account · End".
3. Afterwards, Settings › Help lists each session: when, how long, and what was changed.

**The operator**

1. Opens a separate page of the web app, signs in as always and enters the code.
2. Sees the person's app in a frame with a fixed coloured bar: "Helping A. · only looking · 28 minutes left · End".
3. It ends after 30 minutes, or when either of them ends it.

| Hidden from the operator | Why |
|---|---|
| Phone numbers (last 2 digits only) and synced contact names | They belong to third people who never agreed |
| Attachments: name and size, not the content | Often photos of homes and people. Question 3 |

**Nothing changes by looking.** The operator's visit doesn't mark Inbox entries as read, doesn't show them as "looking at this
task", and registers no device for notifications.

**Corrections (slice 2).** The person allows them separately with "Support may change things". Each change needs a reason, and
History says "Karyavali support, for Asha", never just "Asha".

## 4. Design

- **Operator:** a claim on one account, set by a script from the owner's computer. No screen and no function can give it.
- **Start:** a new function `startHelpSession` checks the operator's claim, that they signed in less than 10 minutes ago, and the
  code (used once, 5 wrong tries lock it). It writes `helpSessions/{id}` and returns a sign-in token of its own, with the
  person's `pid`, the session id and the end time.
- **Own login, not the person's:** ending it doesn't sign the person out, and the token never belongs to their account.
- **Security rules:** a help token may read what the person may read, as long as its session is open, and may write nothing. The
  limits are in the rules, Storage and Realtime Database rules, and `requirePid` in the functions, not only in the app.
- **Record:** `helpSessions/{id}` holds who, when, which screens were opened and what was changed. Only the server writes it;
  the person can read theirs. It is kept for a year.
- **App:** the bar, the operator's page, Settings › Help, and switching off everything that writes by itself (device, contact
  names, time zone, read marks, presence).
- **Privacy:** the policy and Play Store text say that support can look, only when the person allows it.

**The main risk** is the limit of 1,000 rule expressions for one change: some task changes have only about 45 left. Slice 1
starts by measuring. If the check doesn't fit in the write rules, help tokens get no `pid`, and the operator's page reads
through the server instead.

**To check first:** that signing in with such a token doesn't run our sign-up hook, which refuses accounts without a phone
number.

## 5. Options considered

| Option | Why not |
|---|---|
| Open any account at any time, as in the ticket | One stolen login opens everything, and people would have to be told so in the privacy policy |
| No consent, but the person is told afterwards | Works when someone can't open the app. Kept as question 1 |
| Sign in with the person's own account through a token | Can't be told apart from them, in History or in the rules, and can't be ended without signing them out |
| Look in the Firebase console | Possible today for the owner, but shows raw data, not what the person sees, and a wrong click there has no undo |
| Only error reports (KD-95) | Answers many cases without looking into anyone's account, but can't fix data |
| The person shares their screen in a call | Works today for simple cases, and needs nothing built |

## 6. Open questions

1. Must the person allow each session with a code? **[yes]** The other way: you open it without them, and they get a
   notification at once.
2. Looking only first, and corrections as a second step? **[yes]**
3. Keep the content of attachments hidden? **[yes]**
4. Are you the only operator? **[yes]**
5. Build KD-95 first, and this afterwards? **[yes]** Error and speed reports will probably answer most of today's complaints.

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **Look.** Code, session, rules, the operator's page, the bar on both sides, the record, the privacy text | Rules tests: a help token can't write anywhere, can't read hidden data, and stops at the end time and when ended; function tests for wrong, old and used codes and for a caller without the claim; two people in the browser; a security review of the change | Questions 1 to 4 | L |
| 2 | **Correct.** Changes through the server with a reason, shown in History as support | Function tests for each allowed change; History and the record agree; not possible without the second permission | 1 | M |

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | To do | | |
| 2 | | To do | | |

## Changelog

- 2026-12-27 · Draft opened and sent for review.
