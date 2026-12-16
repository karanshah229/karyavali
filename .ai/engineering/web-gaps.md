# Web vs phone: functional gaps (2026-12-16)

**Status: all 21 gaps fixed in 0.3.0 (2026-12-16), with the limits listed in "What still differs".** The
tables below are the analysis as it was written. Checks: `npm run gaps:web` and `npm run pair:web`.

## What still differs

| ID | Difference | Why |
|---|---|---|
| W1 | Notifications arrive only while the browser runs; on iPhone only after "Add to Home Screen" | Browser limits |
| W4 | Only names of contacts who are on Karyavali, after "Names on the web app" is turned on in the phone app | Browsers cannot read an address book. Number-change prompts stay on the phone |
| W4 | "Choose from contacts" only in mobile browsers that support it (Chrome on Android) | Browser support |
| W10 | 12/24-hour follows the browser's language | The system setting is not visible to pages |
| W17 | Links open the Android app; iPhones open the web app | Needs an Apple developer team id |

W6 on the phone: Android Back on an unsaved new project probably had the same bug (read in the code). The
shared fix covers both, confirmed on the Pixel (`maestro/flows/m1-new-project-back.yaml`).

Goal (owner): everything works exactly the same. Found by listing every phone-only API in
`apps/mobile/src` and probing the dev site. Evidence: T = tested in the browser, C = read in the code.

## A. Missing on web

| ID | Phone | Web today | Evidence | Can match? |
|---|---|---|---|---|
| W1 | Push notifications | None; only the Inbox while the app is open | C | Yes: browser push (service worker), while the browser runs |
| W2 | Opens and reloads with no internet | The page does not load | T | Yes: service worker |
| W3 | New task works offline | Fails unless that screen was opened before going offline | T | Yes: with W2 |
| W4 | Reads the address book; names as saved in contacts; number-change prompts | None; profile names; people added by number only | T, C | Not from the browser. Needs names synced from the phone: owner decision (the app promises the address book is never stored) |
| W5 | Unfinished upload resumes after closing the app | Lost when the tab closes | C | Yes: keep the files in the browser's database |

## B. Behaves differently

| ID | Phone | Web today | Evidence | Can match? |
|---|---|---|---|---|
| W6 | Back asks before dropping an unsaved project, rule or import | Browser Back drops it silently (Cancel does ask) | T, C | Yes |
| W7 | Back closes an open menu or sheet | Browser Back leaves the page | T | Yes |
| W8 | Profile photo: crop to a square | No crop; a non-square photo is squashed | C | Yes |
| W9 | Week starts on the device's day (Sunday for India, US) | Always Monday | T | Yes |
| W10 | Times follow the device's 12/24-hour setting | Always 12-hour where the app decides the format | T, C | Nearly: from the browser language |
| W11 | Swipe an Inbox row to mark read | A mouse drag opens the item; the right-click menu works | T | Yes |
| W12 | Take photo opens the camera | A laptop shows a file chooser | C | Yes: webcam window |
| W13 | Photo viewer: pinch zoom, bar fades after 3 s | Double-click zooms; Ctrl + wheel does nothing; arrow keys do nothing; bar stays | T | Yes |
| W14 | Escape / Back closes only the top layer | Escape in the date or time box also closes the sheet behind it | T | Yes |
| W15 | Screen reader announcements ("Moved to Done", "12 results") | Silent (about 25 places) | C | Yes |
| W16 | WhatsApp sending closes itself at the end | Stays open until Done (the browser reports a screen reader as always on) | C | Yes |
| W17 | Shared task link opens the app | `karyavali://` link does nothing on a computer | C | Yes: https link, also clickable in WhatsApp |
| W18 | Pull down to refresh People | None | C | Yes: a Refresh button |
| W19 | Opens on the last tab used | "/" always opens My Tasks | T | Yes (changed on purpose for web) |
| W20 | Two system alerts (discard selection, delete time entry) in the app's look and language | The browser's own OK / Cancel box | C | Yes |
| W21 | - | Browser tab title is always "Karyavali" | T | Yes |

## C. Not possible on a computer

Vibration; reading the SMS code by itself; the phone's share sheet where the browser has none (files
download instead); "Save to Photos" (downloads instead).

## Same on both (tested in the browser)

Sign-in (dev test numbers), projects, tasks, rename, notes, due date, time and repeat menus, status,
board drag, List and Calendar, search, card menus, copy ID, WhatsApp chat choice, attachments, CSV import
and export, archive, sign-out, data live in two tabs, edits made offline in an open page and sent after
reopening.

## Not tested on web

Real SMS sign-in; a real address book syncing to the web (tested with a stand-in document); the real
Android contact picker and a real webcam (both simulated); sending to several people on WhatsApp; JSON
import; groups, rules, fields and templates beyond opening them; Firefox (its test build does not start on
the dev laptop); Safari itself (its engine, WebKit, passes `e2e:web`); a real screen reader.
