# KD-87 · Get photos ready before adding them

**Task:** KD-87 · **Status:** In review · **Started:** 2026-12-26 · **PR:** [#78](https://github.com/karanshah229/karyavali/pull/78) · **Approved:** (date)

After you take or choose photos, a new screen lets you crop, rotate, draw, write, point and hide things before they are
added. It works on phone and web, and needs no new Android build. Voice notes can follow in 2027. Video stays out.

## 1. Problem

Today a photo is added to a task the moment you choose it. You can't cut away the edges, point at the broken part or cover
a phone number, unless you edit the photo in another app first. A wrong photo has to be deleted afterwards.

The owner on KD-87: "Better Attachments features- learn from WhatsApp, messaging apps, social media apps, snapchat, etc /
Example - whatsapp lets you draw on the image and annotate and crop and rotate and do stuff before sending image and other
features for respective media types".

## 2. Goals and non-goals

Goals:

- See the photos before they are added, and leave out the wrong ones.
- Crop, rotate, draw, add an arrow, a box or text, and hide private details, on phone and web.
- Every step can be undone until the photo is added, and works without a connection.
- Nobody has to edit: choosing a photo and adding it stays one extra tap.

Non-goals:

- Chat fun: stickers, emoji, filters, music, photos that disappear.
- Changing an attachment in place after it is added.
- Video. It is ruled out ("no video in v1", decisions log 2026-12-05) and this RFC doesn't change that (question 4).

Inventory rows touched: B18 (Attachments) grows. Voice notes are not in the inventory, so they need a new row and the owner's
yes (question 3).

**Decision this changes:** KD-8 (2026-12-18) adds a picture pasted into the notes to Attachments straight away. In slice 3
it opens the new screen first. Other pasted files are still added directly.

## 3. What the user sees

![Mockups: phone and web, light, dark and 200% text](KD-87-media-before-sending/mockup.png)

### What we take from other apps

| Type | Feature | Seen in | Karyavali | Why |
|---|---|---|---|---|
| Photo | Look first, leave out a wrong one | WhatsApp, Slack | **Now** | Saves deleting it later |
| Photo | Crop, rotate | WhatsApp, Signal | **Now** | Receipts, labels and whiteboards are often crooked or too wide |
| Photo | Draw, text | WhatsApp, Telegram, Signal, Snapchat | **Now** | "This screw, not that one" |
| Photo | Arrow, box | Telegram | **Now** | The clearest way to point at something |
| Photo | Hide private details | WhatsApp, Telegram, Signal (as blur) | **Now, as a solid block** | Blurred text can sometimes be worked out again; a block can't |
| Photo | Several at once | WhatsApp, Telegram, Slack | **Now** | We already take 10 on a task and 4 on a comment |
| Photo | Draw on a photo that is already added | | **Now, last slice** | Point at something in a photo from someone else; it is saved as a new photo |
| Photo | Caption | WhatsApp | **Later** | On a comment, the comment is the caption. On a task it needs a new stored field |
| Photo | Quality choice (HD) | WhatsApp | **No** | Our size (2048 px on the long side) keeps a page of text readable |
| Photo | Find faces and blur them | Signal | **No** | Hiding by hand is enough for tasks |
| Photo | Stickers, emoji, filters | WhatsApp, Telegram, Snapchat | **No** | Chat fun, no use in a task |
| Voice | Record, pause, listen, then add | WhatsApp, Slack | **Later** (question 3) | Handy on the move, but needs a new Android build |
| Voice | Written version of it | Slack | **No** | Needs a paid service that hears the recording |
| Video | Trim, mute, make smaller | WhatsApp, Snapchat | **No** (question 4) | Ruled out in v1; 10 MB is only about 40 seconds |
| Documents | Look before adding | WhatsApp | **No** | The name and size are enough; a wrong file can be removed |
| Web | Paste and drag files in | Slack | **Now** | A screenshot with an arrow is the quickest bug report |

### On the phone

1. Tap "Add" in Attachments, or the paperclip on a comment, and choose "Take photo", "Choose photos" or "Choose file", as
   today.
2. The new screen "Add photos" shows the first photo large, the others in a strip below, and the tools: **Crop, Draw, Arrow,
   Box, Text, Hide**.
3. Use a tool, or none. Undo and Redo are at the top. "Remove" takes a photo out of this batch.
4. Tap **"Add"** (or "Add 3"). On a task the photos join Attachments and upload as today. On a comment they go into the
   strip above the text, and leave with "Send".

Close or Back leaves without adding. It asks "Discard changes?" only if a photo was edited. After a removed photo, "Undo"
brings it back.

| Tool | How it works |
|---|---|
| Crop | Drag the corners; "Rotate" turns by 90°; shapes "Free", "Original" and "Square" |
| Draw | Finger or mouse; five colours, three widths |
| Arrow, Box | Drag from start to end; afterwards move, resize or delete it |
| Text | Type, then move it; up to 200 characters; same five colours |
| Hide | Drag a solid block over the part |

Marks have a thin contrasting edge, so they can be seen on light and dark photos.

### On the web

The same screen, as a large dialog with the tools on the left, and full screen in a narrow window. New ways in (slice 3):

- **Paste** a screenshot into the notes, a comment, or anywhere on the open task.
- **Drag** files from the computer onto the task or the comment box. A frame shows where they will go.

Photos open the new screen. Documents are added directly, as today.

### Light, dark, large text and access

- **Light and dark:** bars and buttons follow the theme. The area behind the photo is black in both, as in the viewer (T14).
- **200% text:** the tools become rows that scroll sideways, with their names. The photo gets smaller, but "Add" and
  "Undo" always stay in view. Text on the photo keeps its size in relation to the photo.
- **TalkBack:** everything except free drawing works without dragging. Arrow, Box, Text and Hide start in the middle, and
  buttons move, resize and delete them. Crop has buttons for each side. Each mark has a name, such as "Arrow, 1 of 3".
  Undo says what was undone.
- **Keyboard:** Tab reaches every tool and mark. Arrow keys move a mark, Shift + arrows resize it, Delete removes it.
  Ctrl+Z undoes, Ctrl+Shift+Z redoes. Escape leaves the tool, then the screen.
- **Undo:** each step, per photo; "Reset" goes back to the photo as chosen, and can itself be undone. After "Add" the marks are
  part of the photo.

### What stays the same

- Limits: 10 MB per file, 10 photos at once, 4 files per comment, and who may add or delete.
- The upload queue, waiting offline, thumbnails, cover, History, and the viewer with its PDFs.
- Documents. GIFs are shown on the new screen but can't be edited, because editing would stop the movement.
- Profile photos and Linked tasks.

## 4. Design

**Data, security rules, Functions:** no change for slices 1 to 4, no migration. The edited photo is an ordinary attachment.

**App:** a new `features/media-edit` opens between choosing and preparing. `pickAttachments` in `attachment-files.ts` is split
into "choose" and "prepare" (`prepareFiles` stays as it is). Edits are kept as a list of steps with places relative to the
photo, which gives undo and redo. Crop and rotate use the photo as chosen, before it is made smaller, so a crop stays sharp.
The screen counts as work in progress, so "Update ready" (KD-67) won't interrupt it.

### Libraries

| For | Phone | Web | Licence | New Android build? |
|---|---|---|---|---|
| Crop, rotate | `expo-image-manipulator` 58.0.16, already in the app | The same | MIT | **No** |
| Showing and drawing marks | `react-native-svg` 15.16.0 and `react-native-gesture-handler`, both already in the app | The same | MIT | **No** |
| Saving marks into the photo | `react-native-svg` can export a picture (`toDataURL`); then the manipulator makes the JPEG | The browser's canvas | MIT | **No** |
| Fallback for saving marks | `@shopify/react-native-skia` 2.14.0, or `react-native-view-shot` 6.4.1 | Not needed | MIT | **Yes** |
| Voice notes (later) | `expo-audio` for SDK 58 | The same | to check | **Yes** (new library and microphone permission) |
| Video (not planned) | `expo-video`, `react-native-video-trim` 8.4.1, `react-native-compressor` 2.0.6 | No trimming found | MIT for the last two | **Yes** |

Slices 1 to 4 add no library, so the download hardly grows. On the web, Skia would add about 2.9 MB, which is why the
browser's own canvas is used there.

**The one risk: saving marks on Android.** In its code, `react-native-svg` draws the photo into the export only if the photo is
still in memory. If it isn't, the photo is silently missing. It also passes the picture as one long text, which could be slow
for a large photo. Neither has been tried yet. Slice 2 therefore starts with a trial on the Pixel, and the app checks that the
photo is in the result before adding it. If the trial fails, marks on the phone wait for a new build. Crop, rotate and the
web are not affected.

**Builds.** The free EAS Android builds are used up until 1 January 2027. Slices 1 to 4 can go out over the air to
everyone on 0.7.0. The local build that made Play build 19 stays the way out if something is urgent.

### Original, privacy and cost

- **Only the edited photo is uploaded.** If the original were kept, a hidden phone number would still be there. Photos you chose
  stay in your gallery. A photo from "Take photo" exists only as added, as today.
- **Location is removed from photos.** Every photo is saved again before upload, which drops location and camera
  details. That is already so and doesn't change. GIFs and documents are uploaded as they are, so a PDF or Word file
  can still contain its author's name.
- **Cost: no real change.** An edited photo is about as large as an unedited one. Assuming 0.7 MB each, Firebase's free 5 GB
  hold roughly 7,000 photos. After that a GB costs about 2 to 3 US cents a month.
- **For comparison:** a one-minute voice note is about 0.5 MB and a one-minute phone video, made smaller, about 15 MB (both
  estimated from usual bit rates).

## 5. Options considered

| Option | Why not |
|---|---|
| Android's built-in crop screen from the photo picker | One photo at a time, no drawing, and not on the web |
| Skia for everything | New Android build, and 2.9 MB more on the web |
| Blur instead of a block | Blurred or pixelated text can sometimes be read again |
| Keep the original next to the edited photo | Undoes "Hide" and doubles the storage |
| Add at once, edit afterwards | Others could see the unedited photo first |
| An "Edit" button on each photo instead of a new screen | One tap less, but wrong photos are still added and few people would find it |

## 6. Open questions

1. Show the new screen every time photos are chosen, with "Add" one tap away? **[yes]**
2. Upload only the edited photo and not keep the original? **[yes]**
3. Plan voice notes as a ticket of their own, after 1 January 2027? **[yes, after the photo slices]**
4. Leave video out, as decided on 5 December? **[yes]**

## 7. Slices

Slices 1 to 4 are JavaScript only and can go out over the air, slice 2 on the phone only if its trial passes.

| # | Slice | Done when (and how it is checked) | Needs | Size |
|---|---|---|---|---|
| 1 | "Add photos" screen with crop and rotate | Task and comment, phone and web; several photos; remove, undo, redo, reset; offline; a comment with only photos can be sent; the uploaded file has no location data (test with a real photo) | none | M |
| 2 | Draw, Arrow, Box, Text, Hide | Trial on the Pixel first; marks are in the uploaded file, the thumbnail and the cover; nothing of a hidden part is in the file (test); ten large photos don't crash the app | 1 | L |
| 3 | Paste and drag on the web | Task and comment; photos open the screen, documents are added directly; limits and errors as today | 1 | S |
| 4 | "Draw on photo" in the viewer | Saves a new photo; the old one stays; only for people who may add attachments | 2 | S |
| later | Voice notes | Own RFC: record, pause, listen, add; microphone permission; Play data form | question 3, new build | L |

Every slice is also checked in light, dark and at 200% text, with TalkBack and by keyboard, on the Pixel and in narrow and
wide browser windows, with texts in all four languages, and gets tour pictures.

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | | To do | | |
| 2 | | To do | | |
| 3 | | To do | | |
| 4 | | To do | | |

## Sources

Read on 2026-12-26. WhatsApp's help pages were seen only as search extracts, and trimming in WhatsApp and Snapchat's tools
come from other sites, not from their own current help pages.

- WhatsApp: [edit photos and videos](https://faq.whatsapp.com/812276063311533/),
  [on web and desktop](https://faq.whatsapp.com/2609871315819906/),
  [voice messages](https://blog.whatsapp.com/making-voice-messages-better)
- Telegram: [drawing tools, shapes and blur](https://telegram.org/blog/hidden-media-zero-storage-profile-pics)
- Signal: [blur tools](https://signal.org/blog/blur-tools/)
- Slack: [add files](https://slack.com/help/articles/201330736),
  [audio and video clips](https://slack.com/help/articles/4406235165587-Record-audio-and-video-clips-in-Slack)
- Libraries: [image manipulator](https://docs.expo.dev/versions/latest/sdk/imagemanipulator/),
  [audio](https://docs.expo.dev/versions/latest/sdk/audio/), [video](https://docs.expo.dev/versions/latest/sdk/video/),
  [Skia on the web](https://wcandillon.github.io/react-native-skia/v2/docs/getting-started/web/)
- Prices: [Firebase](https://firebase.google.com/pricing), [Cloud Storage](https://cloud.google.com/storage/pricing)

## Changelog

- 2026-12-26 · Draft opened and sent for review.
