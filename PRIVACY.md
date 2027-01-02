# Privacy

The published privacy policy is https://karyavali.web.app/privacy (`apps/mobile/public/privacy.html`). This file is the same policy in short; change both together.

Karyavali is a free, open-source task app. It has no ads, analytics or trackers, and we don't sell your data.

## What we store

| Data | Why | Who can see it |
|---|---|---|
| Your phone number | Sign-in and letting people who have your number find you | Only you and the server. Others see a masked number unless they have you saved. |
| Your name and photo | Shown to people you work with | Signed-in users who share a project or task with you |
| Projects, tasks, comments, attachments and their History | The app's purpose | Members of the project, or people assigned to the task |
| Contacts you add manually in the app | Your private people list | Only you |
| Names of contacts on Karyavali, unless you turn it off | To show the names you use in the web app | Only you |
| Push tokens (one per device), notification settings, time zone | Notifications and reminders | Only you and the server |
| Who has a task open right now | Showing who else is looking at it | People who can see that task, only while it is open |

## Your address book

To show which contacts are on Karyavali, the app sends their phone numbers to our server, which checks them against registered users using a keyed hash and returns only the matches. Numbers that don't match are not stored.

Browsers can't read an address book. When you allow contacts, your phone also saves the names and numbers of contacts who are on Karyavali, or whom someone has already invited or given a task, to your private account area, so the web app shows the names you use. Only you can read them. No other contacts are saved. You can turn this off with "Names on the web app" under People; if you allowed contacts before this existed, it stays off until you turn it on. Turning it off, turning contacts off or signing out on the phone deletes them.

## Camera, microphone, photos and files

The camera is used only when you take a profile photo or a photo to attach to a task. Photos and files are picked with the system picker, and only the one you choose is uploaded. Photos are re-encoded before upload, which removes location and other metadata.

The microphone is used only while you record a voice note, and you are asked the first time. You can listen to it before you add it; only then is it uploaded. The people who can see the task can play it, and deleting it removes the file.

## Where it lives

Data is stored in Google Firebase (Firestore in Mumbai, India; who has a task open in Singapore; photos, voice notes and files in the United States). Phone verification is handled by Firebase Authentication, push notifications by Firebase Cloud Messaging.

## History

Every change to a task is recorded in its History, with who made it and when. History cannot be edited or deleted by users.

## Export and deletion

Export your projects and tasks as CSV or JSON in Settings → Import and export. Delete your account and its data in Settings → Delete account (straight away), or by email within 30 days if you can't sign in; details at https://karyavali.web.app/delete-account.

## Children

Karyavali is not meant for children under 13.

## Contact

Write to karanshah229+karyavali@gmail.com or open an issue at https://github.com/karanshah229/karyavali/issues.
