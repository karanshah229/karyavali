# Stack (as stated; not yet decided in detail)

| Layer | Choice | Open |
|---|---|---|
| Client | React Native (Expo likely) | Expo vs bare |
| UI | shadcn-inspired | shadcn is web; RN equivalent needed (e.g. React Native Reusables / NativeWind) |
| Auth | Phone number + OTP | Firebase Auth phone provider (SMS cost, India DLT, abuse limits) |
| Backend | Firebase | Firestore vs RTDB; Cloud Functions needed? |
| Contacts | Device contacts, hashed phone matching | Privacy design: hash numbers before lookup |
| Offline | Firestore offline persistence | Confirm |
| Push | FCM | |
| Server logic | Cloud Functions (decided) | Needed for audit trail, push, digests, recurring tasks, automation, mirrors. Requires Blaze plan. |
| OSS | MIT (decided) | |

To be expanded after feature scope is settled.

## Added 2026-11-29

| Layer | Choice | Note |
|---|---|---|
| Presence | Firebase Realtime Database | Presence only; tasks stay in Firestore. |
| Billing | Blaze plan required | Cloud Functions, SMS OTP. Write cost estimate here. |
| Identity | Internal user ID | Phone number is an attribute; supports number changes. |
| Share | WhatsApp deep link (wa.me) | See features/whatsapp-share.md. |

