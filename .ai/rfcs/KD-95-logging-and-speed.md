# KD-95 · See what is slow, and what fails

**Task:** KD-95 · **Status:** In review · **Started:** 2026-12-27 · **PR:** [#106](https://github.com/karanshah229/karyavali/pull/106) · **Approved:** (date)

Testers say that changing a task is slow and that things take long to load. Today we can't look that up: the phone and the
browser report nothing. This plan measures the flows people use, first with what we already have, then with Sentry.

## 1. Problem

From the ticket: "slow task updates, takes time to load things", and "do we have the correct logging setup where we capture
traces like we would on New Relic or PostHog? Are we logging the correct amount of details at the correct level?"

**The answer today: no.** The server is partly covered. The app is not covered at all.

| Part | Today | Missing |
|---|---|---|
| App: errors | `console.warn` when a list can't load or an upload fails. It stays on the phone | Nobody hears about it |
| App: a screen crashes | expo-router's standard error screen | Not reported |
| App: a change is refused | "Not saved" on the task | Not reported, so we don't know how often |
| App: speed | Nothing | How long starting, opening and saving take |
| Server: errors | Logged with ids, at sensible levels; events are tried again (KD-48) | No alert. We only see them when we look |
| Server: speed | Google records the time of every call | Which step inside a call was slow, and whether it was a first start |
| From a tap to the result | Nothing | No link between a tap, the server's work and the other person's screen |

**First numbers,** from the test project's last 6,000 server calls (mostly automatic tests, so only a hint):

| Function | Calls | Half are faster than | 1 in 20 is slower than |
|---|---|---|---|
| `onTaskWrite` (after every task change) | 2,449 | 0.23 s | 1.9 s |
| `onProjectWrite` | 588 | 0.01 s | 0.3 s |
| `onInboxWrite` (notifications) | 98 | 0.12 s | 2.7 s |
| `onCommentWrite` | 38 | 0.42 s | 2.3 s |
| `nudgeTask` | 19 | 1.1 s | 2.4 s |
| `moveTask` | 2 | 2.8 s | too few calls |

The pattern fits a server that starts from zero after a quiet time, which takes 2 to 3 seconds. With few testers most calls may
be such a first call. That is a guess until slice 1 measures it on the live app.

**Seen on the live web app** on 2026-12-27, in an account with five projects, while the computer was also building the app:

| When | A sent comment shows after |
|---|---|
| Right after opening the page | More than 4 seconds, twice. One was not stored after 6 seconds |
| Once the page had settled | 0.1 seconds |

In one load the page was blocked for 9.8 of its first 25 seconds, once for 1.2 seconds in a row. On the
test project, with 18 projects and the computer less busy, the same page shows in 1.4 seconds, is never blocked for longer than
0.06 seconds and answers a tap at once. So the cause is not known yet. The app also loads all 2,151 icon files of its icon
package at every start, 30 % of the web app's code, and uses about 130 of them. That costs download time and is fixed apart from
this plan, but it doesn't explain the blocked seconds.

Otherwise a change you make yourself shows at once, before the server answers. So "slow task updates" can mean three things: the app is
slow to draw, the other person sees it late, or something the server adds (numbers, counts, notifications) comes late. The
measurements below tell them apart.

## 2. Goals and non-goals

Goals:

- For each flow in section 3: how long it takes for most people and for the slowest 1 in 20, by app version, phone or web.
- A crash, a refused change or a list that can't load is reported with the version and the steps before it.
- We are told about new errors, instead of finding them by looking.
- A list of the slowest flows, each fixed in a ticket of its own.

Non-goals:

- Counting what people do, funnels, or advertising ids.
- Recording screens (session replay).
- Sending titles, notes, comments, names, phone numbers, file names or search words anywhere.
- The speed fixes themselves. They follow from the numbers.

Inventory: new row needed, "Error and speed reports".

## 3. What is measured

Every measurement has: flow, time in ms, result (ok, failed with a code, gave up), app version, phone or web, online or not, and
how much data was involved in steps (up to 50, 300, 1,000, more).

| Flow | From | To |
|---|---|---|
| Start | The app starts | The first screen shows its data |
| Open a project | Tap | Its tasks show, from the phone and from the server separately |
| Open a task | Tap | Title and details show; comments separately |
| My Tasks, Inbox, Search | Tap | The first rows show |
| Change a task (status, title, date, people, drag) | Tap | It shows · the server has it |
| New task, new comment | Send | It shows · the server has it · the number is there |
| See someone else's change | The server has it | It shows on this device |
| Attachment | Picked | Shown · uploaded · opens |
| Server calls (move, bulk, nudge, export, contacts) | Tap | Answer |
| Sign in | Code entered | The first screen |
| Notification | The change | The push is sent |

**One place in the code each:** `data/subscribe.ts` (all lists and documents), `data/write.ts` (all changes),
`lib/firebase/callables.ts` (server calls), `features/session/launch.ts` (start) and the tab and stack navigation. Screens don't
get measuring code of their own.

**Log levels,** written down once and checked over all of today's log lines:

| Level | When | Example |
|---|---|---|
| error | Something a person wanted didn't happen, and won't by itself. Someone is told | A notification could not be delivered |
| warn | Went wrong but is tried again, or was put right | A list reconnects |
| info | One line for a finished piece of work, with its time | Task moved, 14 tasks, 820 ms |
| debug | Only on the test project | Which lists were recalculated |

## 4. Design

- **App:** a small module `lib/measure` with `start(flow)`, `end()` and `report(error)`. Everything goes through it, so the tool
  behind it can change. It allows only the fields in section 3; free text can't be passed.
- **Slice 1, no new company:** measurements are collected and sent at most once a minute, and when the app goes to the
  background, to a new function `recordMeasurements`. It checks them against the list of flows and writes one log line each.
  Offline ones are kept, 200 at most. Google keeps these logs for 30 days, like today's server logs.
- **Server:** each function logs its time, the time of its main steps, and whether it was a first start.
- **Alerts:** an email when a function's errors go over a limit.
- **Slice 2, Sentry:** the same module also sends errors and measurements to Sentry, in its EU region. This brings crashes with
  the exact line of code, grouping, alerts and the steps before an error. It has part of its code in the Android app, so it comes
  with the next app build. Native updates are waiting for that build anyway.
- **Ids:** a random id for each installation, not the person's id or number. It is in Settings › About, so a tester can read it
  out and we can find their reports.
- **Data and rules:** no new Firestore data.

**Privacy.** Our privacy policy says: "It has no ads, analytics or trackers." Error and speed reports are neither, but
people must be able to read about them. The policy, `PRIVACY.md` and the Play Store's data safety form change **before** the
first measurement is sent from the live app, and Settings gets a switch **Send error and speed reports**.

## 5. Options considered

| Option | Errors and crashes | Speed from tap to server | Free each month | Verdict |
|---|---|---|---|---|
| **Sentry** | Yes, also native crashes | Yes, made for it | 5,000 errors, 5 million steps, 1 user, kept 30 days | **Recommended** for slice 2. EU storage can be chosen |
| PostHog | Yes | Not found in its React Native guide | 100,000 errors, 1 million events | Strong at what people do in the app, which we promise not to track |
| Firebase Performance and Crashlytics | Yes | Own timings, not linked to the server's work | Not checked | No new company, but needs an app build too and links less |
| New Relic | Yes | Yes | Not checked | Made for bigger teams |
| Only our own logs (slice 1) | Only what we report ourselves | Yes | Small | Good to begin with. No grouping, no code lines, no native crashes |

Sources, read on 2026-12-27: [Sentry pricing](https://sentry.io/pricing/),
[Sentry storage](https://docs.sentry.io/organization/data-storage-location/),
[Sentry options](https://docs.sentry.io/platforms/react-native/configuration/options/),
[PostHog pricing](https://posthog.com/pricing), [PostHog React Native](https://posthog.com/docs/libraries/react-native).

Not confirmed: Sentry's Expo guide says nothing about browsers. Slice 2 starts by trying it in the web build; if it doesn't
work there, the web app uses Sentry's browser package behind the same module.

## 6. Open questions

1. Measure with our own logs first, and add Sentry with the next app build? **[yes]**
2. Reports on by default, with a switch in Settings to turn them off? **[yes]**
3. May I change the privacy policy and the Play Store's data safety text for this? You see the text on the ticket first. **[yes]**
4. May I read the live server's logs, times and errors only, to look for the slow calls now? **[yes]**
5. For Sentry you create the free account yourself, in the EU region, when slice 2 starts. Is that all right? **[yes]**

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **Measure.** `lib/measure`, the flows in section 3, `recordMeasurements`, times in the server's logs, log levels, the switch, the privacy text | Unit tests that free text can't get through; every flow gives one line on the test project, from the Pixel and a browser, online and offline; the measuring itself adds no visible delay with 1,000 tasks | Questions 1 to 3 | M |
| 2 | **Sentry.** Errors, crashes, traces, alerts by email | A test crash and a refused change arrive with the right line of code, from Android and web; a check of what is sent finds no names, numbers or titles | 1, question 5, a new app build | M |
| 3 | **The slow list.** After a week of live numbers: the slowest flows with their causes, one ticket each | The list is on KD-95 | 1 | S |

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | To do | | |
| 2 | | To do | | |
| 3 | | To do | | |

## Changelog

- 2026-12-27 · Draft opened and sent for review.
