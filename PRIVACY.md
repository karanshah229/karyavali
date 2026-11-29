# Privacy

Karyavali is an open-source project in early development. This notice describes what the app does with your data. It will be updated before any public release.

## What we store

| Data | Why | Who can see it |
|---|---|---|
| Your phone number | Sign-in and letting people who have your number find you | Only you and the server. Others see a masked number unless they have you saved. |
| Your name and photo | Shown to people you work with | Signed-in users who share a project or task with you |
| Projects, tasks, comments and their history | The app's purpose | Members of the project, or people assigned to the task |
| Contacts you add manually in the app | Your private people list | Only you |

## Your address book

Your contacts' names never leave your phone. To show which contacts are on Karyavali, the app sends their phone numbers to our server, which checks them against registered users using a keyed hash and returns only the matches. Numbers that don't match are not stored.

## Where it lives

Data is stored in Google Firebase (Firestore in Mumbai, India; photos in the United States). Phone verification is handled by Firebase Authentication.

## History

Every change to a task is recorded in its History, with who made it and when. History cannot be edited or deleted by users.

## Contact

Open an issue at https://github.com/karanshah229/karyavali/issues.
