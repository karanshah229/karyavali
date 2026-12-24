# Owner test guide (v1, M0–M4)

How to install and test the whole app. You and your close circle use the prod build (`karyavali-prod`, real accounts, real SMS); the dev build is for automated tests. Report anything odd with the screen, what you did and what you expected; screenshots help.

## Install (prod, for you and your circle)

1. Get the APK: from 0.7.0 on, the EAS `prod-apk` build (`npm run build:eas:prod-apk` in `apps/mobile`; download it from the build page on expo.dev). The local build `npm run build:android:prod` (`apps/mobile/build/karyavali-prod-<version>.apk`) still works as a fallback. Send the file to each phone (WhatsApp, Drive, USB).
2. On the phone, open the file and allow "Install unknown apps" for the app you opened it from.
3. Play Protect may ask to scan the app: "Don't send" is fine; the app is not from the Play Store.
4. If a dev build ("Karyavali Dev") is on the phone, uninstall it first: the two are signed with different keys.
5. Sign in with your own number. SMS goes to Indian numbers only. Everyone you add must also install the APK.

Updates: from 0.7.0 on, most changes arrive over the air: the app downloads them in the background, and they show after you close and reopen it (up to two times). Changes to the app's native parts still come as a newer APK: install it over the old one; data stays (it lives in Firebase). 0.2.0 (2026-12-14) carries the 2026-12-12 feedback round: five tabs, list view by default, search/filter/sort bar, new task as a draft, WhatsApp templates, intro cards, and the app in English, हिन्दी, Français and Deutsch (Settings → Language).

## Web app

https://karyavali.web.app: sign in with the same number and code by SMS; it shows the same data as your phone. The phone APK to send around is `build/karyavali-prod-0.6.2-phone.apk` (25 MB, `npm run build:android:prod -- --phone`). To see your contacts' names there, turn on Settings → People → "Names on the web app" on your phone. What still differs from the phone: `.ai/engineering/web-gaps.md`. How feedback works: `.ai/process/orchestrator-prompt.md`.

## Install (dev, automated-test project)

1. Build: in `apps/mobile`, `npm run build:android:release` (local), or `npm run build:eas:dev` (EAS; download the APK from the build page).
2. Install on the Pixel: `adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (or the downloaded EAS APK).
3. JavaScript changes for an installed dev 0.7.x build: `npm run update:dev -- --message "<what changed>"`, then close and reopen the app twice.

## Accounts

Prod: real numbers only. Dev: your own number or the dev test numbers below (no SMS, fixed code; see `apps/mobile/maestro/README.md` for the code). Two people are needed for collaboration: a second phone, or the Pixel plus the emulator on dev.

| Number | Use |
|---|---|
| +91 90000 00001 | Main tester |
| +91 90000 00002 | Second person (shows as "On Karyavali" in contacts) |
| +91 90000 00005 | Never sign in with it: it plays a contact "Not on Karyavali yet" |

The dev test accounts hold leftover automated-test data (projects like "Tour board"). A fresh real number starts clean.

## What to try

| Milestone | Try |
|---|---|
| M0 | Sign in, contacts permission, profile, appearance (light/dark), People list |
| M1 | Create a project, add tasks with quick add, drag cards between statuses (also to the screen edge), List view, filters and sort, task detail (description, subtasks, checklist, tags, dates, priority), History, archive and delete, My Tasks, Search, offline edits then reconnect |
| M2a | Members → Add the second person; assign a task to both with "Everyone completes"; comment with @mention, reply, react, edit, delete; Blocked by relation then "Complete anyway"; make the other person a Viewer; transfer ownership; assign someone not on Karyavali and "Send invite" (don't actually send) |
| M2b | Push notifications on the other phone; Inbox and its badge; Notification settings; Share on WhatsApp (falls back to the share sheet without WhatsApp); attach a photo or file, set a cover; save a filter |
| M3 | ⋯ → "Show in another project" (Linked task) and watch its status follow the original; Move to project; Make a copy; Table, Calendar (drag to another day), Swimlanes; Time spent; Repeat (complete it, the next one appears); Daily summary in Notification settings; both people open the same task ("is here"); Groups in People |
| M4 | Project settings → Fields (add a Select field, set it on a task, filter by it); Rules (When a task is completed → set the field); see "Automation" in History; New project → templates; Save as template; Profile → Import and export: export a project, import a small CSV |

Also try 200% text size and dark mode on a few screens.

## Known limits (v1)

- Only Android has been tested on devices; iOS builds are untested.
- Opening a CSV from another app (share to Karyavali) is not supported yet; import from inside the app.
- Export opens the share sheet with a file; there is no web download link yet (needs one IAM grant).
- A queued offline assignee is lost if the app is closed before reconnecting.
- Presence has no opt-out; Table columns can be hidden but not reordered (by design).
- Prod is for a small circle: App Check is off (sideloaded APKs), SMS is India only, and the account-wide ₹1,000/month budget alerts at 50/90/100%. PRIVACY.md and TERMS.md have not had a legal review.
