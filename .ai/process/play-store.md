# Google Play release (KD-36)

What Play Console asks for, with Karyavali's answers taken from the code (22 Dec 2026, version 0.7.0; the owner's answers on KD-36 the same day). It follows LendShelf's `docs/release/PLAY-STORE.md`, the owner's other app in the same personal developer account, which is already in closed testing. Check every answer against the app before submitting: Play rejects apps whose Data safety form or permissions don't match what the app does. Change this file in the same commit as any change to data collection, permissions or the public pages.

## State

| Item | State |
|---|---|
| App id | `com.karyavali.app`, the id the prod APK already uses. Not checked on Play: LendShelf found `com.lendshelf.app` taken and had to use `com.karanshah229.lendshelf`. If Play says the id is taken, the app id has to change in `app.config.ts`, both Firebase projects (new Android app registrations, new `google-services.json`) and the Maestro `appId`s |
| App Bundle | EAS Build `prod` profile: `npm run build:eas:prod` (in `apps/mobile`), signed with the upload key from EAS remote credentials (below) |
| App name | "Karyavali: Task tracker" (owner, 2026-12-22) |
| Account deletion | In the app (Settings › Delete account, KD-36) and on the web page by email |
| Public pages | Privacy policy, terms and account deletion in `apps/mobile/public/`, served by the web app's Firebase Hosting (below). Checked on a karyavali-dev preview channel (https://karyavali-dev--kd36-legal-ufqvwma9.web.app/privacy, until 29 Dec 2026); the live dev and prod sites are not redeployed yet |
| Store graphics | `.ai/process/store/` (below) |
| Play Console | Created by the orchestrator in the owner's Chrome. Steps: *Play Console checklist* at the end |

## App Bundle and signing

- `npm run build:eas:prod` (in `apps/mobile`) builds the App Bundle on EAS (`eas.json` profile `prod`: `app-bundle`, channel `prod`, `APP_ENV=prod`, Node 24.12, all ABIs; apps/mobile/README.md → *EAS builds*). Download the `.aab` from the EAS build page. EAS keeps the versionCode (`appVersionSource: remote`, one more on every `prod-apk` / `prod` build), so every upload is higher than the last.
- It is signed with the **upload key** that EAS holds as remote credentials (`upload-key`), the same key that signs the sideloaded prod APKs: SHA-1 `B0:F2:FA:B4:02:6C:30:63:5E:D1:74:E2:2D:3B:A2:CE:B1:F9:31:43`, SHA-256 `70:D4:01:E9:E5:14:FB:84:2E:49:87:2A:79:03:D2:1A:B2:66:A7:8C:20:94:6B:11:3E:15:91:90:A2:45:CC:4C` (`CN=Karyavali, O=Karyavali, C=IN`). Check a bundle with `keytool -printcert -jarfile <file>.aab`.
- Runtime version = app version (`appVersion` policy): a bundle of 0.7.0 takes the same `update:prod` over-the-air updates as the sideloaded 0.7.0 APKs. A native change (permissions, plugins) needs a new `version`.
- Local fallback (no EAS): `npm run build:android:prod:aab` (JDK 21 for that command) runs `prebuild --clean` with `APP_ENV=prod` and `gradlew bundleRelease` for `armeabi-v7a`, `arm64-v8a` and `x86_64`, signed with the local copy of the upload key (`~/.karyavali`), into `build/karyavali-prod-<version>.aab`. Bump `versionCode` past EAS's first (`npx eas build:version:get -p android`).

### Play App Signing

Play re-signs what it delivers with an **app signing key**. **Decided (owner, 2026-12-22, as LendShelf): Google makes the app signing key.** The upload key stays ours. Copies from Play are signed with Google's key, so a phone with the sideloaded prod APK uninstalls it once before installing from Play (sync first: tasks are in the account; only unsynced changes on that phone would be lost).

Then Play Console → Test and release → App integrity → App signing shows the **app signing key certificate** (SHA-1 and SHA-256). The orchestrator copies them into karyavali-prod (owner approved):

1. Firebase console → karyavali-prod → Project settings → Android app `com.karyavali.app` → Add fingerprint: add the app signing key's SHA-1 and SHA-256 (keep the upload key's). Download the new `google-services.json` into the git-ignored `apps/mobile/firebase-config/prod/`. Phone sign-in on Play installs fails without this.
2. Task links: **done (KD-36)**: `CERTIFICATES.prod` in `apps/mobile/scripts/build-web.mjs` lists the upload key `70:D4:…:CC:4C` first, then Play's app-signing SHA-256s: current classical key `08:56:82:98:37:B2:FE:47:54:20:96:B2:0B:89:92:1A:A2:A2:DA:90:2B:A3:35:CE:BD:82:6C:E2:96:F6:AE:B1`, current post-quantum key `8D:B9:AA:26:76:2F:21:51:D2:ED:A9:E4:9E:45:58:53:7A:44:AC:01:8E:A4:93:AC:BF:D9:7D:6A:9E:5D:18:5F`, and the earlier key `48:8E:5A:92:B7:1A:62:4C:68:F4:F0:B6:44:32:F9:FE:24:F2:75:19:0A:7A:B3:36:1F:98:D3:1B:DD:0E:42:9D` (the one Play's own Digital Asset Links snippet lists). They go live with `npm run build:web:prod` and a prod hosting deploy, so `https://karyavali.web.app/.well-known/assetlinks.json` lets Play installs open task links. The orchestrator added all three (SHA-1 and SHA-256) to the karyavali-prod Firebase Android app (step 1).
3. App Check (decisions-log 2026-12-09) can only use Play Integrity for copies from Play. Turning it on is a separate change, after the circle has moved from the sideloaded APK to Play.

## Public pages

Static HTML in `apps/mobile/public/` (copied into the web build by `expo export`), served by the web app's Firebase Hosting through rewrites in `firebase.json` (dev and prod targets).

| Page | Dev | Prod (Play Console) |
|---|---|---|
| Privacy policy | https://karyavali-dev.web.app/privacy | https://karyavali.web.app/privacy |
| Terms of use | https://karyavali-dev.web.app/terms | https://karyavali.web.app/terms |
| Delete your account | https://karyavali-dev.web.app/delete-account | https://karyavali.web.app/delete-account |

- The app's Welcome footnote and Settings → About now open these pages (`src/constants/links.ts`, `WEB_ORIGIN/privacy` and `/terms`) instead of the GitHub files. Deploy prod hosting with the release that carries this change, or the links show the web app's "not found" screen.
- `PRIVACY.md` and `TERMS.md` at the repository root are the same text in short. Change them together.
- Deploy: `npm run build:web` then `firebase deploy --only hosting:dev --project karyavali-dev`; for prod, `npm run build:web:prod` then `firebase deploy --only hosting:prod --project karyavali-prod`, with the release.
- **Owner decisions in the text** (as LendShelf; approved on KD-36, listed at the end): the contact address `karanshah229+karyavali@gmail.com`; "not meant for children under 13" and "at least 13" in the terms; account deletion in the app (Settings › Delete account) or by email "within 30 days"; what deletion removes and keeps.

## Data safety form

The app has no ads, analytics, crash reporting or other tracking SDKs (only Firebase Auth, Firestore, Realtime Database, Functions, Storage and Messaging). All traffic is HTTPS.

| Question | Answer |
|---|---|
| Does the app collect or share any of the required user data types? | Yes |
| Is all user data encrypted in transit? | Yes |
| Do you provide a way for users to request that their data is deleted? | Yes: in the app (Settings › Delete account) and at the delete-account URL (by email) |

### Data types

"Shared" means sent to a third party. Showing a task to the people in its project happens because the user chose to, and Firebase acts as a service provider, so Play counts neither as sharing. Handing a task's text to WhatsApp is a transfer the user starts and expects, which Play also doesn't count. **No data type is shared.**

| Category › Type | Collected | Required or optional | Processed ephemerally | Purposes | What it is in Karyavali |
|---|---|---|---|---|---|
| Personal info › Name | Yes | Required | No | App functionality, Account management | Profile name (`people`, `peoplePublic`) |
| Personal info › Phone number | Yes | Required | No | App functionality, Account management | Sign-in number; also the numbers of people you add by hand or invite |
| Personal info › User IDs | Yes | Required | No | App functionality, Account management | Firebase user id and person id |
| Photos and videos › Photos | Yes | Optional | No | App functionality | Profile photo (`avatars/`), photo attachments (re-encoded, no EXIF) |
| Audio files › Voice or sound recordings | Yes | Optional | No | App functionality | Voice notes (from 0.8.0, KD-87): recorded only after "Record voice note", uploaded only after "Add", kept with the task |
| Files and docs › Files and docs | Yes | Optional | No | App functionality | Task attachments, CSV/JSON files you import |
| Contacts › Contacts | Yes | Optional | No | App functionality | Numbers sent for matching (non-matches not stored); names and numbers of matched contacts saved to your private area while "Names on the web app" is on; people added by hand |
| Messages › Other in-app messages | Yes | Optional | No | App functionality | Task comments, replies, @mentions, reactions |
| App activity › App interactions | Yes | Required | No | App functionality | History of every change to a task; who has a task open (Realtime Database presence, removed when it closes) |
| App activity › Other user-generated content | Yes | Required | No | App functionality | Projects, statuses, tasks, notes, checklists, tags, time spent, relations, rules, templates, saved filters, WhatsApp templates |
| Device or other IDs › Device or other IDs | Yes | Required | No | App functionality | FCM push token, platform and app version per device (stored only after notifications are allowed); the Firebase installation ID that the Messaging SDK creates on every install |

Not collected: location (the time zone for reminders is not location data in Play's sense), email, financial info, health, calendar (due dates are typed in the app, the device calendar is never read), web browsing, installed apps (the `whatsapp` package query only checks whether WhatsApp is there), search history (search runs on the device), and app info and performance.

**Check before submitting:** Firebase publishes the answers its SDKs need on its page "Data disclosure for Google Play's data safety section". Auth processes the phone number, IP address and user agent to block abuse; Messaging uses the installation ID and token. Add anything that page lists for Auth, Firestore, Realtime Database, Functions, Storage and Messaging.

## Permissions

From the manifest of the prod bundle (`apps/mobile/android/app/build/intermediates/bundle_manifest/release/processApplicationManifestReleaseForBundle/AndroidManifest.xml` after the build), 22 Dec 2026.

Target SDK 36, min SDK 24 (meets Play's target API level rule).

| Permission | Comes from | Why | Play declaration |
|---|---|---|---|
| `READ_CONTACTS` (dangerous) | expo-contacts | Find the people in your contacts who are on Karyavali | No form. The first-time setup slide "Find people in your contacts" says what is sent and saved before Android's prompt (ux-spec O6), which is Play's prominent disclosure. Keep that slide as it is |
| `CAMERA` (dangerous) | expo-image-picker | Take a profile photo or a photo to attach to a task | None |
| `RECORD_AUDIO` (dangerous, from 0.8.0) | expo-audio | Record a voice note (KD-87). Asked at the first "Record voice note", after a line that says what it is for | None found: Google's page on permissions doesn't mention the microphone. Look again in Play Console when uploading |
| `POST_NOTIFICATIONS` (dangerous) | `app.config.ts` | Assignments, mentions, comments, status changes, reminders | None |
| `WRITE_EXTERNAL_STORAGE`, only up to Android 12 | expo-media-library | "Save to device" on Android 12 and older, and the camera on Android 9 and older | None |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `WAKE_LOCK`, `VIBRATE`, `MODIFY_AUDIO_SETTINGS` (from 0.8.0) | React Native, NetInfo, Firebase, expo-haptics | Sync, offline state, haptics | None (normal permissions) |
| `c2dm.permission.RECEIVE`, `gsf.permission.READ_GSERVICES` | Firebase Messaging | Push notifications | None |
| `BIND_GET_INSTALL_REFERRER_SERVICE` | expo-application (Install Referrer library) | Not used by the app's code | None |
| `com.karyavali.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | AndroidX | Internal, signature-only | None |

Removed with `blockedPermissions` in `app.config.ts`, and absent from the bundle: `SYSTEM_ALERT_WINDOW`, `WRITE_CONTACTS`, `READ_PHONE_STATE`, and (KD-36) `READ_EXTERNAL_STORAGE` and `READ_MEDIA_VISUAL_USER_SELECTED`, which expo-media-library declares but "Save to device" never asks for (it only writes; photos and files are picked with the system picker). Never present: `com.google.android.gms.permission.AD_ID`, `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` (so no Photo and video permissions declaration), foreground services (background recording and playback of expo-audio and expo-video are switched off for this), exact alarms, full-screen intents, `QUERY_ALL_PACKAGES` (the WhatsApp check is a `<queries>` entry for one package).

## App content

| Section | Answer |
|---|---|
| Privacy policy | https://karyavali.web.app/privacy |
| App access | "All or some functionality is restricted": everything needs sign-in with a phone number and an SMS code. Reviewer sign-in: the prod test number **+91 90000 00020** with a fixed code (decisions-log 2026-12-22; no SMS is sent). The code is only in the git-ignored `apps/mobile/firebase-config/TEST-NUMBERS.md` of the main checkout: type it into Play Console, never into this repository. Instructions in the checklist (step 2.2) |
| Ads | No ads |
| Advertising ID | Not used. The app doesn't use the advertising ID and the merged manifest doesn't have `com.google.android.gms.permission.AD_ID` |
| Content rating | IARC questionnaire, category "All other app types" (as LendShelf). Yes to: users interact, users share content with each other (tasks, comments, attachments with the people in a project). No to: violence, sexual content, bad language, drugs, gambling, location sharing, digital purchases. LendShelf's similar answers gave 12+ (IARC), Teen (ESRB), PEGI parental guidance, "Users interact" |
| Target audience | 18 and over (as LendShelf). The app is India-only, and India's data protection law (DPDP Act) treats anyone under 18 as a child whose data needs verifiable parental consent, which the app doesn't collect; Play also brings in the Families policy for any group under 18. Not appealing to children. Terms and privacy keep "at least 13" / "not meant for children under 13", as LendShelf does |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Data safety | As above |
| Account deletion | Yes, in the app and at https://karyavali.web.app/delete-account. See below |

### Account deletion

Play asks apps that create accounts for a way to start deletion inside the app **and** a web link. Both exist (KD-36, decisions-log 2026-12-22):

- **In the app:** Settings › Delete account (ux-spec P17) shows what happens to each project, asks for the typed word DELETE and calls the `deleteAccount` callable, which deletes the account and its data at once and signs the person out (data-model "Delete account"). Same on the web app.
- **On the web:** https://karyavali.web.app/delete-account explains the in-app path and, for people who can't sign in any more, deletion by email within 30 days. Those requests are carried out by hand on karyavali-prod with the same steps as the `deleteAccount` callable (owner approves each one).
- **Data safety answers:** deletion is available; what is deleted (account, profile, number, private lists, Personal project and unjoined projects, files) and what is kept (tasks, comments and time in shared projects, shown as "Someone") match the page.

## Store listing (draft)

Words follow `.ai/product/glossary.md` (Project, Task, View, Status, Relations, Linked task, History, People, Share).

**App name** (30 characters max): `Karyavali: Task tracker` (23; owner, 2026-12-22).

**Short description** (80 characters max):

> Plan projects and tasks with the people you know. Free, open source, no ads. (76)

**Full description** (4,000 characters max):

> Karyavali is a task app for planning things together with the people you know: a home move, a family trip, a small business or a side project.
>
> Sign in with your phone number. Find the people in your contacts who use Karyavali, add a project, and give them tasks. No email, no passwords, no team set-up.
>
> Projects your way
> • Look at a project as a Board, List, Table, Calendar or Swimlanes View.
> • Name your own statuses, and drag tasks between them.
> • Tags, priority, due dates, start dates and repeating tasks.
> • Subtasks, a checklist inside a task, and Relations such as "blocked by".
> • Templates to start a project in one tap, and rules that move, tag or assign tasks for you.
>
> Work with people
> • Add people as Owner, Member or Viewer, or give someone a single task.
> • Comment on a task, reply in threads, @mention people and react.
> • Attach photos, files and voice notes.
> • Every change is kept in the task's History: who did what, and when.
> • Show a task from one project in another as a Linked task.
> • Share a task summary over WhatsApp, with your own message templates.
>
> Stay on top of things
> • My Tasks gathers everything assigned to you across projects.
> • Reminders before due dates, an Inbox for mentions and changes, and an optional daily summary.
> • Search across all your projects, and save the filters you use often.
> • Log time spent on a task.
>
> Made for everyday use
> • Works offline and syncs when you're back online.
> • The same account on the web at karyavali.web.app.
> • English, Hindi, French and German.
> • Light and dark themes, and large text support.
> • Import tasks from a Jira CSV export, and export your projects as CSV or JSON.
>
> Private by design
> • Contact numbers are only checked against Karyavali users; numbers that match no one are not stored.
> • Other people see your number masked, unless they already have it saved.
> • No ads, no trackers, and we never sell your data.
> • Free and open source under the MIT License.

(1930 characters)

**Category:** Productivity. **Tags:** Productivity, To-do list, Task management (pick what Play offers).

**Contact details:** `karanshah229+karyavali@gmail.com` (required, shown on the store page) and, optionally, the website `https://karyavali.web.app`.

### Graphics

Made by a script, so they can be redone after a redesign:

1. `npm run build:web` (dev), then `npm run store:graphics -- --capture` (both in `apps/mobile`). It signs in to the dev web app as test user 3 at a Pixel 6a-sized viewport (411×914, 2.625×), adds the demo projects "Moving house" and "Family trip" the first time, and saves the screens to `.ai/process/store/raw/`. Only the demo project is captured: the test account also holds other test projects, so Projects, My Tasks, Search and Inbox are left out. It never opens Settings, People, Members or a profile, so no phone number is on screen.
2. The same run (or `npm run store:graphics` alone) renders the icon, the feature graphic and the captioned screenshots into `.ai/process/store/`. Captions and demo data are at the top of `scripts/store-graphics.mjs`.

| Asset | Size | File |
|---|---|---|
| App icon | 512×512 PNG | [store/icon-512.png](store/icon-512.png) |
| Feature graphic | 1024×500 PNG | [store/feature-graphic.png](store/feature-graphic.png) |
| Phone screenshots | 2–8, 9:16, 1080×1920 with a caption | `store/screenshot-1.png` to `screenshot-5.png`, in upload order: Board, task, List, Calendar, Table |

The screenshots are web captures at a phone size: the same screens as the Android app, without Android's status and navigation bars. AI asset declaration: "Don't label" (script renders and real captures).

## Release track

- The developer account is **personal** (same as LendShelf). Personal accounts created after November 2023 must run a closed test with **at least 12 testers opted in for 14 days in a row** before they can apply for production. Plan for the owner's circle (12 or more Google accounts) to opt in through the closed-testing link and keep the app installed for 14 days.
- Track: Closed testing, a track named like LendShelf's ("Alpha"), countries: India only (sign-in SMS is allowed to India only on prod). Testers: an email list "Karyavali testers" with only the owner's account for now (as LendShelf), and the feedback email `karanshah229+karyavali@gmail.com`. More testers (12 or more for the production gate) are added by the owner later.
- Release notes (en-IN or en-GB, under 500 characters), e.g. "First release on Google Play. Projects, tasks and Views (Board, List, Table, Calendar, Swimlanes), comments, attachments, reminders and sharing over WhatsApp."
- Each later release: JavaScript-only fixes reach Play installs through `npm run update:prod` like the sideloaded ones. A native change bumps `version`, then `npm run build:eas:prod` and upload the new AAB to the same track; deploy hosting and functions as usual.
- **Critical fix in the release (KD-67)?** Then, before `npm run update:prod`, raise `extra.criticalUpdate` in `apps/mobile/app.config.ts` by 1 and commit it with the release. Phones that run a lower number get the "Update ready" sheet once the update is downloaded (ux-spec 12.17); all other updates stay silent.
  - Critical means: data loss; a security or privacy problem; a crash or being unable to sign in; an app version that no longer works with the server. Nothing else.
  - Never lower the number or set it back to 0: later releases keep it, so someone who missed the critical update is still asked.
  - Rolling back a critical update that turned out bad: publish the fix as a new update with the number raised again. Republishing an older group brings back its lower number, so nobody is asked.
  - It works from the first update that contains KD-67. It cannot ask for a new Play Store version (a native change).

## Play Console checklist

For the orchestrator, in the owner's Chrome, signed in to Play Console with the personal developer account that has LendShelf. Stop and ask the owner at every step marked **owner**. Never enter a password, payment detail or verification code; leave those to the owner.

Before starting: prod has the KD-36 rules, indexes and functions (`deleteAccount` and the changed triggers) and hosting with the public pages (`npm run build:web:prod`, `firebase deploy --only hosting:prod --project karyavali-prod`), and the three prod URLs open; phones on 0.7.0 have the delete-account screen through `update:prod`; the AAB is built with `npm run build:eas:prod` from the release commit.

1. **Create app** (All apps → Create app): name "Karyavali: Task tracker", default language English (United Kingdom) or English (India), App, Free; tick the declarations (Developer Program Policies, US export laws) — **owner** accepts them. If Play says `com.karyavali.app` is taken, stop: the app id has to change (see *State*).
2. **App content** (Policy and programs → App content), in this order:
   1. Privacy policy: `https://karyavali.web.app/privacy`.
   2. App access: "All or some functionality is restricted". Instructions: "Tap Continue, keep India (+91) as the country, enter 90000 00020, tap Send code, then enter the code <code from TEST-NUMBERS.md>. Tap Not now on the setup screens. The account has a sample project." The code is typed here only, never into the repository. The **owner** signs in once with that number on prod and adds the sample project (never seed prod from scripts).
   3. Ads: No.
   4. Content rating: start the questionnaire with the contact email, category "All other app types", answers as in *App content*; save, check the ratings and submit.
   5. Target audience and content: 18 and over; not appealing to children.
   6. News apps: No. Government apps: No. Financial features: none. Health apps: none.
   7. Advertising ID: No.
   8. Data safety: answers in *Data safety form* (data types table, nothing shared, encrypted in transit, deletion yes: in the app and at the URL); account creation yes; delete-account URL `https://karyavali.web.app/delete-account`. Check the Firebase data disclosure page first.
3. **Store settings** (Grow users → Store presence → Store settings): category Productivity, tags; contact email `karanshah229+karyavali@gmail.com`, website `https://karyavali.web.app`.
4. **Main store listing**: app name, short and full description from *Store listing*; upload `.ai/process/store/icon-512.png`, `feature-graphic.png`, `screenshot-1.png` to `screenshot-5.png` in order (phone screenshots). AI asset declaration: "Don't label". Save.
5. **Closed testing track** (Test and release → Testing → Closed testing): create "Alpha"; Countries/regions: India; Testers: email list "Karyavali testers" with the owner's account only (as LendShelf); feedback email `karanshah229+karyavali@gmail.com`.
6. **Create release** on that track: Play App Signing with the key Google makes (decided); upload the `.aab` from the EAS `prod` build (the file picker needs the owner or the file-upload tool); release name `<version> (<versionCode>)`; release notes from *Release track*. Fix every error Play shows; warnings about deobfuscation files and native debug symbols can stay.
7. **App signing fingerprints**: Test and release → App integrity → App signing: copy the app signing key's SHA-1 and SHA-256, then do *Play App Signing* steps 1 and 2 (karyavali-prod Firebase fingerprints and `google-services.json`, `assetlinks.json`) before testers install.
8. **Send for review**: Publishing overview → Send changes for review. Review of a new app takes from a few hours to several days.
9. After approval: copy the closed-testing opt-in link (Testers tab) for the owner. Testers with the sideloaded APK uninstall it first (Play copies are signed with Google's key). The 14-day production clock starts once 12 testers are opted in.

## Owner decisions

All answered on KD-36 (2026-12-22, decisions-log): "follow how LendShelf has done it".

| Question | Answer |
|---|---|
| Reviewer sign-in | Prod test number +91 90000 00020 with a fixed code (code only in the git-ignored TEST-NUMBERS.md); added on prod by the orchestrator |
| Play App Signing key | Google makes it; sideloaded phones uninstall once |
| In-app account deletion | Built: Settings › Delete account (P17, `deleteAccount`) |
| Contact email | `karanshah229+karyavali@gmail.com` on the pages and the listing |
| Deletion by email | "Within 30 days", for people who can't sign in |
| Minimum age | Terms and privacy: 13 ("not meant for children under 13"); Play target audience 18 and over (India's DPDP Act treats under-18s as children needing parental consent; no Families policy) |
| App name | "Karyavali: Task tracker" |
| Testers | Closed testing, India, email list with the owner only for now |
| Invite link | Still GitHub releases (`LINKS.appLink`); switch to the Play page once the app is in production |
