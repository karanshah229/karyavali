# KD-51 · Decouple UI

**Task:** KD-51 · **Status:** In review · **Started:** 2026-12-24 · **PR:** [#56](https://github.com/karanshah229/karyavali/pull/56) · **Approved:** (not yet)

**Recommendation:** go for a shared core with a separate, newly designed web app, but in two steps. First separate the
core inside today's app, design the web app's look and layout, and build **two real screens** of it in plain React (slices
1 and 2, roughly three to four weeks). Then compare them with today's and decide: stop, or design and build the rest. Nothing large moves, and the live web app does not change, before
that decision.

**The price of going all the way:** every later feature needs its screens built twice, once for the phone and once
for the web. On recent features that would have meant about **60% more app code**, plus a second set of screen tests, for good.

## 1. Problem

The web app is the phone app shown in a browser through React Native Web. The owner's brief on KD-51: this was done "for
completeness sake"; the other way is to separate the core of the app and build each UI with its own tools: React Native
for phones, standard React for the web, Tauri for the desktop. The task: "Create a plan to move to the second approach of a
decoupled core and design the UI from scratch thinking from a senior UI-UX designer lens".

So there are two parts: the technical split, and a UI designed for the screen it runs on instead of a phone layout
stretched to fit.

What today's approach costs, as far as the repository shows:

- 40 files (2,600 lines) exist only to make the phone app work in a browser, and 18 files contain "if web" checks.
- 8 of the 54 fixes since 17 December name the web in their title, for example links that were not real links (KD-54) and
  focus rings (KD-34). Titles undercount, but the web is not the main source of fixes.
- In return, one set of screens serves both. The first web version and its gap fixes landed in one day (16 December).

## 2. Goals and non-goals

Goals:
- One core (data, offline, rules, texts, formatting) that contains no UI and no React Native.
- A web app in standard React that behaves like a website: real links, text selection, keyboard focus, wide layouts.
- A web and desktop UI designed from scratch for large screens, mouse and keyboard, approved by the owner before it is built.
- The same features, texts, links and account on phone and web. The phone app looks and works as it does today.
- A desktop app that reuses the web app, so it is not a third UI.
- The option to stop after slice 1 or 2 with everything still working.

Non-goals (not built under this RFC):
- Any change to Firestore data, security rules or Cloud Functions, except the one setting that says which web app an account gets.
- New features. The new web app does what today's does, with a new layout and look. Ideas for new features get their own tasks.
- A redesign of the phone app; see "What it means for the phone" in section 4.
- General keyboard shortcuts (K5), an API or MCP: all stay OUT.
- React Native for Windows or macOS, and Mac Catalyst.

Inventory rows touched: K3 (web app: "same Expo code base" would change). A new row is needed for the desktop app.

## 3. What the user sees

| Step | On the phone | On the web |
|---|---|---|
| 1. Separate the core in place | Nothing changes | Nothing changes |
| 2. Design, then two pilot screens | Nothing changes | The live app does not change. The owner first approves mockups; then My Tasks and the task screen exist in the new design on a separate test address with test data |
| **Stop or go** | | **The owner compares the new screens with today's and decides** |
| 3. Move the core | Nothing changes | Nothing changes |
| 4 to 6. Design and build the other screens | New features may arrive more slowly | The owner approves mockups for each group of screens. The live app stays; the test address fills up |
| 7. Switch | Nothing changes | A testing account, then the owner, use it for a week with real data, then `karyavali.web.app` serves the new app. It looks new; the address, links and sign-in are the same |
| 8. Clean up | Nothing changes | Nothing changes |
| 9. Desktop | Nothing changes | A Windows app that opens the web app in its own window |

## 4. Design

### The new UI design

Nothing is drawn yet; this is the plan for the design work. It starts from what people do on a large screen, not from the
phone screens.

**What is designed, in this order:**

| # | Design | Part of | Contents |
|---|---|---|---|
| 1 | Direction | Slice 2a | A short review of today's web app; two different directions for the frame (navigation, list, open task) shown on My Tasks; the owner picks one |
| 2 | Two pilot screens and the basic parts | Slice 2a | My Tasks and the task screen in full, with loading, empty, error and offline states; buttons, rows, menus, dialogs, text boxes |
| 3 | Shell and first-time setup | Slice 4 | Navigation, account, notifications, sign-in |
| 4 | Daily screens | Slice 5 | Projects, all project Views, new task, Search, Inbox, attachment viewer |
| 5 | Remaining screens | Slice 6 | Members, groups, rules, fields, templates, import and export, History, profile, settings |
| 6 | Desktop window | Slice 9 | The web design in a window: smallest size, title bar, notifications |

**Questions the design has to answer** (they are not decided here): should a task open beside the list instead of replacing
it; how to use the width of a 1440 or wider window; what shows on hover, and how the same thing is reached by keyboard and
touch; which dialogs should be menus or edits in place; how dense lists and tables should be.

**Who approves, and when.** A design session does the work and checks it against the list below. **The owner approves on
the KD-51 task**, from pictures and a clickable mockup in `.ai/rfcs/KD-51-decouple-ui/`, as was done for KD-48:

```mermaid
flowchart LR
  A[Two directions] --> B{Owner picks one}
  B --> C[Mockups of the two pilot screens]
  C --> D{Owner approves}
  D --> E[Pilot is built]
  E --> F{Stop or go}
  F -- go --> G[Mockups for the next group]
  G --> H{Owner approves}
  H --> I[Group is built]
  I --> G
```

No screen is built before its mockup is approved.

**What every mockup must keep:**

| Rule | How it is kept |
|---|---|
| Accessibility (WCAG 2.2 A/AA) | Focus order, visible focus, contrast, target size and screen reader names are part of the mockup, then checked by `a11y:web` and a keyboard-only pass on the built screen |
| Light and dark | Every mockup is drawn in both. Colours come from the shared tokens; a changed or new colour has to pass the existing contrast tests |
| 200% text | Each screen is drawn at 1440, 1024 and 390 wide, and shown at 200% zoom. Nothing may be cut off or need sideways scrolling, except boards and tables |
| Words | Texts come from the shared catalogue and follow the glossary. A new word needs a glossary entry and all four languages. Mockups are also checked with German, which has long words |
| Earlier owner decisions | They hold unless the owner changes them. For example the floating "+" (KD-30), the selection bar and no checkbox on hover (KD-48), text box keys (KD-3). A mockup that wants to differ says so and asks |

Approved designs are written into the ux-spec as a web section per screen, so it stays the one spec for both UIs.

**What it means for the phone.** The phone app keeps its design under this RFC. It was designed for phones, and changing
both UIs at once would make the comparison in slice 2 unclear. Phone improvements found on the way become their own
tasks. If the owner wants the phone redesigned from scratch as well, that is a separate RFC after the stop-or-go decision.

### Where the code is today

Measured on 2026-12-25 on `main` at `23c6750`, in `apps/mobile/src` without tests. "UI" is a `.tsx` file or one that
directly imports a React Native or Expo UI module. "Tangled" is other code that reaches a UI file through its imports.

| Kind | Files | Lines | Share |
|---|---|---|---|
| UI | 284 | 46,213 | 55% |
| Clean logic (1,800 of these lines are web-only) | 328 | 35,449 | 42% |
| Tangled logic | 43 | 2,486 | 3% |
| **Total** | 655 | 84,148 | |

**The core is nearly separate already.** The tangles have few causes:

| Cause | Tangled lines | Fix |
|---|---|---|
| `field-format.ts` holds the field icons beside the formatting; History, Table and rules import it | 1,526 | Move the icons to a UI file |
| `phone.ts` asks the native module for the SIM country | 363 | The app passes the country in |
| 25 `index.ts` files that export screens and logic together | 166 | Import the logic directly |
| Contacts, push, attachments and the update prompt | 431 | Case by case; some stay in the app |

Another 16 logic files (2,200 lines) count as UI only because they import a small thing such as `Platform`, `Share` or
`AppState`. They get the same treatment, or stay in the app where they are truly about the device (pickers, push).

### Target

```mermaid
flowchart TB
  shared["packages/shared<br/>domain rules, no dependencies"]
  core["packages/core<br/>data, offline, stores, texts,<br/>formatting, links, colours"]
  fn["functions"]
  mobile["apps/mobile<br/>React Native: Android, iOS"]
  web["apps/web<br/>standard React"]
  desk["apps/desktop<br/>Tauri window around the web app"]
  shared --> fn
  shared --> core
  core --> mobile
  core --> web
  web --> desk
```

- **Rule for the core:** no UI, React Native or Expo imports, enforced by lint. It returns data; each app draws it.
- **Device features are passed in** at start-up: storage, language and clock, build settings, network state, SIM country, Firebase.
- **Firebase:** 39 files import `@react-native-firebase/*`, and the web build already swaps those for the browser SDK.
  Core will import Firebase from **one** module that each app points at its own SDK. Uploads keep their small web
  adapter, because the browser SDK uploads file contents, not paths.
- **Install rule stays:** each project is its own npm project. Core uses the app's own copy of `react`, `zustand` and
  `firebase`; CI checks that both apps' versions fit.
- **Web tools:** Vite, React Router, Tailwind 3 with the shared colours, and shadcn/ui, which the phone's component library
  is modelled on. It is a starting point for the new design, not the design itself. Paths stay exactly as they are, since Android App Links and notifications depend on them.

### Tickets in flight

| Period | What happens to other tickets |
|---|---|
| Slices 1 and 2 | They continue as normal. Slice 1 touches about 60 files in small steps; slice 2 only adds a new folder |
| Slice 3 (the move) | Done in one evening, with as few open branches as possible. A script does the renames, so an open branch can run it too instead of resolving conflicts by hand |
| Slices 4 to 6 | Tickets ship to the phone and the live web app as today. If the screen already exists in the new web app, the same ticket changes it there too. If not, it goes on the feature list, so the new design includes it |
| Last week before the switch | Fixes only |
| After the switch | A ticket is done when both UIs are done. The phone and web parts can be separate slices |

**Why not one of the simpler ways** (the owner asked on 1 January):

| Way | What it means | Why not |
|---|---|---|
| Every new feature in both UIs from now on, then move the old ones | Each ticket costs about 60% more at once | The new UI has no screens to put them in yet, and it may still be a "stop" |
| Move each feature on its own until the new app catches up | Two lists to keep in step | This is what slices 4 to 6 do, but by screen: several features share a screen |
| Stop everything else until it is done | About 3 to 4 months without new features or fixes for daily users | Too long. Fixes can't wait |

So: **today's app goes on as now, and the new web app catches up screen by screen.** The logic of a new feature is written
once, in the core. Its web screen is built twice only when the new app already has that screen.

### Parity check

Nobody switches until the new web app does everything today's does. "Everything" is a list, not a feeling:

1. **The list.** Made in slice 2a from the ux-spec, the browser tests and the code: every screen, action, state and setting
   of today's web app, one line each. Every ticket that changes the web adds or changes its line.
2. **The same tests on both.** `e2e:web`, `gaps:web`, `pair:web` and `a11y:web` run against both apps with the same test
   data. A line is ticked only when a test or a named check by hand passes in the new app.
3. **Same data, both ways.** What one app writes, the other shows and edits: tasks, comments, files, offline changes. So
   anyone can go back at any time.
4. **The switch needs zero open lines.** A line may be dropped only when the owner says so on the ticket.

### Trying it with a testing account (A/B)

Both web apps are live at the same address, and a list of accounts decides who gets the new one. Everyone else notices
nothing.

- **Who:** first the test people on `karyavali-dev`, then one testing account on the live app, then the owner, then
  everyone. Each step is one change of the list, and goes back the same way.
- **How:** both builds are in one hosting deploy. A few lines at the start of the page choose which one to load, from a mark
  this browser keeps; the account's setting sets it after sign-in. The address stays the same, so sign-in, links and unsent
  changes stay too. "Use the old version" in Settings goes back at once.
- **What is compared:** time to the first list, errors, and the owner's own notes, old and new side by side. Time and
  errors need the reports of KD-95.
- **Needs:** one setting per account that only the server can change, so one rule and one function. That is a small
  exception to the non-goal "no change to rules or functions".
- **Not proven yet:** one service worker serving two builds, offline too. Slice 2b tries it on `karyavali-dev` first.

### Replacing the live web app without a break

1. The new app gets its own test address on `karyavali-dev`. That address must be added to the allowed sign-in domains
   and to the download rule in `storage-cors/dev.json`.
2. When every gate passes and the parity list has no open lines, the testing account and then the owner use it for a week
   with real data, at the live address. Everyone else still gets the old app. This only happens with a release that passed
   the gates.
3. `karyavali-dev.web.app` switches first, then `karyavali.web.app`.
4. The old build stays ready for one release. Going back is one hosting deploy.

**Sign-in and unsent changes should survive the switch**, because browsers keep both per address and the address stays
the same. That only holds if the new app keeps the same Firebase settings and SDK version, the same names for local storage
and waiting uploads, and the same `/sw.js` path. It is reasoned from the code, not tried, so slice 7 tests it in both
directions: signed in, offline with a queued edit and a waiting upload, then switched, then switched back.

### Sign-in, offline and notifications

| | Phone | New web app | Desktop |
|---|---|---|---|
| Sign-in | As today | Phone and SMS with the invisible reCAPTCHA, as today | The same page in a window. **Not yet proven**; test numbers skip the check, so it needs one real number on dev |
| Offline | As today | Same browser cache; the service worker saves the app's files | Same as web, once opened online |
| Notifications | As today | Browser push, as today | Only while the app runs |

### Tests and gates for the new web app

- **Core:** today's logic tests move with the code. 89 of the 188 test files touch only clean logic; more follow after slice 1.
- **Existing browser checks are reused:** `e2e:web`, `gaps:web`, `pair:web` and `a11y:web` run against an address and find
  things mostly by test id and role. The new app keeps the ids, but where the new design changes the path to
  something, those steps are rewritten. That is more work than for a copy of today's layout.
- **Accessibility:** zero axe violations (WCAG 2.2 A/AA) on every main screen, light and dark, wide and narrow, plus a
  manual pass with keyboard only and at 200% zoom. A slice does not finish without it.
- **Design:** each built screen is compared with its approved mockup, light and dark, before it counts as done.
- **Also:** component tests, Safari's engine, and all four languages through the shared texts.
- **Phone:** the current gates run on slices 1, 3 and 8, the ones that touch its code.

### Releases

- **Phone:** unchanged. Core is JavaScript, so it still reaches phones over the air.
- **Web:** hosting deploy, dev first. At the switch, `firebase.json` points at `apps/web/dist`.
- **CI:** gains `packages/core` and `apps/web`.
- **Desktop:** loads the hosted web app, so web fixes need no new installer. The first version is unsigned and Windows shows
  a warning; signing costs money and can wait for a public release.

### What it costs

**Ongoing.** In the 50 feature commits since 18 December, 11,200 of the 18,100 new lines of app, shared and server code
(62%) were UI. A second UI of similar size means about 1.6 times the code per feature. Logic, texts and server work are
not repeated. Screen tests, checks in light, dark and large text, and the owner's own review are. With two different designs, a
feature that changes screens also needs a phone and a web mockup. The 60% does not include that design work.

**One time.** These are estimates. They are based on this repository's own pace: the whole app, with 46,000 lines of UI,
was built in 27 days by the owner with agents. The features are settled, but the design is new, and the work shares its
time with other tickets. The design figures are a judgement, since there is no earlier redesign here to measure. The
owner's review time is likely to be the limit, not the writing: there are at least five design approvals on the way.

| Part | Estimate | Confidence |
|---|---|---|
| Slices 1 and 2, up to the decision | 3 to 4 weeks, of which about 1 is design | Medium |
| Slices 3 to 8, with 5 and 6 side by side | 8 to 13 weeks, of which 2 to 3 are design | Low; the pilot replaces this number |
| Slice 9, desktop | About 1 week | Low until sign-in is proven |

Without a new design (question 5 answered "no") it would be about 2 to 3 weeks and 6 to 10 weeks.

Running costs hardly change: one more static site on Firebase Hosting, and the same reads and writes.

### What could go wrong

| Risk | What we do |
|---|---|
| The rebuild stalls half way and two web apps have to be maintained | The decision after slice 2; the live app is only replaced when everything is there |
| Phone and web drift apart. They will look different on purpose, so mistakes are harder to spot | One ux-spec with a web section per screen; the same words, colours, icons and Status names; "done" means both |
| The design goes round in circles | Two directions, one choice, then one screen group at a time. Open points are numbered with a default |
| The new design turns into new features | The non-goals; new ideas get their own tasks |
| People who use the web app today have to relearn it | The owner's week on the preview address, and a short note to the circle before the switch |
| Someone loses unsent changes at the switch | The two-way test above, on dev first |
| The move breaks open branches or the phone app | A quiet evening, a script, and the full phone gates before release |
| Features or small behaviours get lost in the new design (Back closes a dialog, unsaved-change warnings, paste, offline uploads) | `gaps:web` already covers many; the feature list names the rest, screen by screen, and each mockup is checked against it |
| Sign-in fails inside Tauri | Tried in slice 2, long before the desktop slice |

## 5. Options considered

| Option | One-time cost | Cost per feature | Verdict |
|---|---|---|---|
| A. Leave everything as it is | None | None | Works. The web keeps feeling like a phone app in places |
| B. **Middle road:** separate the core in place (slice 1), then redesign and rewrite only weak web screens in standard React inside today's app | About a week, then days per screen, plus its design | Only for the rewritten screens | **Best value if only a few screens bother the owner.** React Native Web stays underneath |
| C. Middle road, but also move the core to its own package and stop there | About a week more than slice 1 | None | Not worth it alone: the lint rule gives most of the benefit, and a package only pays off with a second app |
| D. Full separation, committed to now | 3 to 4 months | About 60% more app code | Commits before anyone has seen the difference |
| E. **Full separation with a decision after two screens** | The same as D, but only 3 to 4 weeks at risk | As D after a "go"; none after a "stop" | **Recommended** |
| F. Tauri around today's web app | About a week | None | Possible at any time if the desktop app is the real wish |
| G. Full separation that copies today's screens, redesign later | 2 to 3 months, then the redesign on top | As D | Builds most screens twice, and the comparison would show little difference. Not what the brief asks |

**Is the middle road better?** On cost alone, yes: B gives a clean core and fixes the worst screens for a fraction of the
price. It does not give a web app designed as a whole for large screens. E starts with the same work as B, so choosing E now does
not rule out B. The decision after slice 2 is really a choice between B and the full plan.

### The stop-or-go decision

**Go** if all four are true:
1. The owner, using both side by side, clearly prefers the new screens for daily work.
2. The two screens took about as much code as their React Native versions or less, and the time they took, design
   included and scaled to all 42 screens, is acceptable.
3. The pilot needed no React Native inside the core, and passes the accessibility gate.
4. The owner accepts building every feature's screens twice from then on.

**Otherwise stop:** keep slice 1, delete the pilot, and use option B for the screens that matter. The approved designs can
still be used there.

The comparison mixes two things: a new design and new technology. If the owner likes the design but the cost is too high,
option B is the answer, because it can deliver much of the design on today's base.

## 6. Open questions

1. Start slices 1 and 2 only, and decide on the rest after comparing the two screens? **Default: yes.**
2. What matters most: a better web app, a desktop app, or cleaner code? It decides how to judge the pilot.
   **Default: a better web app.** If it is the desktop app, option F is much cheaper; if cleaner code, slice 1 is enough.
3. Are My Tasks and the task screen the right two to compare? **Default: yes**; one is a simple list and the other is the
   most complex screen. Name another if it bothers you more, such as the Board.
4. If it is a "go", is the desktop app for Windows only, and after the web switch? **Default: yes.** macOS needs a paid
   Apple developer account.
5. Should the two trial screens get a new design made for the web? **Default: yes.** The owner then compares a web design,
   not a copy of the phone's. "No" saves about a week before the decision, and the pilot then shows only the technical
   difference. The default leaves the phone's design as it is.
6. Which account tries the new web app first on the live app? **Default: a separate testing account** that the owner
   creates, then the owner's own.

## 7. Slices

Sizes: S is up to a week, M is one to two weeks, L is two to five weeks, design included. All are estimates.

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | Separate the core in place, inside `apps/mobile` | Lint refuses UI imports in core folders; the tangles above are gone; Firebase comes from one module; phone gates, `e2e:web` and `gaps:web` pass with no visible change. Ships as a normal release | none | S |
| 2a | Design: direction, then My Tasks and the task screen for the web | The owner picks a direction and approves the mockups on the task; they meet every rule in "What every mockup must keep". Documents only | none; can run beside 1 | S |
| 2b | Pilot: the two approved screens in `apps/web`, with sign-in, on a test address (dev only) | Both match the mockups and work with test data, offline too; zero accessibility violations; light, dark, wide, narrow, 200% zoom; sign-in tried in a Tauri window; lines, hours (design apart from building) and download size written into this RFC | 1, 2a | M |
| | **Stop or go: the owner decides on the ticket** | | | |
| 3 | Move the core to `packages/core` | Same checks as slice 1, plus the core's own tests in CI; no visible change | go | S |
| 4 | Web base, designed then built: shell, navigation, first-time setup, Back, service worker, notifications | Mockups approved first; opens and reloads offline; matching `gaps:web` steps and `pair:web` push pass on the test address | 3 | M |
| 5 | Daily screens, designed then built: Projects, all project Views, new task, Search, Inbox, attachment viewer | Mockups approved first; matching `e2e:web` steps, updated for the new design, and the accessibility gate pass; feature list ticked per screen | 4 | L |
| 6 | Remaining screens, designed then built: members, groups, rules, fields, templates, import and export, History, profile, settings | As slice 5; nothing is left on the feature list | 4 | L |
| 7 | Switch the live web app | All four browser gates pass; no open line on the parity list; a week with the testing account and the owner; sign-in, queued edits and uploads survive the switch and the way back; dev, then prod | 5, 6, KD-95 for the numbers | M |
| 8 | Remove React Native Web from `apps/mobile` | Web-only files and settings gone; phone gates pass; one release after slice 7 | 7 | S |
| 9 | Desktop app for Windows | Installs, signs in with a real number, reopens offline, shows a notification while running | 7 | S |

Slices 1, 3, 7, 8 and 9 reach users; 2b, 4, 5 and 6 are released to the test address only, and 2a is documents. "Feature list"
means everything today's web app can do, not how it looks.

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

- None yet.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | Not started | | Waits for approval |
| 2a | | Not started | | |
| 2b | | Not started | | |
| 3 to 9 | | Not started | | Only after a "go" |

## Changelog

- 2026-12-24 · First draft, as `engineering/decoupled-ui-plan.md` under the old number KD-50.
- 2026-12-25 · Rewritten as this RFC and checked against the code. Main corrections:
  - All measurements redone on today's code (84,000 lines; the draft said 79,000).
  - History sentences already return data, not UI elements. What tangles them is the field icons, a much smaller fix.
  - Core no longer switches to the browser SDK's types with a swap on the phone. One Firebase module per app does the same
    with less risk to the phone.
  - The pilot now comes before the core moves to its own package, so a "stop" wastes no move.
  - The time estimate went from 3 to 5 months, given without a basis, to 2 to 3 months based on this repository's pace.
- 2026-12-25 · Added the new UI design, which the first version left out: it quoted only half of the brief and listed a
  redesign as a non-goal. Slice 2 is split into design (2a) and pilot (2b), slices 4 to 6 design before they build, question
  5 is new, and the estimate goes from 2 to 3 months to 3 to 4 months. The phone keeps its design.
- 2027-01-01 · After the owner's questions: why other tickets go on as now, a parity list that must be empty before the
  switch, and both web apps live side by side for chosen accounts. Question 6 is new.
