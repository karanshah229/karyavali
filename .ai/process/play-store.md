# Google Play release (KD-36)

What Play Console asks for, with Karyavali's answers taken from the code (22 Dec 2026, version 0.6.1, versionCode 8). It follows LendShelf's `docs/release/PLAY-STORE.md`, the owner's other app in the same personal developer account, which is already in closed testing. Check every answer against the app before submitting: Play rejects apps whose Data safety form or permissions don't match what the app does. Change this file in the same commit as any change to data collection, permissions or the public pages.

## State

| Item | State |
|---|---|
| App id | `com.karyavali.app`, the id the prod APK already uses. Not checked on Play: LendShelf found `com.lendshelf.app` taken and had to use `com.karanshah229.lendshelf`. If Play says the id is taken, the app id has to change in `app.config.ts`, both Firebase projects (new Android app registrations, new `google-services.json`) and the Maestro `appId`s |
| App Bundle | `npm run build:android:prod:aab` → `apps/mobile/build/karyavali-prod-<version>.aab` (git-ignored), signed with the upload key (below) |
| Public pages | Privacy policy, terms and account deletion in `apps/mobile/public/`, served by the web app's Firebase Hosting (below). Checked on a karyavali-dev preview channel (https://karyavali-dev--kd36-legal-ufqvwma9.web.app/privacy, until 29 Dec 2026); the live dev and prod sites are not redeployed yet |
| Store graphics | `.ai/process/store/` (below) |
| Play Console | Nothing created yet. Steps: *Play Console checklist* at the end |

## App Bundle and signing

- `npm run build:android:prod:aab` (from `apps/mobile`, with `JAVA_HOME` set to a JDK 21 for that command) runs `prebuild --clean` with `APP_ENV=prod`, then `gradlew bundleRelease` for `armeabi-v7a`, `arm64-v8a` and `x86_64`. Play hands each phone only its own part, so the 32-bit library for older phones costs others nothing.
- It is signed with the **upload key**, the same one that signs the sideloaded prod APKs (`~/.karyavali/karyavali-release.jks`, alias `karyavali`, through `release-signing.properties`; apps/mobile/README.md → *Prod builds*). Check the signer with `keytool -printcert -jarfile build/karyavali-prod-<version>.aab` (`CN=Karyavali, O=Karyavali, C=IN`): SHA-1 `B0:F2:FA:B4:02:6C:30:63:5E:D1:74:E2:2D:3B:A2:CE:B1:F9:31:43`, SHA-256 `70:D4:01:E9:E5:14:FB:84:2E:49:87:2A:79:03:D2:1A:B2:66:A7:8C:20:94:6B:11:3E:15:91:90:A2:45:CC:4C`. `jarsigner -verify` says "jar verified" (its warning about the certificate chain is normal for a self-signed upload key).
- Version: `version` and `android.versionCode` in `app.config.ts` (with `version` in `package.json`). Every upload needs a higher versionCode than any earlier upload; the sideloaded APKs and Play uploads share the sequence.

### Play App Signing

Play re-signs what it delivers with an **app signing key**. Two choices when the app is created (owner decision, see the end):

| Choice | What happens |
|---|---|
| Google makes the app signing key (Play's default, what LendShelf did) | The upload key stays ours. Copies from Play are signed with Google's key, so a phone with the sideloaded prod APK must uninstall it once before installing from Play (tasks are in the account; only unsynced changes on that phone would be lost, so sync first) |
| Use our key as the app signing key (Play Console → "Use a different key" → export with Play's PEPK tool) | Play signs with the key that signs the sideloaded APKs today, so those phones update from Play without an uninstall, and no new certificate has to be added anywhere. Needs a new upload key afterwards, or Play's agreement to keep this one |

After either choice, Play Console → Test and release → App integrity → App signing shows the **app signing key certificate** (SHA-1 and SHA-256). If it differs from the upload key:

1. Firebase console → karyavali-prod → Project settings → Android app `com.karyavali.app` → Add fingerprint: add the app signing key's SHA-1 and SHA-256 (keep the upload key's). Download the new `google-services.json` into the git-ignored `apps/mobile/firebase-config/prod/`. Phone sign-in on Play installs fails without this.
2. Task links: add the app signing key's SHA-256 to `CERTIFICATES.prod` in `apps/mobile/scripts/build-web.mjs` (make it a list, keeping the upload key), then `npm run build:web:prod` and deploy prod hosting, so `https://karyavali.web.app/.well-known/assetlinks.json` lets Play installs open task links.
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
- **Owner decisions in the text** (copied from LendShelf's choices; listed again at the end): the contact address `karanshah229+karyavali@gmail.com`; "not meant for children under 13" and "at least 13" in the terms; account deletion by email "within 30 days"; what deletion removes and keeps.

## Data safety form

The app has no ads, analytics, crash reporting or other tracking SDKs (only Firebase Auth, Firestore, Realtime Database, Functions, Storage and Messaging). All traffic is HTTPS.

| Question | Answer |
|---|---|
| Does the app collect or share any of the required user data types? | Yes |
| Is all user data encrypted in transit? | Yes |
| Do you provide a way for users to request that their data is deleted? | Yes: the delete-account URL (by email; see *Account deletion*) |

### Data types

"Shared" means sent to a third party. Showing a task to the people in its project happens because the user chose to, and Firebase acts as a service provider, so Play counts neither as sharing. Handing a task's text to WhatsApp is a transfer the user starts and expects, which Play also doesn't count. **No data type is shared.**

| Category › Type | Collected | Required or optional | Processed ephemerally | Purposes | What it is in Karyavali |
|---|---|---|---|---|---|
| Personal info › Name | Yes | Required | No | App functionality, Account management | Profile name (`people`, `peoplePublic`) |
| Personal info › Phone number | Yes | Required | No | App functionality, Account management | Sign-in number; also the numbers of people you add by hand or invite |
| Personal info › User IDs | Yes | Required | No | App functionality, Account management | Firebase user id and person id |
| Photos and videos › Photos | Yes | Optional | No | App functionality | Profile photo (`avatars/`), photo attachments (re-encoded, no EXIF) |
| Files and docs › Files and docs | Yes | Optional | No | App functionality | Task attachments, CSV/JSON files you import |
| Contacts › Contacts | Yes | Optional | No | App functionality | Numbers sent for matching (non-matches not stored); names and numbers of matched contacts saved to your private area while "Names on the web app" is on; people added by hand |
| Messages › Other in-app messages | Yes | Optional | No | App functionality | Task comments, replies, @mentions, reactions |
| App activity › App interactions | Yes | Required | No | App functionality | History of every change to a task; who has a task open (Realtime Database presence, removed when it closes) |
| App activity › Other user-generated content | Yes | Required | No | App functionality | Projects, statuses, tasks, notes, checklists, tags, time spent, relations, rules, templates, saved filters, WhatsApp templates |
| Device or other IDs › Device or other IDs | Yes | Required | No | App functionality | FCM push token, platform and app version per device (stored only after notifications are allowed); the Firebase installation ID that the Messaging SDK creates on every install |

Not collected: location (the time zone for reminders is not location data in Play's sense), email, financial info, health, audio, calendar (due dates are typed in the app, the device calendar is never read), web browsing, installed apps (the `whatsapp` package query only checks whether WhatsApp is there), search history (search runs on the device), and app info and performance.

**Check before submitting:** Firebase publishes the answers its SDKs need on its page "Data disclosure for Google Play's data safety section". Auth processes the phone number, IP address and user agent to block abuse; Messaging uses the installation ID and token. Add anything that page lists for Auth, Firestore, Realtime Database, Functions, Storage and Messaging.

## Permissions

From the manifest of the prod bundle (`apps/mobile/android/app/build/intermediates/bundle_manifest/release/processApplicationManifestReleaseForBundle/AndroidManifest.xml` after the build), 22 Dec 2026.

Target SDK 36, min SDK 24 (meets Play's target API level rule).

| Permission | Comes from | Why | Play declaration |
|---|---|---|---|
| `READ_CONTACTS` (dangerous) | expo-contacts | Find the people in your contacts who are on Karyavali | No form. The first-time setup slide "Find people in your contacts" says what is sent and saved before Android's prompt (ux-spec O6), which is Play's prominent disclosure. Keep that slide as it is |
| `CAMERA` (dangerous) | expo-image-picker | Take a profile photo or a photo to attach to a task | None |
| `POST_NOTIFICATIONS` (dangerous) | `app.config.ts` | Assignments, mentions, comments, status changes, reminders | None |
| `WRITE_EXTERNAL_STORAGE`, only up to Android 12 | expo-media-library | "Save to device" on Android 12 and older, and the camera on Android 9 and older | None |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `WAKE_LOCK`, `VIBRATE` | React Native, NetInfo, Firebase, expo-haptics | Sync, offline state, haptics | None (normal permissions) |
| `c2dm.permission.RECEIVE`, `gsf.permission.READ_GSERVICES` | Firebase Messaging | Push notifications | None |
| `BIND_GET_INSTALL_REFERRER_SERVICE` | expo-application (Install Referrer library) | Not used by the app's code | None |
| `com.karyavali.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | AndroidX | Internal, signature-only | None |

Removed with `blockedPermissions` in `app.config.ts`, and absent from the bundle: `SYSTEM_ALERT_WINDOW`, `WRITE_CONTACTS`, `READ_PHONE_STATE`, and (KD-36) `READ_EXTERNAL_STORAGE` and `READ_MEDIA_VISUAL_USER_SELECTED`, which expo-media-library declares but "Save to device" never asks for (it only writes; photos and files are picked with the system picker). Never present: `RECORD_AUDIO` (`microphonePermission: false`), `com.google.android.gms.permission.AD_ID`, `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` (so no Photo and video permissions declaration), foreground services, exact alarms, full-screen intents, `QUERY_ALL_PACKAGES` (the WhatsApp check is a `<queries>` entry for one package).

## App content

| Section | Answer |
|---|---|
| Privacy policy | https://karyavali.web.app/privacy |
| App access | "All or some functionality is restricted": everything needs sign-in with a phone number and an SMS code. **Blocked**: prod has no test numbers on purpose (decisions-log 2026-12-09), so a reviewer cannot sign in. Options at the end; once one is chosen, enter its instructions here |
| Ads | No ads |
| Advertising ID | Not used. The app doesn't use the advertising ID and the merged manifest doesn't have `com.google.android.gms.permission.AD_ID` |
| Content rating | IARC questionnaire, category "All other app types" (as LendShelf). Yes to: users interact, users share content with each other (tasks, comments, attachments with the people in a project). No to: violence, sexual content, bad language, drugs, gambling, location sharing, digital purchases. LendShelf's similar answers gave 12+ (IARC), Teen (ESRB), PEGI parental guidance, "Users interact" |
| Target audience | 18 and over. Any group under 18 brings in the Families policy. The privacy policy's "not meant for children under 13" still holds |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Data safety | As above |
| Account deletion | https://karyavali.web.app/delete-account. See below |

### Account deletion

Play's policy asks apps that create accounts for both a web link (done: the delete-account page, by email) **and** a way to start deletion inside the app. Karyavali has no "Delete account" in the app: it is not in `features/jira-inventory.md` or the decisions log, so it was not built here. Until it exists:

- Requests come by email and are carried out by hand on karyavali-prod: delete the Auth user, `people/{pid}` with its subcollections, `peoplePublic/{pid}`, `phoneKeys` for the number, `avatars/{pid}/`, `imports/{pid}/`, `exports/{pid}/`, the Personal project and projects where the person is the only member; hand shared projects to another member first. A script for this would make the 30-day promise safe to keep.
- Review may reject the app for the missing in-app path. The smallest fix is a Settings → About row "Delete account" that opens the delete-account page (as we read Google's help on account deletion, the in-app path may lead to the web page; check its current wording). An owner decision, listed at the end.

## Store listing (draft)

Words follow `.ai/product/glossary.md` (Project, Task, View, Status, Relations, Linked task, History, People, Share).

**App name** (30 characters max): `Karyavali: Shared Tasks` (23). Alternatives: `Karyavali: Tasks & Projects` (27), `Karyavali` (9).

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
> • Attach photos and files.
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
- Track: Closed testing, a track named like LendShelf's ("Alpha"), countries: India only (sign-in SMS is allowed to India only on prod, decisions-log 2026-12-09). Testers: an email list ("Karyavali testers"), and a feedback email.
- Release notes (en-IN or en-GB, under 500 characters), e.g. "First release on Google Play. Projects, tasks and Views (Board, List, Table, Calendar, Swimlanes), comments, attachments, reminders and sharing over WhatsApp."
- Each later release: bump `version` and `versionCode`, build the AAB, upload it to the same track, and deploy hosting and functions as usual.

## Play Console checklist

For the orchestrator, in the owner's Chrome, signed in to Play Console with the personal developer account that has LendShelf. Stop and ask the owner at every step marked **owner**. Never enter a password, payment detail or verification code; leave those to the owner.

Before starting: the *Owner decisions* below are answered; prod hosting is deployed with the public pages (`npm run build:web:prod`, `firebase deploy --only hosting:prod --project karyavali-prod`) and the three prod URLs open; the AAB is built from the release commit.

1. **Create app** (All apps → Create app): name as decided (draft "Karyavali: Shared Tasks"), default language English (United Kingdom) or English (India), App, Free; tick the declarations (Developer Program Policies, US export laws) — **owner** accepts them. If Play later says `com.karyavali.app` is taken, stop: the app id has to change (see *State*).
2. **App content** (Policy and programs → App content), in this order:
   1. Privacy policy: `https://karyavali.web.app/privacy`.
   2. App access: "All or some functionality is restricted" + the reviewer sign-in chosen by the owner (*Owner decisions* 1). Instructions: "Tap Continue, keep India as the country, enter the number, tap Send code, then enter the code. Tap Not now on the setup screens. The account already has a sample project, Moving house." (For option A the **owner** signs in once with the review number on prod and adds that sample project; never seed prod from scripts.)
   3. Ads: No.
   4. Content rating: start the questionnaire with the contact email, category "All other app types", answers as in *App content*; save, check the ratings and submit.
   5. Target audience and content: 18 and over; not appealing to children.
   6. News apps: No. Government apps: No. Financial features: none. Health apps: none.
   7. Advertising ID: No.
   8. Data safety: answers in *Data safety form* (data types table, nothing shared, encrypted in transit, deletion request yes); account creation yes; delete-account URL `https://karyavali.web.app/delete-account`. Check the Firebase data disclosure page first.
3. **Store settings** (Grow users → Store presence → Store settings): category Productivity, tags; contact email `karanshah229+karyavali@gmail.com` (**owner** confirms the address), website `https://karyavali.web.app`.
4. **Main store listing**: app name, short and full description from *Store listing*; upload `.ai/process/store/icon-512.png`, `feature-graphic.png`, `screenshot-1.png` to `screenshot-5.png` in order (phone screenshots). AI asset declaration: "Don't label". Save.
5. **Closed testing track** (Test and release → Testing → Closed testing): create a track (e.g. "Alpha"); Countries/regions: India; Testers: create the email list "Karyavali testers" (**owner** gives the addresses, at least 12 for the production gate), feedback email `karanshah229+karyavali@gmail.com`.
6. **Create release** on that track: Play App Signing as decided (*Owner decisions* 2: Google-generated key, or upload our key with PEPK — **owner** does the export and upload); upload `apps/mobile/build/karyavali-prod-0.6.1.aab` (the file picker needs the owner or the file-upload tool); release name `0.6.1 (8)`; release notes from *Release track*. Fix every error Play shows; warnings about deobfuscation files and native debug symbols can stay.
7. **App signing fingerprints**: Test and release → App integrity → App signing: copy the app signing key's SHA-1 and SHA-256. If they differ from the upload key, do *Play App Signing* steps 1 and 2 (Firebase prod fingerprints, `assetlinks.json`) before testers install — **owner** approves the change to karyavali-prod.
8. **Send for review**: Publishing overview → Send changes for review. Review of a new app takes from a few hours to several days.
9. After approval: copy the closed-testing opt-in link (Testers tab) for the owner to send to the circle; each tester opts in and installs from Play (sideloaded installs uninstall first unless our key became the app signing key). The 14-day clock for production starts once 12 testers are opted in.

## Owner decisions

1. **Reviewer sign-in (blocks the review).** Play's reviewers must sign in, and prod has no test phone numbers on purpose (decisions-log 2026-12-09). Options:
   - **A (recommended, what LendShelf did):** one Firebase test number on karyavali-prod for review only (e.g. an unused +91 90000 0xxxx with a fixed six-digit code, entered by the owner in Firebase console → Authentication → Sign-in method → Phone; code kept out of the repository). It never sends an SMS and signs in to one account that holds only sample data. Changes the 2026-12-09 decision; log it.
   - B: a real SIM the owner keeps for reviews and shares the code with Google on request. Slow and not reliable: reviewers test at any hour.
   - C: an email/password sign-in only for reviewers. New sign-in method and code; not recommended.
   - D: declare "All functionality is available without special access". Untrue, so the review fails.
2. **Play App Signing key:** Google-generated (simple; circle phones with the sideloaded APK uninstall once, after syncing) or our upload key as the app signing key (no uninstall; PEPK export). See *Play App Signing*.
3. **In-app account deletion:** Play wants a way to start deletion inside the app as well as the web page. Recommended: a "Delete account" row in Settings → About that opens the delete-account page (small; strings in four languages; ux-spec P6), and later a real deletion function. Until then requests are handled by hand. Without it the review may fail.
4. **Contact email** on the store listing and the pages: `karanshah229+karyavali@gmail.com` (LendShelf's pattern). Confirm or give another address.
5. **Deletion wording:** "within 30 days" by email (as LendShelf); what is deleted and kept (shared projects stay with their members, your tasks and comments in them stay without your name). Confirm.
6. **Minimum age:** "not meant for children under 13" and "at least 13" (LendShelf's choice), target audience 18 and over.
7. **App name:** "Karyavali: Shared Tasks" (or "Karyavali: Tasks & Projects", or just "Karyavali").
8. **Testers:** the 12 or more Google account emails for the closed test, and whether to keep India only.
9. **Invite link:** invite and share messages still link to GitHub releases (`LINKS.appLink`). Switch to the Play page once the app is in production (closed-test links only work for testers).
