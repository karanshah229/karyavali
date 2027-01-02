# KD-87 · Photos, videos and voice notes: look and edit before adding

**Task:** KD-87 · **Status:** Approved, slices 1 to 4 built · **Started:** 2026-12-26 · **PR:** [#78](https://github.com/karanshah229/karyavali/pull/78) · **Approved:** 2026-12-31

Choosing a photo or video opens it full screen first, with the tools in a bar at the top and one "Add" button. Voice
notes are recorded, listened to and then added. Photos can go out over the air; voice notes and videos on the phone need
one new Android build.

## 1. Problem

Today a photo is added to a task the moment you choose it. You can't cut away the edges, point at the broken part or cover
a phone number. Videos are refused, and there is no way to say something instead of typing it.

The owner on KD-87, 2026-12-29: "Let's include voice video and images all 3 also for images instead let's show some sort of
a toolbar on top like WhatsApp does where you get click on crop and bunch of these things and then it open z editor app
right at first is the preview of the image and the toolbox on the top you can then click on send to send it on WhatsApp now
let's think how we can in corporate this sort of a flow in our app not exactly the same but something like this"

**How this was read:**

- Photos, videos and voice notes are all in.
- Choosing a photo opens the preview first. The tools are at the top, each opens its editor, and one button adds it.
- "Send it on WhatsApp" describes how WhatsApp works. Nothing is sent from Karyavali to WhatsApp; here the button adds the
  photo to the task or comment.

## 2. Goals and non-goals

Goals:

- See a photo or video, or hear a voice note, before anyone else does, and leave out the wrong one.
- Photo: crop, rotate, draw, arrow, box, text, hide private details. Video: trim, mute, choose the cover picture.
- Play videos and voice notes inside the task, on phone and web.
- Nobody has to edit: choosing and adding stays one extra tap.

Non-goals:

- Sending to WhatsApp, stickers, emoji, filters, music, disappearing photos.
- Drawing or writing on a video, joining videos, a written version of a voice note.
- Changing an attachment in place after it is added.
- A video or voice note as the photo that finishes a task (KD-91): that stays a photo.

Inventory row B18 (Attachments) now includes video and voice notes. **Decisions this changes:** "no video in v1"
(2026-12-05, B18/B20), and KD-8 (2026-12-18): a picture pasted into the notes opens the preview first (slice 2).

## 3. What the user sees

![Mockups: photo, crop, draw, video, voice note, 200% text and web, light and dark](KD-87-media-before-sending/mockup.png)

```mermaid
flowchart LR
  A[Add, or the paperclip on a comment] --> B[Take or choose photos and videos]
  A --> C[Record voice note]
  A --> D[Choose file]
  B --> E[Full-screen preview, tools on top]
  E --> F[A tool, then back to the preview]
  F --> E
  C --> G[Record, stop, listen]
  E --> H[Add]
  G --> H
  D --> I[Task or comment]
  H --> I
  I --> J[Uploads, also later when offline]
```

### Photo

1. The first photo fills the screen. At the top: Close, "1 of 3", Undo, Redo, Remove, and below them the tools.
2. **Crop** opens its own editor with "Done". Draw, Arrow, Box, Text and Hide work on the preview.
3. Several photos: a strip at the bottom, with "+" for more. Swipe, or tap one, to go to it. Each keeps its own edits.
4. **"Add 3"** adds them all. On a comment they go to the strip above the text and leave with "Send".

| Tool | How it works |
|---|---|
| Crop | Drag the corners; "Rotate" turns by 90°; shapes "Free", "Original", "Square" |
| Draw | Finger or mouse; five colours, three widths |
| Arrow, Box | Drag from start to end; then move, resize or delete it |
| Text | Up to 200 characters; same colours |
| Hide | A solid block. Not blur: blurred text can sometimes be read again |

Close asks "Discard changes?" only after an edit. GIFs are shown but can't be edited, or they would stop moving. When a
task needs a photo to finish (KD-91), that photo opens the same preview, and "Add" finishes the task as today.

### Video

1. Choose a video or take one with the phone's camera app. It can be in one batch with photos.
2. The same screen, with **Trim, Mute, Cover** at the top. Play and pause are on the video.
3. **Trim:** drag the ends of the film strip, or use − and + for one second. The length and approximate size are shown. A
   video over the limit opens with the first 2 minutes marked.
4. **Mute** removes the sound from the file. **Cover** picks the picture shown on the tile.
5. "Add": the phone makes the video smaller first ("Preparing video… 40%", with Cancel), then it uploads.

**Limit (question 1):** 2 minutes, made smaller to 720p, about 12 MB a minute. In the task a tile shows the cover picture,
a play sign and the length. A tap plays it in the viewer.

### Voice note

1. "Record voice note" in the Add menu, and a microphone button on a comment. The first time, Android asks for the
   microphone.
2. Recording starts, with the time and a moving level. **Pause, Stop, Delete.** Nothing has to be held down.
3. After Stop: listen, then **Delete, Record again** or **Add**. Nobody else can hear it before "Add".
4. In the task it is a row with play, a position bar and the length. Only one plays at a time.

**Limit (question 1):** 5 minutes, about 0.25 MB a minute. A call, or leaving the app, pauses the recording and keeps it.

### On the web

The same screens, as a large dialog, or full screen in a narrow window. Slice 2 adds pasting a screenshot and dragging files
in. Photos and playing work in every current browser; the differences are in recording and video:

| | Chrome, Edge (also Android) | Safari (Mac, iPhone) | Firefox on a computer | Firefox on Android |
|---|---|---|---|---|
| Record voice | Yes | Yes | Yes, in another format | Yes, in another format |
| Preview, cover | Yes | Yes | Yes | Yes |
| Make a video smaller, trim it | Yes | Yes from 26; before, only videos without sound or with "Mute" | Yes from 130 | **No**: only a video already within the limit, as it is, without its location |
| Take a video | From a file or the phone's camera | Same | From a file | Same as Chrome |

Where a tool can't work it is not shown, and one line says why: "This browser can't trim videos. Use the app or Chrome."
Some phones record in H.265, which not every browser can open. We always save H.264, and a browser that can't read the
chosen video says so.

### What stays the same

10 photos at once, 4 files on a comment, 10 MB for photos, voice notes and documents, who may add or delete, waiting
offline, History, documents, profile photos and Linked tasks.

## 4. Design

### What works today and what needs a new Android build

Checked on 2026-12-29 against Expo 58.1 and React Native 0.88.1.

| For | Phone | Web | New Android build? |
|---|---|---|---|
| Crop, rotate | `expo-image-manipulator` 58.0.16, in the app | Same | **No** |
| Showing marks | `react-native-svg` 15.16.0 and `react-native-gesture-handler`, in the app | Same | **No** |
| Saving marks into the photo | `react-native-svg` export (`toDataURL`), then the manipulator. **Needs a trial** | Browser canvas | **No**, if the trial passes; else `react-native-view-shot` 6.4.1 or Skia 2.14.0: **Yes** |
| Choosing or taking a video | `expo-image-picker` 58.0.10, in the app | Same | **No** |
| Playing video, cover picture | `expo-video` 58.0.14 | Plays; its cover pictures don't work on the web, so canvas | **Yes** |
| Trim, mute, make smaller | Own small module on Google's Media3 Transformer 1.9.1 | `mediabunny` 1.66.8 (MPL-2.0; about 200 KB compressed at most, loaded only when needed) | **Yes** |
| Recording and playing voice | `expo-audio` 58.0.12 (MIT) | Same, using the browser's recorder | **Yes** (library and microphone permission) |

`expo-audio` and `expo-video` are Expo's own versions for SDK 58 and both already use Media3 1.9.1.

**Why an own module for video.** Media3 copies the location of the original into the new file unless told not to (seen in
its source). None of the ready libraries fits:

| Library | Trim | Smaller | Location | Why not |
|---|---|---|---|---|
| `react-native-compressor` 2.0.6 | No | Yes | Kept unless switched off | No trimming, so a second library is needed |
| `react-native-media-toolkit` 2.4.6 | Yes | Yes | Nothing found that removes it | Built on the older Media3 1.5.1, first published April 2026, few users |
| `react-native-video-trim` 8.4.1 | Yes | Yes | Not checked | Brings its own FFmpeg (about 30 MB, according to the toolkit's README) and its own screen |

The app already has one own module (`karyavali-notify`). None of the three was found to work on the web. An iPhone app
would need the same module written for iOS; there is no iPhone release today.

**The build.** All native parts go into **one** build, 0.8.0, in slice 4, also those for video. Slices 5 to 7 are then
JavaScript only. Two things to know:

- Over-the-air updates reach only the same version. After 0.8.0, people on 0.7.0 get nothing new until they install it, or
  we publish twice for a while.
- The free Expo plan's Android builds are used up until 1 January 2027 (15 a month). The local build also works.

**Three settings that would break recording,** all to change in slice 4:

- `expo-image-picker` has `microphonePermission: false`, which blocks the microphone for the whole app.
- `firebase.json` sends `microphone=()`, which blocks it in every browser. It must be `microphone=(self)`.
- `expo-audio` adds a background playback service by default. Off (`enableBackgroundPlayback: false`), so Play asks for no
  extra declaration.

### Data, rules, Functions

- **Attachment:** new optional `durationMs`; `thumbPath`, `width` and `height` also for video. No migration.
- **Rules:** Firestore and Storage rules refuse `video/*` today. They will take `video/mp4` up to 30 MB; everything else
  stays at 10 MB. Voice notes already fit the Storage rules; `durationMs` must be added to the allowed fields.
- **Functions:** none new. No video work on the server.
- **Older apps** show a video or voice note as a file that opens in the phone's own player.

### App

A new `features/media-edit` opens between choosing and preparing; `pickAttachments` is split into those two steps. Edits are
a list of steps with positions relative to the photo, so undo is simple and a crop uses the full photo. The screen counts as
work in progress, so "Update ready" (KD-67) doesn't interrupt it.

**The risk in slice 3.** `react-native-svg` leaves the photo out of the export, without an error, if it is no longer in
memory. The slice starts with a trial on the Pixel, and the app checks the result before adding it.

**As built (slice 3, 2027-01-01).** What its source (15.16.0) says about `toDataURL` on Android:

| Found | What the app does |
|---|---|
| It gives a PNG in base64, made on the main thread. For a photo that is a few MB; for 12 megapixels it would be tens of MB | Marks are drawn on the picture in its saved size, at most about 3 megapixels |
| The photo is left out, without an error, when it is not in memory | A missing photo leaves see-through pixels: the result is refused. A see-through photo is compared with the marks drawn alone |
| It only draws what Android really puts on screen | A drawing of 4 dp, under all screens, in the root layout; 20 seconds at most, counted only while the app is open |
| Android's image cache may halve pictures longer than 2048 px (from memory, not checked) | Long pictures are handed over in parts of 2000 px |
| Text is set letter by letter, which breaks Hindi | Each line is set as a whole (`inlineSize`) |

All of it is in `data/print-marks.ts`: `printMarks(picture, edit, seeThrough)` gives a new picture of the same size, or fails. If the trial shows that it stutters or takes too much memory, `react-native-view-shot` replaces that one file (it writes a JPEG file, without base64), with the Android build of slice 4. Browsers draw on a canvas (`print-marks.web.ts`).

**As built (slice 4, 2027-01-01).**

| Part | How |
|---|---|
| Recorder on phones | `expo-audio`, one AAC `.m4a` per recording. Background recording and playback are off, so there is no foreground service |
| Recorder on the web | The browser's own, with `mediabunny` afterwards: it puts the sound into an ordinary MP4 with its index first, so that it plays while it loads and the length is known. Without it the browser's file is used |
| Size on the web | The app asks for 32 kbit/s, but Chrome on Windows wrote 96 (measured 2027-01-01, one channel, 6 seconds): about 0.7 MB a minute instead of 0.25, 3.6 MB for 5 minutes. Other systems and phones are not measured |
| A call, another app, a dark screen | The recording pauses and stays. Closing the app completely while it is paused loses it: an MP4 without its end can't be played |
| The language changed on another device | It rebuilds every screen, so it waits until nothing is in progress. Before, it threw a recording away (seen on the Pixel, 2027-01-02) |
| Code for 0.8.0 on 0.7.0 | The app asks whether the native part is there, so the same JavaScript also starts on 0.7.0, without the recorder |
| Own video module | `modules/karyavali-video`, Media3 1.9.1, Android only: `getInfo`, `prepare` (trim, mute, 720p, 1.5 Mbit/s, sound 64 kbit/s, one channel), `cancel`, progress. It writes no location and no other data of the original, and always encodes again when trimming. No screen uses it yet |
| Also added | `expo-keep-awake`, Expo's own library, which was already in the app through Expo |

### Making everything smaller before the upload

The owner, on approving: "Only ensure that we add compression to all types of media uploads so that our storage bill can be
controlled. Use the same compression tricks and techniques whatsapp and other social media apps use".

All of it happens on the phone or in the browser, before the upload, so it also saves mobile data. Files already on the
server are not touched.

**What is known about other apps.** "Source" means their published code or a page we read; the rest is marked.

| App | Photo | Video | Voice | How we know |
|---|---|---|---|---|
| WhatsApp, standard | Longest side 1600 px, always saved again, camera and location data removed | 480p (HD: 720p) | Opus, one channel | Photo: a study of 2016. Video: press. Voice: Meta's page for business messages. **Its JPEG quality and bit rates are not published; every number for them is a guess** |
| Signal, standard | 1600 px, JPEG 70, at most 1 MB, else the next smaller size (1024, 768, 512) | 480p at 1 Mbit/s; in some countries 720p at 1.5 to 2 | AAC 32 kbit/s, one channel | Source |
| Telegram | 1280 px, JPEG 80, small thumbnail of 90 px | not checked | not checked | Source |

**What the app did before, and the new targets:**

| Media | Until now | New | Slice |
|---|---|---|---|
| Photo on a task or comment, photo that finishes a task | 2048 px, JPEG 80 | **1600 px, JPEG 75; above 400 KB again at 65, then 55** | 1 |
| Screenshot or other PNG, also pasted | 2048 px, stays PNG | The smaller of JPEG as above and the original PNG | 1 |
| Picture with transparent parts | 2048 px, PNG | Stays PNG, 1600 px; above 400 KB made smaller in steps, not under 1024 px | 1 |
| Picture through "Choose file" | As a photo, but one that the phone gives no type for was uploaded **as it is, with its location** | As a photo, also without a type | 1 |
| Small JPEG (fits, and at most 256 KB) | Saved again, so a little worse each time | **The same picture; only camera data and location are taken out** | 1 |
| GIF | As it is, up to 10 MB | As it is, or it would stop moving; hidden data taken out | 1 |
| Thumbnail (grid, card cover) | 512 px, JPEG 70 | 512 px, JPEG 60 | 1 |
| Cover on a task | The photo itself | The same, so smaller with it | 1 |
| Profile photo | 512 px, JPEG 80 | 400 px, JPEG 70 | 1 |
| Project picture | There is none, only an icon and a colour | | |
| Video | Refused | H.264, 720p at 1.5 Mbit/s, AAC 64 kbit/s, one channel; never more than the original has | 5, 6 |
| Voice note | None | AAC 32 kbit/s, one channel | 4 |
| Documents such as PDF | As they are | As they are: not media | |

**Rules for every picture:**

- Whichever is smaller is uploaded: the new file, or the original without its hidden data. An edited photo is always new, so
  nothing that was cut off is in the file.
- **Very wide or tall pictures** keep at least 720 px on the short side, up to 4096 px on the long one. A long screenshot of
  1080 x 8000 would otherwise be 216 px wide and unreadable. Their limit in KB grows with the picture.
- **Large photos** are read at the size that is needed, one after the other, and freed again, so ten photos of 50 megapixels
  don't fill the memory.
- If it can't be done, the photo is not uploaded: "{name} couldn't be prepared.", as before.

**Why JPEG and not WebP.** WebP was about half the size again. But Safari can't write it, and it isn't known if WhatsApp takes
one shared from the phone. JPEG opens everywhere. Later, WebP in our storage with a JPEG made for sharing could halve photos
once more.

**Measured on 2026-12-31** in Chrome, as the web app does it (the screenshots "before", thumbnails, 1280 px and WebP with the
same encoders outside the browser). Android uses the same kind of JPEG encoder; not measured on the
phone. KB per file:

| Sample | Original | Before | New | Saved |
|---|---|---|---|---|
| Paper bill A4, 10 pt, 12 MP | 7,736 | 277 | 135 | 51% |
| Paper bill A4, 8 pt, 12 MP | 7,719 | 268 | 128 | 52% |
| Till receipt, 12 MP | 9,372 | 313 | 149 | 52% |
| Six photos, 9 MP (average) | 4,009 | 189 | 92 | 51% |
| Grass-like detail everywhere (worst case) | 5,349 | 1,073 | 453 (at JPEG 55) | 58% |
| Five screenshots (average) | 208 | 251 | 92 | 63% |
| Thumbnails (average) | | 16 | 14 | 15% |

The bills are drawn and then blurred, tilted and given camera noise; the photos are the wallpapers that come with Windows,
with noise added. Real phone photos can have more detail, so the tables below count with 250 KB per photo, about twice what was
measured.

**Is text still readable?** Share of words that the text recognition of Windows read correctly:

| | Before | 1600 px, 75 (new) | 1600 px, 55 | 1280 px, 80 (Telegram) | 1600 px, WebP 75 |
|---|---|---|---|---|---|
| A4, 10 pt | 98% | 98% | 98% | 88% | 100% |
| A4, 8 pt | 97% | 96% | 93% | **48%** | 94% |
| Receipt | 99% | 100% | 99% | 100% | 99% |

So the size in pixels matters for text, the quality hardly does: 1600 px stays, and only the quality goes down.

### Sizes, formats and slow networks

| | Saved as | Size | Limit |
|---|---|---|---|
| Photo | JPEG (PNG if transparent or smaller), 1600 px | about 0.25 MB | 10 MB |
| Video | MP4, H.264 720p at 1.5 Mbit/s, AAC sound at 64 kbit/s, one channel | 12 MB a minute | 2 minutes, 30 MB |
| Voice note | AAC (`.m4a`), one channel, 32 kbit/s | 0.25 MB a minute | 5 minutes |

H.264 and AAC play on every Android version and in all current browsers. Chrome from 126 and Safari can record voice as MP4.
Firefox records Opus; it plays on Android, but reports about Safari disagree, so it is put into an MP4 and tried in Safari.
The file is written so that it plays while it loads. The grid loads only cover pictures, the video itself after a tap.

| Upload speed | Photo (0.25 MB) | Video of 45 s (9 MB) | Video of 2 minutes (23 MB) |
|---|---|---|---|
| 1 Mbit/s | 2 s | 1 min 10 s | 3 min 8 s |
| 5 Mbit/s | under 1 s | 14 s | 38 s |
| 10 Mbit/s | under 1 s | 7 s | 19 s |

**In the background:** today's queue keeps files on the phone, waits offline and tries again. An upload goes on while Android
leaves the app running, but starts from zero if the app is closed. That is fine for photos and voice notes, and annoying for
a long video. Firebase's Android library can continue such an upload for a week, but the package we use doesn't offer it.
Slice 8 adds it, with a notification. On the web an upload runs while the tab is open and starts again when the app is next
opened.

### Cost

Prices: the first 5 GB stored and 100 GB downloaded a month are free (our storage is in us-central1). After that $0.020 per
GB a month stored and $0.12 per GB downloaded.

Assumed per person each month: 10 photos, 3 videos of 45 seconds and 10 voice notes of 30 seconds, each opened 4 times. That
is 30 MB added and 120 MB downloaded, a third less than in the first plan (45 and 181 MB); **videos are almost 90% of it**.

| Active people | Added a month | Stored after a year | Downloaded a month | Cost a month after a year |
|---|---|---|---|---|
| 10 | 0.3 GB | 4 GB | 1 GB | $0 |
| 100 | 3 GB | 36 GB | 12 GB | about $0.60 (was $1) |
| 1,000 | 30 GB | 360 GB | 120 GB | about $10 (was $21) |
| 10,000 | 300 GB | 3.6 TB | 1.2 TB | about $204 (was $317) |

Stored files grow every month, as nothing is deleted automatically. Google counts the free amount per billing account, so
another project on the same account may use part of it.

### Privacy

- **Microphone:** asked only at the first "Record voice note". Android's own question can't carry our text, so one line
  comes before it: "Karyavali uses the microphone only while you record a voice note." Refused: "Microphone is off" with
  "Open settings", like the camera. Taking a video uses the phone's camera app and needs no microphone permission.
- **Location:** photos are saved again, which drops it, as today. Videos lose it in our module, and on the web in
  `mediabunny`. A test reads the finished file. A video that can't be processed is not uploaded.
- **Only the edited version is uploaded** (question 3). Cut-off parts, removed sound and hidden details are not in the file.
  Android's fast trimming can leave cut parts inside the file, so it stays off.
- **Copies:** working copies are deleted after the upload, or on Close. Photos and videos you chose stay in your gallery.
- **Privacy page and Play form** change with slice 4: "Voice or sound recordings" and "Videos" are collected, optional. The
  Play notes now say that no audio is collected.

### Accessibility

- **TalkBack:** every tool, mark and handle has a name, such as "Arrow, 1 of 3" or "Start, 9 seconds". Recording says when it
  starts, pauses and stops. Playing never starts by itself.
- **Without dragging:** marks start in the middle and have buttons to move, resize and delete; Crop has buttons for each
  side; Trim has − and +. Only free drawing needs a finger or mouse; Arrow and Box do the same job.
- **Keyboard:** Tab reaches everything, arrows move, Shift + arrows resize, Delete removes, Ctrl+Z undoes, Space plays.
- **200% text:** the tools scroll sideways with their names. "Add" always stays in view.
- **Light and dark:** bars follow the theme; behind the photo it is black in both. Marks have a contrasting edge. Recording
  is shown by a word and the time, not only by red.
- **No captions:** a voice note can't be read. The comment text can say what is in it.

## 5. Options considered

| Option | Why not |
|---|---|
| Tools at the bottom (first draft) | The owner wants them on top. "Add" stays at the bottom, near the thumb |
| Upload videos as recorded | Much larger, and location stays in |
| Make videos smaller on the server | Costs money per video, and the unedited video would leave the phone |
| Hold to record, as in WhatsApp | Hard with TalkBack and shaky hands; easy to send by mistake |
| Skia for everything | Needs the new build even for photos, and about 2.9 MB more on the web |
| Keep the original next to the edit | Undoes "Hide" and doubles the storage |

## 6. Open questions

None. All three were answered with "yes" by the approval of 2026-12-31:

1. Limits: video up to 2 minutes at 720p, voice note up to 5 minutes? **[yes]**
2. Photos first over the air, then one new Android version (0.8.0) that everyone installs once for voice and video?
   **[yes]**
3. Upload only the edited version and not keep the original? **[yes]**

Settled on 2026-12-29: video and voice notes are in; the preview always comes first; the tools are on top.

## 7. Slices

Each can be released alone, in this order. S is small, M medium, L large, compared with each other.

| # | Slice | Done when | Goes out | Needs | Size |
|---|---|---|---|---|---|
| 1 | Photo preview with the toolbar, crop and rotate | Task, comment and KD-91 photo; several photos; remove, undo, redo | Over the air, web | none | M |
| 2 | Paste and drag on the web | Photos open the preview, documents are added directly | Web | 1 | S |
| 3 | Draw, Arrow, Box, Text, Hide | Trial on the Pixel first; marks are in the file, thumbnail and cover | Web; over the air if the trial passes, else with slice 4 | 1 | L |
| 4 | Voice notes, and version 0.8.0 with all native parts | Record, pause, listen, delete, add, play; permission refused; privacy page and Play form | **New Android build**, rules, web | question 2 | L |
| 5 | Video on the phone, playing on phone and web | Preview, trim, mute, cover, smaller, play; limits | Over the air to 0.8.0, rules, web | 1, 4 | L |
| 6 | Choosing and editing a video on the web | The table of browsers in section 3 | Web | 5 | M |
| 7 | "Draw on photo" in the viewer | Saves a new photo; the old one stays | Over the air, web | 3 | S |
| 8 | Large uploads continue after the app was closed | Notification with progress; continues where it stopped | **New Android build** | 5 | M |

Slice 8 only if uploads of videos turn out to fail often. The own video module is written and tried in slice 4, because it
must be in that build; its screens come in slice 5.

**Tests per slice:**

| # | Automatic | By hand |
|---|---|---|
| 1 | Steps, undo and crop sums; no location in the file; compression rules; upload from the preview in `e2e:web` | Ten large photos on the Pixel; offline |
| 2 | Paste and drop in `e2e:web`; limits | Screenshot from Windows and Mac |
| 3 | Pixels under "Hide" are the block's colour; marks are in the thumbnail | Pixel trial; TalkBack buttons |
| 4 | Recorder states; rules (`durationMs`, 10 MB); web recording with Chrome's fake microphone | Call during recording; Firefox and Safari; Bluetooth headset |
| 5 | Rules (video 30 MB, others 10 MB); finished file: length, H.264, no sound after Mute, **no location** | H.265 and HDR videos; closing the app; slow network; a cheap phone |
| 6 | Convert and trim in Chrome, Firefox and Playwright's WebKit | Real Safari and iPhone; Firefox on Android |
| 7 | The old photo is unchanged; who may add | |
| 8 | Continue after a stop, and after a week | Close the app in the middle |

Every slice is also checked in light, dark and at 200% text, with TalkBack and keyboard, in four languages, and gets tour
steps. The ux-spec, glossary ("Voice note"), data model and `play-store.md` change with the slice that needs it.

## 8. Decisions

Filled in on approval; each line is also added to features/decisions-log.md.

- 2026-12-29, the owner on KD-87: video and voice notes are in; the photo opens in a preview with the tools on top.
- 2026-12-31, approved: "RFC looks good. Only ensure that we add compression to all types of media uploads so that our storage
  bill can be controlled. Use the same compression tricks and techniques whatsapp and other social media apps use".
- With it: videos up to 2 minutes at 720p and voice notes up to 5 minutes; photos first over the air, then one new Android
  version (0.8.0) for voice and video; only the edited version is uploaded.
- Every kind of media is made smaller on the device before the upload, with the targets in section 4.

## 9. Progress

| # | Subtask | Status | Released in | Notes |
|---|---|---|---|---|
| 1 | Photo preview, crop and rotate; smaller photos everywhere | Built, not released | | Browser tests pass; the phone is still to be checked |
| 2 | Paste and drag on the web | Built, PR pending, not released | | Browser tests pass in Chrome; Safari, Firefox and a Mac are not checked |
| 3 | Draw, Arrow, Box, Text, Hide | Built, PR pending, not released | | Saving on a phone is not tried yet: `kd87-draw` and the hybrid `kd87-draw-12mp` on the Pixel |
| 4 | Voice notes; version 0.8.0 with all native parts | Built, not released | | Browser tests, the dev build and `kd87-voice` on the Pixel (light, dark, 200%) pass. The video module has unit tests for its sums only |
| 5 | | To do | | |
| 6 | | To do | | |
| 7 | | To do | | |
| 8 | | To do | | |

## 10. Not verified yet

- Saving marks with `react-native-svg` on Android: built, the trial on the Pixel is still to come.
- Parts of slice 4 on a phone. It builds together on React Native 0.88 (dev build of 2027-01-02, 69 MB with two kinds of
  processor), and recording and playing work on the Pixel; a real call, Bluetooth and the video module have not been tried.
- How long a phone takes to make a video smaller, how much larger the app gets, and real file sizes. The sizes above are
  calculated from the bit rates.
- That `mediabunny` removes the location from every phone's video, and sound in Firefox (it may need an extra encoder).
- Opus from Firefox in Safari: bug reports disagree and Apple's page could not be read.
- Whether Play wants a form for the microphone. Google's page on permissions doesn't mention it.
- WhatsApp's current screen: its help page could not be read; the owner's description was followed.
- WhatsApp's own quality settings: not published. 1600 px comes from a study of 2016 and fits what the press writes today.
- File sizes on a real phone, and the bit rates for video and voice: no phone recording was made smaller yet.

## Sources

Read on 2026-12-29:

- Expo SDK 58: [audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/),
  [video](https://docs.expo.dev/versions/v58.0.0/sdk/video/),
  [image picker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/),
  [file system](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [Expo prices](https://expo.dev/pricing); versions
  and licences from npm, settings from the packages' source
- Android: [Media3 Transformer](https://developer.android.com/media/media3/transformer/transformations) (also the warning
  about cut parts), [its source: location](https://github.com/androidx/media/blob/release/libraries/transformer/src/main/java/androidx/media3/transformer/FrameworkMuxer.java),
  [formats and bit rates](https://developer.android.com/media/platform/supported-formats),
  [long uploads](https://developer.android.com/develop/background-work/background-tasks/uidt)
- Libraries: [compressor](https://github.com/numandev1/react-native-compressor),
  [media toolkit](https://github.com/thangdevalone/react-native-media-toolkit),
  [video trim](https://github.com/maitrungduc1410/react-native-video-trim),
  [mediabunny](https://mediabunny.dev/guide/converting-media-files)
- Browsers: MDN's [compatibility data](https://github.com/mdn/browser-compat-data) 8.1.14 (17 December 2026),
  [Chrome 126](https://developer.chrome.com/release-notes/126),
  [Safari's recorder](https://webkit.org/blog/11353/mediarecorder-api/), [H.265](https://caniuse.com/hevc),
  [microphone header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/microphone)
- Firebase and Google: [prices](https://firebase.google.com/pricing), [storage prices](https://cloud.google.com/storage/pricing),
  [continuing uploads](https://firebase.google.com/docs/storage/android/upload-files),
  [Play data types](https://support.google.com/googleplay/android-developer/answer/10787469)

Read on 2026-12-31, for the compression:

- WhatsApp: [study of what networks do to photos](https://arxiv.org/html/1610.06347v1) (1600 px, always saved again, data
  removed), [480p and 720p](https://www.techradar.com/nz/phones/this-whatsapp-setting-will-upgrade-your-photos-and-videos-heres-how-to-use-it)
  (search result only; the page didn't open), [voice messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/audio-messages),
  [picture formats for businesses](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/image-messages)
- Signal's source: [photos](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/mms/PushMediaConstraints.java),
  [video](https://github.com/signalapp/Signal-Android/blob/main/lib/video/src/main/java/org/thoughtcrime/securesms/video/videoconverter/utils/VideoConstants.kt),
  [voice](https://github.com/signalapp/Signal-Android/blob/main/app/src/main/java/org/thoughtcrime/securesms/audio/AudioCodec.java)
- Telegram's source: [size](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/messenger/AndroidUtilities.java),
  [quality](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/messenger/SendMessagesHelper.java)
- [Browsers that can write WebP](https://caniuse.com/mdn-api_htmlcanvaselement_toblob_type_parameter_webp)

Read on 2026-12-26, for the first draft: [Telegram's drawing tools](https://telegram.org/blog/hidden-media-zero-storage-profile-pics),
[Signal's blur](https://signal.org/blog/blur-tools/), [Skia on the web](https://wcandillon.github.io/react-native-skia/v2/docs/getting-started/web/).

## Changelog

- 2026-12-26 · Draft opened and sent for review.
- 2026-12-29 · Reworked after the owner's answer: video and voice notes in, tools on top of a full-screen preview, new
  slices, costs and mockups.
- 2026-12-31 · Approved. Section on compression added; sizes, upload times and costs calculated again.
- 2027-01-01 · Slice 4 built: voice notes on phone and web, version 0.8.0 with the native parts for voice and video.
