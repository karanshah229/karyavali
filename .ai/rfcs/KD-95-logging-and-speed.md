# KD-95 · See what is slow, and what fails

**Task:** KD-95 · **Status:** In review · **Started:** 2026-12-27 · **PR:** [#106](https://github.com/karanshah229/karyavali/pull/106) · **Approved:** (date)

Testers say that changing a task is slow and that things take long to load. Today we can't look that up: the phone and the
browser report nothing. This plan measures the flows people use with an existing tool, **Sentry**, next to Google's server logs.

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
be such a first call. That is a guess until slice 2 measures it on the live app.

**The web app on the test project,** 2026-12-27, in an account with 18 projects: a task opens in 1.4 to 1.6 s on a fast computer and
4.1 to 5.4 s on one slowed down 6 times; a comment shows in under 0.2 s and in 0.1 to 1.3 s. The time is spread over drawing,
reading stored data and starting the app, with no single cause. So slow devices may explain what testers see, but only
measurements from their devices can tell.

A change you make yourself shows at once, before the server answers. So "slow task updates" can mean three things: the app is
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
- A measuring system of our own.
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

**Our own code is only:**

- **App:** one module, `lib/measure`, with `start(flow)`, `end(result)` and `report(error)`. It holds the list of allowed fields
  and starts Sentry only if the switch is on. No other file may import Sentry.
- **Server:** one wrapper around our functions, which also times the main steps and marks a first start. Sentry's ready-made one
  [covers only](https://github.com/getsentry/sentry-javascript/blob/11.29.0/packages/server-utils/src/orchestrion/config/firebase.ts)
  `firebase-functions` 6; we have 7.
- **The link:** the app [adds Sentry's trace ids](https://docs.sentry.io/platforms/javascript/guides/node/tracing/distributed-tracing/custom-instrumentation/)
  to a server call in `callables.ts`. An ordinary change is saved straight to the database, so the function that runs after it is
  timed on its own. Linking that too would need a new field on the task, and we add no Firestore data.
- **Settings:** the switch **Send error and speed reports**, and in About a random id for each installation (not the person's id
  or number), so a tester can read it out.

Google's server logs stay, with one email alert for what Sentry can't see, like a function that runs out of memory.

| Part | Over the air or by deploy, no new app build | With the next app build |
|---|---|---|
| Server, web app | Everything. The browser keeps [30 offline reports](https://docs.sentry.io/platforms/javascript/best-practices/offline-caching/) | |
| Android app | JavaScript errors and timings. Offline reports are lost | Native crashes; 30 offline reports are kept |

Sentry's documentation is silent on running in a build without its native part. [Its code](https://github.com/getsentry/sentry-react-native/blob/8.41.0/packages/core/src/js/sdk.tsx)
then sends from JavaScript. Slice 1 tries this first.

**Nothing private is sent.** We don't filter out what is bad; we send only what is on the list:

1. [Automatic collecting](https://docs.sentry.io/platforms/react-native/integrations/default/) is off: console lines, touches, web
   addresses, page names, requests, screenshots, recordings. Only the catching of errors is added back.
2. Just before sending, each report is **built again** from the fields in section 3, the kind and code of the error, the lines of
   our code and the flows before it. The error's text is left out: it can quote what somebody typed.
3. On the server `dataCollection` is set to nothing. By default, version 11
   [collects people's identity and request contents](https://docs.sentry.io/platforms/javascript/guides/node/configuration/options/).
4. A test puts secret words in every title, note, comment, name, number, file name and search, runs all flows, and fails if one
   of them is about to be sent.
5. Native crashes [don't pass](https://docs.sentry.io/platforms/react-native/configuration/filtering/) our filter in JavaScript, so
   they stay off until the Android part has its own (slice 3).
6. Sentry sees the device's internet address (IP), as every server does, and is
   [set not to store it](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/) or the place.

**Privacy text.** Our policy says "It has no ads, analytics or trackers." `privacy.html`, `PRIVACY.md` and the
[Play data safety form](https://support.google.com/googleplay/android-developer/answer/10787469) (crash logs, diagnostics, device ids)
change **before** the first live report. They name Sentry, the EU, what is sent, the 30 days and the switch. The owner sees the text first.

## 5. Options considered

| Option | Errors: Android, browser | Own timings | Tap to server | Starts without an app build | Free each month · logins · kept | EU storage |
|---|---|---|---|---|---|---|
| **Sentry**, recommended | Both | Yes | Yes | Yes, except native crashes | [5,000 errors, 5 million timed steps · 1 · 30 days](https://sentry.io/pricing/) | [Yes, also when free](https://sentry.io/changelog/data-storage-location-in-germany-is-generally-available/) |
| Firebase [Crashlytics](https://rnfirebase.io/crashlytics/usage), [Performance](https://rnfirebase.io/perf/usage) | Both; browser is a [preview](https://firebase.google.com/docs/crashlytics/web/get-started) | Yes; browser is [beta](https://firebase.google.com/docs/perf-mon/get-started-web) | Not described | Not on Android | Limits not stated · our project's · [90 and 60 days](https://firebase.google.com/support/privacy) | No choice described |
| Google logs and [traces](https://docs.cloud.google.com/run/docs/trace) | Neither | Server only | If we add tracing | Yes | [50 GiB, 2.5 million steps](https://cloud.google.com/stackdriver/pricing) · our project's · 30 days | Not checked |
| [PostHog](https://posthog.com/docs/libraries/react-native) | Android; React Native in a browser not described | [Second library needed](https://posthog.com/docs/distributed-tracing/installation) | Same, [beta](https://posthog.com/blog/traces-beta) | Not stated | [100,000 errors, 1 million events · no limit · 1 year](https://posthog.com/pricing) | Yes; not stated for free |

Ruled out: [Datadog](https://www.datadoghq.com/pricing/) (free only for basic numbers of 5 servers, kept 1 day) and
[Expo Observe](https://docs.expo.dev/eas/observe/introduction/) (needs an app build, the web is not listed). New Relic was not checked.

**Firebase is not enough:** it doesn't describe following a tap into the server, its browser parts are unfinished, and Android would
wait for a new build. **PostHog** is more generous, but timings need a second library, and its core is counting what people do, which
we promise not to do. It is the second choice; only `lib/measure` and the server's wrapper would change.

**Our versions:** Sentry's React Native package 8.41 [names fixes](https://github.com/getsentry/sentry-react-native/blob/main/CHANGELOG.md)
for React Native 0.88 and Expo Router 58, and [Expo's guide](https://docs.expo.dev/guides/using-sentry/) lists the web. Its
[server package](https://docs.sentry.io/platforms/javascript/guides/firebase/) supports Node 22.

All sources read on 2026-12-29. Not found in them: how the web build's code lines (source maps) are uploaded, and what happens when
the free amount is used up, except that more is [not accepted](https://docs.sentry.io/pricing/quotas/).

## 6. Open questions

1. Sentry's free plan has one login and [no access for programs](https://sentry.io/pricing/). So new errors reach you by email, and
   for the slow list you send me a copy of Sentry's page. Is that all right? **[yes]** If not: PostHog, and slice 1 gets bigger.

## 7. Slices

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | **Measure on the test project.** `lib/measure`, the server's wrapper, all flows, the switch, log levels, the Google alert. The live app sends nothing | First, a report arrives from today's Android build after an over-the-air update. Then: every flow arrives from the Pixel and a browser; a server call is one trace; an error shows its line of code; the secret-words test passes; the switch stops everything; no visible delay with 1,000 tasks | The account | M |
| 2 | **The live app.** Privacy text and Play form, then server, web, and Android over the air | The text was seen by the owner and is published; live reports arrive with allowed fields only | 1 | S |
| 3 | **Native crashes and offline,** with the Android filter | A test crash arrives from the Pixel without private text; an offline report arrives later | 2, the next app build | S |
| 4 | **The slow list.** After a week of live numbers: the slowest flows with their causes, one ticket each | The list is on KD-95 | 2 | S |

**What the owner does by hand.** Before slice 1:

1. Create a free Sentry account and choose the **European Union** as storage location; it
   [can't be changed later](https://docs.sentry.io/organization/data-storage-location/). Developer plan, no card.
2. Add two projects, `app` (React Native) and `server` (Node), and put their DSNs on the ticket. A DSN is the address reports go to
   and is public.
3. Turn on "Prevent Storing of IP Addresses" in the security settings.
4. Create a token for uploading source maps and save it where slice 1 says. It is secret: never on the ticket.

Before slice 2: read the privacy text, and send the changed data safety form in the Play Console.

## 8. Decisions

Each line is also added to features/decisions-log.md when the plan is approved.

- 2026-12-29 · The owner: "Default answers are ok", "Plan looks ok". (1) Measure now, more with the next app build. (2) Reports on by
  default, with a switch. (3) The privacy and data safety texts may change; the owner sees them first. (4) The live server's logs
  may be read, times and errors only. (5) The owner creates the free Sentry account, in the EU.
- 2026-12-29 · The owner prefers existing tools and accepts a free account elsewhere if Firebase isn't enough. So our own
  `recordMeasurements` is dropped, and Sentry comes in slice 1.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | To do | | |
| 2 | | To do | | |
| 3 | | To do | | |
| 4 | | To do | | |

## Changelog

- 2026-12-27 · Draft opened and sent for review.
- 2026-12-29 · The owner's answers recorded. Existing tools compared again; Sentry replaces our own measuring in slice 1.
