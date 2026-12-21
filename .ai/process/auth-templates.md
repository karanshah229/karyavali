# Firebase Authentication templates (KD-32)

Karyavali signs people in with their phone number and an SMS code only (native and web). No email
sign-in exists, so the email templates below are never sent today; the SMS is the only message
people see. Checked 2026-12-21 on karyavali-dev.

## What each template allows

| Template | Used by Karyavali | What we can change | Fixed by Firebase |
|---|---|---|---|
| SMS verification | Yes, every sign-in | Language only: project default, or per person from the app (auth language code) | The text |
| Password reset (email) | No | Sender name, From, Reply-to, subject, body | — |
| Email address verification | No | Sender name, From, Reply-to, subject | Body |
| Email address change | No | Sender name, From, Reply-to, subject | Body |
| Multi-factor enrollment notice | No (MFA is off) | Sender name, From, Reply-to, subject | Body |
| Template language | Yes (SMS) | One default for email and SMS (now `en`) | — |
| Action URL | No | URL of a page that handles email links | — |

Sources: [Firebase: customize account emails and SMS](https://firebase.google.com/docs/auth/customize-auth-emails),
[Identity Platform Config API](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config)
(the SMS template is "Output only").

**Found on karyavali-dev:** Firebase refuses any subject or body change through the admin API
(`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`), even with the email provider briefly turned on; the
sender name is accepted. The docs do not explain this refusal.

## SMS (fixed text, per language)

Firebase sends this text; `%APP_NAME%` is the Play Store name, or else the default Hosting site name
(Karyavali is sideloaded, so expect the site name, for example `karyavali-dev`).

| Language | Text |
|---|---|
| en | %LOGIN_CODE% is your verification code for %APP_NAME%. |
| hi | %APP_NAME% के लिए आपका पुष्टि कोड %LOGIN_CODE% है. |
| de | %LOGIN_CODE% ist Ihr Bestätigungscode für %APP_NAME%. |
| fr | %LOGIN_CODE% est votre code de validation pour %APP_NAME%. |

**Language (from KD-32, owner's choice 2026-12-22):** each person gets the SMS in their app language.
Just before the code is sent (first send and every resend), the app sets the Firebase Auth language
code to the current app language (`en`, `hi`, `fr` or `de`), so a language picked in onboarding or
Settings a moment earlier applies.

| Where | How | File |
|---|---|---|
| Android, iOS | `setLanguageCode(auth, locale)` (React Native Firebase), awaited before `verifyPhoneNumber` / `signInWithPhoneNumber` | `apps/mobile/src/features/auth/data/phone-auth.ts` |
| Web | `auth.languageCode = locale` (Firebase JS SDK, sent as `X-Firebase-Locale`) before `signInWithPhoneNumber` | `apps/mobile/src/features/auth/data/phone-auth.web.ts` |

- All four app languages have a Firebase SMS text (table above), so no mapping is needed; a language
  Firebase lacked would get the English text.
- If setting the language fails on the phone, the code is still sent, in the project default (`en`).
- The project default template language stays `en`; it only matters for callers that set no code.
- Tests: `apps/mobile/src/features/auth/data/phone-auth.test.ts`.

## Email drafts

All four: **Sender name** Karyavali, **From** noreply@ (unchanged), **Reply-to** noreply (unchanged).

| Template | Subject now | Draft subject |
|---|---|---|
| Email address verification | Verify your email for %APP_NAME% | Confirm your email for Karyavali |
| Password reset | Reset your password for %APP_NAME% | Reset your Karyavali password |
| Email address change | Your sign-in email was changed for %APP_NAME% | Your Karyavali sign-in email was changed |
| Multi-factor enrollment | You've added 2 step verification to your %APP_NAME% account. | 2-step verification was added to your Karyavali account |

Password reset body (shown as text; the HTML is in `scripts/auth-templates.json`):

```
Hi,
We got a request to reset the Karyavali password for %EMAIL%. If it was you, choose a new password here:
[Choose a new password](%LINK%)
Or paste this link into your browser: %LINK%
If you didn't ask for this, you can ignore this email. Your password stays the same.
Karyavali
```

The subjects say "Karyavali" instead of `%APP_NAME%`, which would show a site name such as
`karyavali-dev`.

## Applying

Content: `scripts/auth-templates.json`. Script: `scripts/auth-templates.mjs` (`--project` required,
only karyavali-dev or karyavali-prod).

```
node scripts/auth-templates.mjs --project karyavali-dev --dry-run   # diff only
node scripts/auth-templates.mjs --project karyavali-dev             # apply, read back
```

Exit 0: all applied. Exit 2: sender names applied, Firebase refused subjects and bodies. Exit 1: error.

**karyavali-dev, 2026-12-21:** sender name "Karyavali" applied to all four templates and read
back; subjects and body refused (exit 2). No message was sent: there is no email sign-in to
trigger one, and the dev test phone numbers do not send a real SMS. **karyavali-prod:** not
touched; run the same command after the owner approves.
