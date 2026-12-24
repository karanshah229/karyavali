# Karyavali design tokens — direction

Status: **v1.1, 2026-12-19** (v1.0 2026-11-29; v1.1 adds the KD-10 decisions O1–O5 from [ui-audit-2026-12.md](ui-audit-2026-12.md) §6: radius scale, layout spacing names, icon sizes, separators, row icon colour, toolbar search boundary; then `--segment-selected` for KD-10.9; KD-10.14 retired the legacy radius names and added the guardrail test), written with [ux-spec.md](ux-spec.md). Implemented with NativeWind + React Native Reusables (shadcn for React Native), so colours are CSS variables in the shadcn style (`--background`, `--foreground`, …) holding HSL triplets, used as `hsl(var(--token))`.

All contrast ratios below are computed with the WCAG 2.x relative-luminance formula, not estimated. The m0-plan contrast unit test should assert every pair in section 3.

## 1. Identity carried over from the old app

| Keep | Change |
|---|---|
| Brand blue (old app ≈ `#0A78D4`), tuned to `#0062C4` in light mode for AA text and `#4DA3FF` in dark | Drop the blue gradient header card |
| Near-black dark mode (`#0A0A0C` background, `#1A1A1D` cards) | Light mode gets a calm grey grouped background with white cards, as in iOS Settings |
| Rounded cards (12 pt), round completion circles, the floating "+" | Fewer borders in dark mode; elevation by surface lightness instead |
| Uppercase, letter-spaced section labels ("COMPLETED (1)") | Accent colours used only for meaning (status, priority, blocked), not decoration |

## 2. Colour tokens

### 2.1 Core (shadcn names)

| Token | Light hex | Light HSL | Dark hex | Dark HSL | Use |
|---|---|---|---|---|---|
| `--background` | `#F2F4F7` | `216 23.8% 95.9%` | `#0A0A0C` | `240 9.1% 4.3%` | Screen background, board background |
| `--foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Primary text, icons |
| `--card` | `#FFFFFF` | `0 0% 100%` | `#1A1A1D` | `240 5.5% 10.8%` | Cards, grouped rows, the sheet surface in dark (§7.2) |
| `--card-foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Text on cards |
| `--popover` | `#FFFFFF` | `0 0% 100%` | `#242428` | `240 5.3% 14.9%` | Menus, popovers, dialogs; groups and fields inside a sheet in dark (§7.2) |
| `--popover-foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Text in menus |
| `--primary` | `#0062C4` | `210 100% 38.4%` | `#4DA3FF` | `211 100% 65.1%` | Primary buttons, FAB, links, selected states, focus |
| `--primary-foreground` | `#FFFFFF` | `0 0% 100%` | `#04121F` | `209 77.1% 6.9%` | Text/icons on `--primary` (dark mode uses dark text on light blue: white on `#4DA3FF` fails AA) |
| `--secondary` | `#EEF0F3` | `216 17.2% 94.3%` | `#242428` | `240 5.3% 14.9%` | Secondary buttons, chips |
| `--secondary-foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Text on secondary |
| `--muted` | `#EEF0F3` | `216 17.2% 94.3%` | `#2A2B30` | `230 6.7% 17.6%` | Muted fills: dormant avatar, skeletons, inactive chips |
| `--muted-foreground` | `#5B6472` | `217 11.2% 40.2%` | `#A0A7B4` | `219 11.8% 66.7%` | Secondary text, metadata, placeholders |
| `--accent` | `#E8EBF0` | `218 21.1% 92.5%` | `#2E2F35` | `231 7.1% 19.4%` | Pressed/highlighted surfaces, drag-lifted card in dark |
| `--accent-foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Text on accent |
| `--destructive` | `#C4281C` | `4 75% 43.9%` | `#FF6B5E` | `5 100% 68.4%` | Delete, errors, overdue |
| `--destructive-foreground` | `#FFFFFF` | `0 0% 100%` | `#1A0503` | `5 79.3% 5.7%` | Text on destructive fill |
| `--border` | `#DCE1E8` | `215 20.7% 88.6%` | `#2E2F35` | `231 7.1% 19.4%` | Decorative hairlines, separators, card outline (light), the outline of search fields and toolbar buttons (O5, `SearchField`). Not relied on to identify controls |
| `--input` | `#7A8494` | `217 10.8% 52.9%` | `#6B7280` | `220 8.9% 46.1%` | Form text-field and checkbox boundaries (≥ 3:1, WCAG 1.4.11). Not search fields (O5) |
| `--ring` | `#0062C4` | `210 100% 38.4%` | `#4DA3FF` | `211 100% 65.1%` | Focus ring, 2 pt, offset 2 pt (KD-34: on web, keyboard focus of buttons, rows and checkboxes; a focused text box shows no ring, the caret marks it and a box with an edge turns that edge `--ring`) |
| `--radius` | `12px` | | `12px` | | Control radius (`rounded-control`; see section 6) |

**Boundaries: `--input` or `--border` (decision O5, 2026-12-19).** A form text field (name, notes, numbers, the People picker's group name) keeps the 3:1 `--input` outline: there the outline is how a person sees that it is a field (WCAG 1.4.11). The **search field in the screen toolbar** (search · filter · sort) uses the decorative `--border` hairline instead, the same as the filter and sort buttons next to it, so the three read as one toolbar. It stays identifiable without a 3:1 outline: a search icon in `--muted-foreground` (≥ 3:1 on `--card`), a placeholder that passes 4.5:1, a `--card` fill that differs from the screen background, and its fixed place at the top of the list. The 2 pt `--ring` focus outline (offset 2 pt) stays on every field, toolbar search included; on the web it is drawn around the whole search box (`data-search-field` in `web.css`), not the inner text box. **Search boxes in pickers (KD-10.3)** use the same `SearchField` and the same `--border` hairline. On a sheet the field keeps its `--card` fill: the sheet remaps `--card` one step above its own surface (§7.2), so it still differs from what is around it. The toolbar's filter and sort buttons share the field's fill, radius and hairline; when on they take a `--primary-tint` fill with a `--primary` edge and icon. The reasoning is also written next to the contrast pairs in `apps/mobile/src/theme/contrast-pairs.ts`: `--input` is asserted at 3:1, `--border` deliberately has no pair.

**Leading row icons (decision O4, 2026-12-19).** The icon at the start of a row (Settings, Project settings, task properties, People, Import and export, menus) is `--muted-foreground` at 20 (`icon-md`) everywhere, Settings included. `--primary` on a row icon means an action only: "Add …" rows, links and the selected check. Status, priority and other state icons keep the colours in 2.3–2.5.

### 2.2 App-specific

| Token | Light hex | Dark hex | Use |
|---|---|---|---|
| `--primary-tint` | `#E6F0FB` | `#0F2740` | Selected row, "Today" pill, icon tile (`IconTile`: empty states, setup slides, Inbox system rows), new-card highlight |
| `--success` | `#1F7A3A` | `#4CC774` | Success messages, "All changes saved" icon |
| `--success-tint` | `#E7F4EC` | `#10291A` | Success pill background |
| `--warning` | `#8A5A00` | `#F5C451` | Offline line icon, cautions |
| `--warning-tint` | `#FBF3E0` | `#2E2610` | Warning pill background |
| `--destructive-tint` | `#FCEBEA` | `#3A1512` | Error rows, blocked badge background |
| `--overlay` | `rgba(11,18,32,0.40)` | `rgba(0,0,0,0.60)` | Sheet and dialog scrim |
| `--skeleton` | `#EEF0F3` | `#2A2B30` | Loading placeholders (same as `--muted`) |
| `--segment-selected` | `#FFFFFF` | `#45464E` | The selected segment of a segmented control (and `Tabs`), one step above its `--muted` track. Dark: 1.51:1 lighter than the track, so it reads as raised, not pressed in (audit P5, KD-10.9). Only `--foreground` text goes on it (`--muted-foreground` on it is 3.88 in dark and fails) |

### 2.3 Status types

Every status in a project has one of three types. Colour follows the type, never the custom status name.

| Token pair | Type | Light fg / bg | Dark fg / bg | Icon (Lucide) | Shape logic |
|---|---|---|---|---|---|
| `--status-not-started` / `-tint` | Not started | `#5B6472` / `#EEF0F3` | `#A0A7B4` / `#2A2B30` | `circle` (outline) | Empty |
| `--status-in-progress` / `-tint` | In progress | `#0062C4` / `#E6F0FB` | `#4DA3FF` / `#0F2740` | `contrast` (half-filled circle) | Half |
| `--status-done` / `-tint` | Done | `#1F7A3A` / `#E7F4EC` | `#4CC774` / `#10291A` | `circle-check` (filled) | Full + check |

The completion circle on rows uses the same three shapes, so the shape alone tells the type.

### 2.4 Priority

| Token | Level | Light | Dark | Icon (Lucide) |
|---|---|---|---|---|
| `--priority-urgent` | Urgent | `#C4281C` | `#FF6B5E` | `chevrons-up` |
| `--priority-high` | High | `#B34700` | `#FF9F45` | `chevron-up` |
| `--priority-medium` | Medium | `#8A5A00` | `#F5C451` | `equal` |
| `--priority-low` | Low | `#5B6472` | `#A0A7B4` | `chevron-down` |
| — | None | no icon | no icon | — |

Optional pill backgrounds (used only in the filter sheet chips): `--priority-high-tint` `#FCEFE3` / `#33210F`; urgent reuses `--destructive-tint`, medium reuses `--warning-tint`, low reuses `--muted`.

Four different shapes; colour is a second signal only. In task detail and screen-reader labels the word is always present.

### 2.5 Blocked, dormant, sync, other states

| Token | Light | Dark | Icon | Text always shown |
|---|---|---|---|---|
| `--blocked` / `--blocked-tint` | `#C4281C` / `#FCEBEA` | `#FF6B5E` / `#3A1512` | `octagon-alert` | "Blocked" |
| `--dormant` (avatar ring, label) | `#5B6472` ring, dashed 1.5 pt, on `--muted` fill | `#A0A7B4` ring on `#2A2B30` | dashed ring (no icon) | "Not on Karyavali yet" |
| Overdue | `--destructive` | `--destructive` | `calendar-x` | date + screen reader "Overdue" |
| Due today | `--primary` | `--primary` | `calendar` | "Today" |
| Pending sync | `--muted-foreground` on `--muted` | same | `cloud-upload` | "Pending" |
| Sync failed | `--destructive` | `--destructive` | `cloud-alert` | "Not saved" / "Couldn't save your changes." |
| Offline | `--warning` icon, `--muted-foreground` text | same | `cloud-off` | "Offline · Changes are saved on this phone" |
| Pinned | `--muted-foreground` | same | `pin` | screen reader "Pinned" |
| Unread (Inbox, M2) | `--primary` dot 8 pt | same | dot | bold row text |
| Linked task (M3) | `--muted-foreground` | same | `layers` | source project name |
| Checklist item | `--input` border, `--primary` when checked | same | `square` / `square-check` | — |

Dormant deliberately uses neutral grey, not warning or error colours (glossary: never shown as an error).

### 2.6 Tag palette

Tags show as pills: tinted background + darker text (light), dark tint + light text (dark). Nine colours; the picker shows the colour name for screen readers.

| Token | Name | Light fg / bg | Light ratio | Dark fg / bg | Dark ratio |
|---|---|---|---|---|---|
| `--tag-gray` | Grey | `#4B5563` / `#EEF0F3` | 6.62 | `#C9CED6` / `#2A2B30` | 8.93 |
| `--tag-red` | Red | `#B42318` / `#FDECEA` | 5.75 | `#FF8A80` / `#3A1714` | 7.01 |
| `--tag-orange` | Orange | `#A63F00` / `#FDEEE2` | 5.55 | `#FFAE6B` / `#38220F` | 8.21 |
| `--tag-amber` | Amber | `#7A5200` / `#FBF2DC` | 6.21 | `#F2C66D` / `#2F2711` | 9.21 |
| `--tag-green` | Green | `#1D6B35` / `#E5F3EA` | 5.72 | `#6FD68F` / `#12291A` | 8.61 |
| `--tag-teal` | Teal | `#0B6B6B` / `#E0F3F2` | 5.49 | `#5FD1CC` / `#0F2A2A` | 8.29 |
| `--tag-blue` | Blue | `#0057B0` / `#E5EFFA` | 6.04 | `#7DB8FF` / `#10233B` | 7.67 |
| `--tag-purple` | Purple | `#6B3FB8` / `#F0EAFB` | 5.90 | `#C2A3FF` / `#251B3B` | 7.68 |
| `--tag-pink` | Pink | `#A3245F` / `#FBE8F1` | 6.02 | `#FF8FC0` / `#3A1426` | 7.60 |

Name tokens `--tag-{name}-fg` and `--tag-{name}-bg`. Project icon colours reuse the 9 tag hues plus 3 brand shades; the letter/emoji colour on a project icon is chosen at runtime as white or `#0B1220`, whichever has the higher contrast.

### 2.7 High-contrast set (iOS Increase Contrast, Android high-contrast text)

| Token | Light | Dark |
|---|---|---|
| `--muted-foreground` | `#3F4754` | `#C3C8D1` |
| `--primary` / `--ring` | `#004E9E` (white on it 8.13) | `#7DB8FF` (`#04121F` on it 9.15) |
| `--border` | `#7A8494` (= `--input`) | `#6B7280` (= `--input`) |

## 3. Contrast ratios (computed)

AA thresholds: normal text 4.5, large text 3.0, UI boundaries/meaningful icons 3.0. Every pair passes.

### 3.1 Light theme

| Foreground | Background | Ratio | Needed | Result |
|---|---|---|---|---|
| `--foreground` `#0B1220` | `--card` `#FFFFFF` | 18.72 | 4.5 | Pass |
| `--foreground` `#0B1220` | `--background` `#F2F4F7` | 16.99 | 4.5 | Pass |
| `--foreground` `#0B1220` | `--secondary` `#EEF0F3` | 16.40 | 4.5 | Pass |
| `--foreground` `#0B1220` | `--accent` `#E8EBF0` | 15.67 | 4.5 | Pass |
| `--foreground` `#0B1220` | `--primary-tint` `#E6F0FB` | 16.25 | 4.5 | Pass |
| `--muted-foreground` `#5B6472` | `--card` `#FFFFFF` | 5.98 | 4.5 | Pass |
| `--muted-foreground` `#5B6472` | `--background` `#F2F4F7` | 5.43 | 4.5 | Pass |
| `--muted-foreground` `#5B6472` | `--muted` `#EEF0F3` | 5.24 | 4.5 | Pass |
| `--foreground` `#0B1220` | `--segment-selected` `#FFFFFF` | 18.72 | 4.5 | Pass |
| `--muted-foreground` `#5B6472` | `--accent` `#E8EBF0` | 5.01 | 4.5 | Pass |
| `--primary-foreground` `#FFFFFF` | `--primary` `#0062C4` | 5.93 | 4.5 | Pass |
| `--primary` `#0062C4` (link text) | `--card` `#FFFFFF` | 5.93 | 4.5 | Pass |
| `--primary` `#0062C4` | `--background` `#F2F4F7` | 5.38 | 4.5 | Pass |
| `--primary` `#0062C4` | `--secondary` `#EEF0F3` | 5.19 | 4.5 | Pass |
| `--primary` `#0062C4` | `--primary-tint` `#E6F0FB` | 5.14 | 4.5 | Pass |
| `--destructive-foreground` `#FFFFFF` | `--destructive` `#C4281C` | 5.73 | 4.5 | Pass |
| `--destructive` `#C4281C` | `--card` `#FFFFFF` | 5.73 | 4.5 | Pass |
| `--destructive` `#C4281C` | `--background` `#F2F4F7` | 5.20 | 4.5 | Pass |
| `--destructive` / `--blocked` `#C4281C` | `--destructive-tint` `#FCEBEA` | 4.97 | 4.5 | Pass |
| `--status-not-started` `#5B6472` | tint `#EEF0F3` | 5.24 | 4.5 | Pass |
| `--status-in-progress` `#0062C4` | tint `#E6F0FB` | 5.14 | 4.5 | Pass |
| `--status-done` `#1F7A3A` | tint `#E7F4EC` | 4.75 | 4.5 | Pass |
| `--status-done` / `--success` `#1F7A3A` | `--card` `#FFFFFF` | 5.38 | 4.5 | Pass |
| `--status-done` `#1F7A3A` | `--background` `#F2F4F7` | 4.88 | 4.5 | Pass |
| `--priority-high` `#B34700` | `--card` `#FFFFFF` | 5.50 | 4.5 | Pass |
| `--priority-high` `#B34700` | `--background` `#F2F4F7` | 4.99 | 4.5 | Pass |
| `--priority-high` `#B34700` | tint `#FCEFE3` | 4.87 | 4.5 | Pass |
| `--priority-medium` / `--warning` `#8A5A00` | `--card` `#FFFFFF` | 5.93 | 4.5 | Pass |
| `--priority-medium` `#8A5A00` | `--background` `#F2F4F7` | 5.38 | 4.5 | Pass |
| `--warning` `#8A5A00` | `--warning-tint` `#FBF3E0` | 5.36 | 4.5 | Pass |
| `--muted-foreground` `#5B6472` (Search "Go to" callout subtitle) | `--primary-tint` `#E6F0FB` | 5.19 | 4.5 | Pass |
| `--foreground` `#0B1220` (destructive callout text) | `--destructive-tint` `#FCEBEA` | 16.24 | 4.5 | Pass |
| `--primary` `#0062C4` (callout text action) | `--destructive-tint` `#FCEBEA` | 5.14 | 4.5 | Pass |
| `--input` `#7A8494` (boundary) | `--card` `#FFFFFF` | 3.78 | 3.0 | Pass |
| `--input` `#7A8494` (boundary) | `--background` `#F2F4F7` | 3.43 | 3.0 | Pass |
| `--ring` `#0062C4` | `--card` `#FFFFFF` | 5.93 | 3.0 | Pass |
| `--border` `#DCE1E8` | `--card` `#FFFFFF` | 1.31 | none (decorative) | n/a |

### 3.2 Dark theme

| Foreground | Background | Ratio | Needed | Result |
|---|---|---|---|---|
| `--foreground` `#F2F4F7` | `--background` `#0A0A0C` | 17.95 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--card` `#1A1A1D` | 15.76 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--popover` / `--secondary` `#242428` | 14.03 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--muted` `#2A2B30` | 12.82 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--accent` `#2E2F35` | 12.11 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--primary-tint` `#0F2740` | 13.77 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` | `--background` `#0A0A0C` | 8.18 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` | `--card` `#1A1A1D` | 7.18 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` | `--popover` `#242428` | 6.39 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` | `--muted` `#2A2B30` | 5.84 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` | `--accent` `#2E2F35` | 5.51 | 4.5 | Pass |
| `--foreground` `#F2F4F7` | `--segment-selected` `#45464E` | 8.51 | 4.5 | Pass |
| `--primary-foreground` `#04121F` | `--primary` `#4DA3FF` | 7.20 | 4.5 | Pass |
| `--primary` `#4DA3FF` (link text) | `--background` `#0A0A0C` | 7.53 | 4.5 | Pass |
| `--primary` `#4DA3FF` | `--card` `#1A1A1D` | 6.61 | 4.5 | Pass |
| `--primary` `#4DA3FF` | `--popover` `#242428` | 5.89 | 4.5 | Pass |
| `--primary` `#4DA3FF` (toolbar icon, on) | `--primary-tint` `#0F2740` | 5.78 | 4.5 | Pass |
| `--status-in-progress` `#4DA3FF` | tint `#0F2740` | 5.78 | 4.5 | Pass |
| `--destructive-foreground` `#1A0503` | `--destructive` `#FF6B5E` | 7.05 | 4.5 | Pass |
| `--destructive` / `--blocked` `#FF6B5E` | `--background` `#0A0A0C` | 7.08 | 4.5 | Pass |
| `--destructive` `#FF6B5E` | `--card` `#1A1A1D` | 6.22 | 4.5 | Pass |
| `--destructive` `#FF6B5E` | `--popover` `#242428` | 5.54 | 4.5 | Pass |
| `--blocked` `#FF6B5E` | `--blocked-tint` `#3A1512` | 5.80 | 4.5 | Pass |
| `--status-not-started` `#A0A7B4` | tint `#2A2B30` | 5.84 | 4.5 | Pass |
| `--status-done` / `--success` `#4CC774` | `--card` `#1A1A1D` | 8.04 | 4.5 | Pass |
| `--status-done` `#4CC774` | `--background` `#0A0A0C` | 9.16 | 4.5 | Pass |
| `--status-done` `#4CC774` | tint `#10291A` | 7.18 | 4.5 | Pass |
| `--priority-high` `#FF9F45` | `--card` `#1A1A1D` | 8.51 | 4.5 | Pass |
| `--priority-high` `#FF9F45` | tint `#33210F` | 7.54 | 4.5 | Pass |
| `--priority-medium` / `--warning` `#F5C451` | `--card` `#1A1A1D` | 10.66 | 4.5 | Pass |
| `--warning` `#F5C451` | `--warning-tint` `#2E2610` | 9.21 | 4.5 | Pass |
| `--muted-foreground` `#A0A7B4` (Search "Go to" callout subtitle) | `--primary-tint` `#0F2740` | 6.27 | 4.5 | Pass |
| `--foreground` `#F2F4F7` (destructive callout text) | `--destructive-tint` `#3A1512` | 14.71 | 4.5 | Pass |
| `--destructive` `#FF6B5E` (callout icon) | `--destructive-tint` `#3A1512` | 5.80 | 4.5 | Pass |
| `--primary` `#4DA3FF` (callout text action) | `--destructive-tint` `#3A1512` | 6.17 | 4.5 | Pass |
| `--input` `#6B7280` (boundary) | `--card` `#1A1A1D` | 3.59 | 3.0 | Pass |
| `--input` `#6B7280` (boundary) | `--background` `#0A0A0C` | 4.09 | 3.0 | Pass |
| `--input` `#6B7280` (boundary) | `--popover` `#242428` | 3.20 | 3.0 | Pass |
| `--ring` `#4DA3FF` | `--background` `#0A0A0C` | 7.53 | 3.0 | Pass |
| `--border` `#2E2F35` | `--card` `#1A1A1D` | 1.30 | none (decorative) | n/a |

Rules that follow from these numbers:
- Never put `--muted-foreground` text on status tints; use the status foreground instead. The one exception is `--primary-tint` in a primary `Callout` (the Search "Go to" subtitles, 5.19 light / 6.27 dark, asserted in `theme/contrast-pairs.ts`).
- In dark mode, never put white text on `--primary`; use `--primary-foreground`.
- The WhatsApp green `#25D366` is used only as an icon tint next to a text label; white text on it is 1.98 and fails.
- Disabled controls (exempt from contrast) use 38% opacity of their normal colours, and are always also explained (dimmed row + reason text where the reason is not obvious).

## 4. Typography

System fonts only: SF Pro on iOS (Text/Display switch is automatic), Roboto on Android. Sizes scale with Dynamic Type / font scale up to 200%. Line heights given in points; use `lineHeight` in RN scaled with the same multiplier.

| App token | iOS text style (size/line, weight) | Android M3 role (size/line, weight) | Use |
|---|---|---|---|
| `text-large-title` | Large Title 34/41 bold | Headline Medium 28/36 regular | Tab-root titles |
| `text-title1` | Title 1 28/34 bold | Headline Small 24/32 regular | Onboarding titles |
| `text-title2` | Title 2 22/28 semibold | Title Large 22/28 regular | Task title in detail |
| `text-title3` | Title 3 20/25 semibold | Title Large 22/28 medium | Empty-state titles (sheet titles use `headline`, §7.2); on Android, every header title, the project name on J3 included (`HEADER_TITLE_VARIANT`, ux-spec §9.7a) |
| `text-headline` | Headline 17/22 semibold | Title Medium 16/24 medium | Row titles needing emphasis, project names; header titles on iOS and the web |
| `text-body` | Body 17/22 regular | Body Large 16/24 regular | Task rows, fields, descriptions |
| `text-callout` | Callout 16/21 medium | Body Large 16/24 medium | Card titles |
| `text-subhead` | Subheadline 15/20 regular | Body Medium 14/20 regular | Subtitles, empty-state body |
| `text-footnote` | Footnote 13/18 regular | Body Small adjusted to 13/18 regular | Card meta, helper text, History |
| `text-caption` | Caption 1 12/16 regular; section headers 12/16 semibold uppercase, letter-spacing 0.6 | Label Medium 12/16 medium, uppercase, letter-spacing 0.5 | Section labels, badges |
| `text-label` | 15/20 semibold (buttons in compact places); full-width buttons use Headline 17/22 semibold | Label Large 14/20 medium | Buttons |

Rules:
- Nothing essential below 12 pt. Caption 2 (11 pt) is not used.
- Tabular numerals (`fontVariant: ['tabular-nums']`) for short IDs, counts and times.
- Weights: regular, medium, semibold, bold only.
- Truncation: titles never truncate to one line; cards allow 3 lines (5 at accessibility sizes).

## 5. Spacing and sizing

4 pt base grid.

| Token | Value | Typical use |
|---|---|---|
| `space-0.5` | 2 | Icon-to-text in tight badges |
| `space-1` | 4 | Chip internal vertical |
| `space-2` | 8 | Gap between cards, between meta items |
| `space-3` | 12 | Card padding, chip horizontal padding |
| `space-4` | 16 | Screen gutter (both platforms), section spacing inside cards |
| `space-5` | 20 | Between groups in forms |
| `space-6` | 24 | Between sections in detail |
| `space-8` | 32 | Empty-state block spacing, board column peek |
| `space-10` | 40 | Onboarding top spacing |
| `space-12` | 48 | Large separations |

Named layout spacing (decision 2026-12-19, audit P1/P13). Use these names for the layout of a list screen; the numeric scale stays for spacing inside components. Source: `layout` in `apps/mobile/src/theme/tokens.ts`; Tailwind `spacing` names in `tailwind.config.js` (a unit test keeps them in step).

| Name | Value | Tailwind | Use |
|---|---|---|---|
| `gutter` | 16 | `px-gutter`, `mx-gutter` | Screen edge to every block: toolbar, group, banner, group-header row. Also the horizontal padding of rows inside a group, so row text sits at 32 from the screen edge |
| `groups` | 24 | `gap-groups`, `mt-groups` | Between two groups or sections on a screen |
| `stack` | 8 | `mt-stack`, `mb-stack`, `gap-stack` | Between a group header and its group; between the toolbar and the first block |

| Size token | Value |
|---|---|
| `target-min` | 44 pt iOS / 48 dp Android |
| `row-min` | 44 pt iOS / 48 dp Android single-line; 60 pt with subtitle |
| `icon-sm` / `icon-md` / `icon-lg` | 16 / 20 / 24. The `Icon` component takes them by name: `size="sm"` / `"md"` / `"lg"`; `size` is required (no default, KD-10.14). Only these three, plus 28 inside the empty-state tile and on the FAB. `sm`: inline with small text, meta icons in rows and cards, and in chips. `md`: leading and trailing row icons, toolbar, a leading icon on a line of text. `lg`: header actions, checkboxes (to match the 24 completion circle). An icon next to text sets `scaleWithText`. `src/theme/design-guardrails.test.ts` fails on a number literal for `<Icon size>` (allow-list: the FAB's 28) |
| `avatar-xs` / `sm` / `md` / `lg` / `xl` | 20 (History, facepile) / 24 / 32 (header) / 40 (rows) / 96 (profile) |
| `fab` | 56 |
| `completion-circle` | 24 visual, 44/48 target |
| `board-column-width` | screen width − 16 (gutter) − 32 (peek); full width at accessibility sizes |

## 6. Radii

Four values only, named by what they shape (decision O3, 2026-12-19; replaces the v1.0 table of `sm` 6 / `md` 10 / `lg` 12 / `xl` 16). **10 is retired.** Source: `radius` in `apps/mobile/src/theme/tokens.ts`; Tailwind names in `tailwind.config.js`.

| Token | Value | Tailwind | Use |
|---|---|---|---|
| `radius-badge` | 6 | `rounded-badge` | Badges, checklist squares, the Blocked pill |
| `radius-control` (= `--radius`) | 12 | `rounded-control` | Text fields, search, buttons, segmented control (track and segments), tabs, toolbar icon buttons, board cards, icon tiles (`IconTile`, 56 and 40), skeleton rows |
| `radius-group` | 16 | `rounded-group` | Grouped lists (Settings look), banners and info cards, board columns, sheet top corners, dialogs (and the sheet shown as a dialog on wide web windows) |
| `radius-pill` | 9999 | `rounded-pill` | Chips, avatars, completion circles, the FAB, round icon buttons, switches |

- The legacy Tailwind names are gone (KD-10.14): every `rounded-sm/md/lg/xl/2xl` and arbitrary radius (`rounded-[10px]`, `rounded-[6px]`) moved to a semantic name, and `tailwind.config.js` defines only the four. `src/theme/design-guardrails.test.ts` fails on a raw Tailwind radius, a bare `rounded` or an arbitrary one; the comment composer's 24 pill (`rounded-3xl`) is its one allow-listed exception.
- **Small square tiles** (the 24 Layers tile of a Linked task in Table view and Linked task detail) take `radius-badge` 6, so they read as squares, not circles, next to the round completion circles.
- **Project icon**: a rounded square whose radius is a quarter of its size (10 at 40), not a scale value. It is a shape that tells projects (squares) from people (circles).
- **Comment composer**: stays a 24 pill on purpose (chat convention), not a control radius.
- **Task notes** (KD-10.11): the notes box takes `radius-group` both when shown and while editing, so it keeps its shape when tapped. It is still a form field while editing (3:1 `--input` outline, which turns `--ring` while focused on web, KD-34); the group radius is the one exception to "text fields use `radius-control`".
- Sheet corners on phones use `radius-group`, not a platform value, so sheets match the groups inside them.
- **Segmented control** (KD-10.9): the track and its segments both use `radius-control` 12, with a 4 inset. Truly concentric segment corners would be 12 − 4 = 8, which is off the scale; at a 48 high segment the 4 difference barely shows, so the scale wins over geometry. Not 6 (`badge`): it reads as square next to the 12 track.

## 7. Elevation

Light mode uses soft shadows; dark mode uses surface lightness (background → card → popover → accent) and no shadows except while dragging.

| Token | Light | Dark | Android elevation | Use |
|---|---|---|---|---|
| `elevation-0` | none, 1 pt `--border` outline on cards | none | 0 | Cards at rest, rows |
| `elevation-1` | `0 1 2 rgba(11,18,32,0.06)` + outline | surface `--card` | 1 dp | Cards on the board |
| `elevation-2` | `0 4 12 rgba(11,18,32,0.10)` | surface `--popover` | 3 dp | Menus, popovers, FAB |
| `elevation-drag` | `0 8 24 rgba(11,18,32,0.18)`, scale 1.03 | surface `--accent` + `0 8 24 rgba(0,0,0,0.5)` + 1 pt `--input` outline | 8 dp | Card being dragged |
| `elevation-sheet` | system | system | system | Sheets and dialogs over `--overlay` |

**Selected segment** (KD-10.9): in light, `--segment-selected` (white) with a soft shadow (`shadow-sm`, black 10%) on the `--muted` track, like `elevation-1`; in dark, the lighter `--segment-selected` grey and no shadow. The rule from audit P5 applies: a selected or raised thing is never darker than what it sits on. The label is semibold `--foreground` when selected and `--muted-foreground` otherwise, so the state never rests on the fill alone. The Board / Swimlanes status strip uses the same label logic with a 2 pt `--primary` underline instead of a fill.

### 7.1 Groups and separators (decisions O1 and O2, 2026-12-19)

- **Lists of rows sit in inset rounded groups on every platform** (O1): 16 gutter, `--card` fill, `radius-group` 16, first and last rows clipped to the group. This replaces the v1 rule "iOS inset grouped, Android full-bleed" (ux-spec §15). Full-bleed stays only for canvases that scroll in two directions: Board, Table and the Calendar grid.
- **Rows inside a group are separated by one inset hairline** (O2): `--border`, `hairline` width, starting at the row's text column (after the leading icon, avatar or circle) and running to the group's right edge. No hairline above the first row or below the last. Rows do not draw their own separators; the group does.
- Group header: `section` text style, "Name · n", text at 32 from the screen edge (P13). In a `ListSection` it sits 8 (`stack`) above its group. Over virtualised task lists it is `GroupHeader` (`apps/mobile/src/components/group-header.tsx`): 48 high on `--background` (sticky), optional leading icon and trailing fold chevron. The Calendar agenda uses it for the day header and "No due date · n" (its rows are task rows in all but the checkbox: the 48 leading column with the status at 24 that grows with the text, and each group is one `RowGroup` (`components/row-group.tsx`) whose single fill leaves no seam between rows at large text); Swimlanes uses it for lane headers with `placement="column"` (no screen gutter, no fill, text 12 in from the column's 8 padding so it lines up with the card text, and a leading avatar, priority icon or tag dot). Board column titles stay `headline` with the same "Name · n" count.
- Built as `ListSection` / `ListRow` in `apps/mobile/src/components/list-row.tsx` (KD-10.4). `ListSection` draws the group, the header and the footnote (both at 16 inside the group, so 32 from the screen edge); each `ListRow` learns its place in the group and draws the hairline above its text column when it is not first, so a leading icon or avatar leaves the hairline short of it. `ListRow` slots: leading `icon` (`--muted-foreground`, `md`, red on destructive rows) or `avatar`, `value`, `switch` (the whole row is the switch), `selected` (check in `--primary`), `detail` (under the text, e.g. a progress bar) and `trailing`. Added for the project settings screens (KD-10.5): `accessory` for controls that act on their own beside the row's button (Move up / Move down on Statuses, a condition's remove X, a rule's switch, the due-date stepper), drawn outside the row's button so no button sits inside another, with the hairline running on under them; `primary` for "Add …" rows and links (title and icon in `--primary`, O4), placed as the last row of their group; `disabled` (dimmed, read as disabled); `richTitle` when the title needs styling (names in bold in member history), the plain `title` staying the spoken label. `expanded` for a row that opens choices under it (the Copy and Share sheets' Project and Template rows, KD-10.14), read as expanded or collapsed. Virtualised lists (People, Groups) wrap each row in `ListGroupItem` (gutter, fill, radius on the first and last item). A row that is not a `ListRow` gets no hairline: move it onto `ListRow` rather than drawing one by hand. A text field on a grouped-list screen is labelled with `FormField` (`apps/mobile/src/components/form-field.tsx`): the label in the `section` style at the row text inset, 8 above the field, so field labels line up with group headers (P13). Every labelled text field uses it, on forms outside the grouped lists too (Edit profile and Your profile "NAME", Add by phone number "PHONE NUMBER" and "NAME" with its help line), so the same field reads the same everywhere; the old mixed-case `Label` is gone. The hairline is a `borderTopWidth: StyleSheet.hairlineWidth` style, not the Tailwind `border-*-hairline` class, which compiles to invalid CSS on the web.
- **Task detail (KD-10.11).** T3's groups are not `ListSection`s (their rows hold chips, facepiles, inline editors), so they use `DETAIL_GROUP` (`--card`, `rounded-group`) and `RowHairline` from `apps/mobile/src/features/tasks/components/property-row.tsx`: a row that is not last in its group draws the hairline at its bottom edge (the "Add relation" row at its top), starting at the text column. After a leading `md` icon that is 16 + 20 + 12 = 48 at normal text and grows with the icon (`useDetailTextInset`); after the 48 circle or checkbox column of subtask and checklist rows it is a fixed 48. The Comments thread uses the same `--card` group surface as History's entries. Section headers there are `SectionHeader` (`section` style, text at 32, 24 above, 8 to the group).
- Virtualised lists (List view, My Tasks, Search, Archived and Deleted tasks, Projects) cannot wrap a group in one view, so each row sits in a `GroupItem` (`apps/mobile/src/components/row-group.tsx`) that takes the row's position (first / middle / last / only) and the hairline inset. `ListGroupItem` is the same slot without an inset (KD-10.14): its `ListRow` draws the hairline from its own text column. Project rows (and the Projects skeleton): inset 68 (16 padding, 40 project icon, 12 gap). Rows that are neither `ListRow`s nor `GroupItem`s but sit in a group (a field's option editor, the template preview's switch row) use `RowHairline` with their text inset. Hand-drawn `border-t` / `border-b border-border` separators in `src/features` fail `src/theme/design-guardrails.test.ts`; the allow-listed exceptions are edges, not row separators: Table grid lines, the status strip baseline, the Calendar month / agenda divider, the composer and mention list edges, the description toolbar, the People picker's bottom bars and menu section lines. Task rows: inset 52 (`TASK_ROW_TEXT_INSET`), the text column after the 48 leading circle column. Calendar agenda rows (and the undated rows) sit in `GroupItem`s too, with the same 52 inset (12 padding, 32 status-icon column, 8 gap).
- Bottom of a list under the FAB: `FAB_CLEARANCE` (`components/ui/fab.tsx`) = 16 (FAB offset) + 56 (FAB) + 24 (`groups`) = 96, on every list of a screen with a FAB, so the last row clears it.

### 7.2 Sheets: surface and header (KD-10.6, audit F8, F17, P16)

**Surface.** A sheet is a raised screen. Its own fill is `--background` in light (`#F2F4F7`) and `--card` in dark (`#1A1A1D`). Inside it, `Sheet` (`apps/mobile/src/components/ui/sheet.tsx`, `SHEET_SURFACE`) sets three CSS variables with NativeWind `vars()`, inherited on native and web:

| Inside a sheet | Light | Dark |
|---|---|---|
| `--background` (the sheet surface; sticky bars that must match it) | `#F2F4F7` (`--background`) | `#1A1A1D` (`--card`) |
| `--card` (groups, `ListSection`, `ListRow`, `Input`, `Chip`, `SearchField`) | `#FFFFFF` (`--card`) | `#242428` (`--popover`) |
| `--secondary` (secondary buttons, steppers, day chips) | `#FFFFFF` (`--card`) | `#242428` (`--popover`) |

So the same classes give the same picture as on a screen: groups are filled, radius 16, with no outline (P6), and a raised thing is lighter than what it sits on in dark (P5). Do not use `bg-muted` for a fill on the sheet surface (in light it is almost the surface colour); use `bg-card`. Text pairs on `--popover` are asserted in `theme/contrast-pairs.ts`. Dialogs stay `--popover` with no remap, so a list inside a dialog keeps a `--border` hairline edge.

**Header.** `SheetHeader` (`components/ui/sheet-header.tsx`) sits under the grabber: the title on the left in `headline`, at the 16 inset, wrapping at large text; an optional muted description under it; then one control at the end: the × (24, `--primary`, label "Close" or the sheet's own) or a text action in semibold `--primary` ("Done", "Reset"). Never both. A step inside the sheet adds a back arrow (24, `--primary`) before the title. Which sheets get which: ux-spec §7.

**Footer.** `SheetFooter` holds the primary action of a sheet that creates or commits, as a full-width button (or two side by side), 16 from the edges, and pads for the bottom safe area itself. It stays below the scrolling body and rides on the keyboard with the sheet.

**Filter and Sort sheets** (KD-10.7). `OptionsSheet` (`apps/mobile/src/components/options-sheet.tsx`) builds all eight on this surface: sections 24 apart (`groups`), each a `section` header at the row text inset 8 above one filled group. A single choice is `ChoiceGroup` (a `ListSection` of radio `ListRow`s, check in `--primary`); a multi choice is `ChipGroup` (chips wrapping inside a `--card` group with 16 / 12 padding, so the first chip lines up with the header text). Unselected chips keep their `--input` outline (P6), which also sets them apart from the group's fill. The Filter footer is `OptionsFooter` on `SheetFooter`: two ghost text buttons and the primary, which grows to the rest of the row and wraps onto its own line when the row is too narrow.

**Menus.** `ActionSheet` and `OptionMenu` rows: 48 minimum, 16 inset, leading icon `md` in `--muted-foreground` (status and priority keep their colour, destructive rows red), a line above every section after the first, titled or not.

### 7.3 Callouts: banners and info cards (KD-10.10, audit F9)

One component, `Callout` (`apps/mobile/src/components/callout.tsx`), for every banner and info card. It replaces four styles (muted fill radius 16, card fill radius 16, `Card` with an outline radius 12, muted fill on a sheet). The last hand-built banners (Move to project "Moving…" and "Couldn't move", KD-10.14) moved onto it, and the unused `Card` primitive was removed.

| Part | Value |
|---|---|
| Box | `radius-group` 16, 16 padding, no outline (P6), at the 16 gutter (the caller places it: a padded screen, or `mx-gutter` in an edge-to-edge list) |
| Icon | Optional, leading, `md` 20, scales with text, in the tone's icon colour; 12 gap to the text column. Left out where the text needs the full width (the "See who's on Karyavali" cards, KD-27). `leading` takes another element in that column instead (the spinner of "Moving to {project}…", KD-10.14) |
| Title | Optional, `headline`, announced as a heading |
| Text | `subhead`; `--foreground`, or `--muted-foreground` under a title. Rich text (bold names, several lines) is passed in as its own `Text` |
| Actions | Under the text, wrapping, 8 apart. At most one filled `Button` (the action the card asks for); the others are text buttons in `--primary`, the first one's label in line with the text, their 48 dp target reaching into the padding |
| Dismiss | Optional 48 dp "×" (`md`, `--muted-foreground`) at the top right, its icon 16 from the corner; a label is required |
| Whole card as one button | Optional (Search "Go to HOME-12"), pressed at 90% opacity |

| Tone | Fill | Icon | Use |
|---|---|---|---|
| `neutral` | `--card` (on a sheet, the raised group fill: white in light, `--popover` in dark, §7.2) | `--muted-foreground` | Notes, invitations, permission asks, the rule summary |
| `primary` | `--primary-tint` | `--primary` | Something to go to (Search "Go to HOME-12") |
| `destructive` | `--destructive-tint` | `--destructive` | Something stopped or refused (paused rule, refused Linked task) |

Text on each fill is asserted in `theme/contrast-pairs.ts` (§3). Never `bg-muted` for a callout: in light it is almost the screen and sheet surface colour.

### 7.4 Floating "+" (FAB) and header actions (KD-30)

One component, `Fab` (`apps/mobile/src/components/ui/fab.tsx`), for every list screen's create action (ux-spec 9.8 lists the screens and the rule). Header actions (`HeaderIconButton`, ux-spec 9.7a) are for other icon actions (filter, More, Share); a list's create "+" is never in the header.

| Part | Value |
|---|---|
| Shape | `size.fab` 56 circle (`size-fab`, `radius-pill`), `--primary` fill, `elevation-2` shadow; the same in light and dark (`--primary` is the dark-theme blue there, with `--primary-foreground` on it, §3) |
| Icon | Plus, 28 (the allow-listed size), `--primary-foreground`. Only the plus: the label says what it makes |
| Place | Absolute, 16 from the right and 16 above the content bottom (above the tab bar, or the web's narrow bottom bar; beside the rail on a wide web window). Last child of the screen, so it comes after the content in reading order |
| Label | The glossary wording of the action: "New template", "New group", "Add people", "Add field", "New tag", "Add rule", "Add by phone number", "New task", "New project" |
| Lists under it | `FAB_CLEARANCE` (96) bottom padding (§7.1 note), so the last row, "+ Add …" row or "Delete group" scrolls clear |
| While empty | Not rendered when the empty content has its own add button (ux-spec 9.8 lists the screens); rendered while loading |
| At a limit, without rights | Not rendered (no disabled FAB); the list's footnote explains the limit |

## 8. Motion

| Token | Value | Use |
|---|---|---|
| `duration-fast` | 150 ms | Press states, lift |
| `duration-base` | 220 ms | Collapses, fades, drop |
| `duration-slow` | 320 ms | Larger layout changes |
| `ease-standard` | cubic-bezier(0.2, 0, 0, 1) | Fades and collapses |
| `spring-move` | damping 18, stiffness 220, mass 1 | Card drop, reorder |
| `delay-complete-collapse` | 1500 ms | Completed row stays visible before collapsing |

With Reduce Motion: replace movement with opacity changes at `duration-fast`; no springs, no shake, no pulse.

## 9. Icons

| Area | Set |
|---|---|
| Tab bar | SF Symbols (iOS): `checklist`, `folder`, `tray`, `magnifyingglass`. Material Symbols (Android): `checklist`, `folder`, `inbox`, `search` |
| Content | Lucide (default in React Native Reusables), 1.75 stroke at 20 pt |
| Status, priority, states | As listed in 2.3–2.5 |

## 10. Token reference block

For the NativeWind `global.css`, as a reference shape only (values above are authoritative):

```css
:root {
  --background: 216 23.8% 95.9%;
  --foreground: 220 48.8% 8.4%;
  --card: 0 0% 100%;
  --card-foreground: 220 48.8% 8.4%;
  --popover: 0 0% 100%;
  --popover-foreground: 220 48.8% 8.4%;
  --primary: 210 100% 38.4%;
  --primary-foreground: 0 0% 100%;
  --secondary: 216 17.2% 94.3%;
  --secondary-foreground: 220 48.8% 8.4%;
  --muted: 216 17.2% 94.3%;
  --muted-foreground: 217 11.2% 40.2%;
  --accent: 218 21.1% 92.5%;
  --accent-foreground: 220 48.8% 8.4%;
  --destructive: 4 75% 43.9%;
  --destructive-foreground: 0 0% 100%;
  --border: 215 20.7% 88.6%;
  --input: 217 10.8% 52.9%;
  --ring: 210 100% 38.4%;
  --radius: 12px;
  /* app-specific: --primary-tint, --success(-tint), --warning(-tint), --destructive-tint,
     --status-{not-started,in-progress,done}(-tint), --priority-{urgent,high,medium,low},
     --blocked(-tint), --dormant, --tag-{name}-fg/-bg, --overlay */
}
.dark {
  --background: 240 9.1% 4.3%;
  --foreground: 216 23.8% 95.9%;
  --card: 240 5.5% 10.8%;
  --card-foreground: 216 23.8% 95.9%;
  --popover: 240 5.3% 14.9%;
  --popover-foreground: 216 23.8% 95.9%;
  --primary: 211 100% 65.1%;
  --primary-foreground: 209 77.1% 6.9%;
  --secondary: 240 5.3% 14.9%;
  --secondary-foreground: 216 23.8% 95.9%;
  --muted: 230 6.7% 17.6%;
  --muted-foreground: 219 11.8% 66.7%;
  --accent: 231 7.1% 19.4%;
  --accent-foreground: 216 23.8% 95.9%;
  --destructive: 5 100% 68.4%;
  --destructive-foreground: 5 79.3% 5.7%;
  --border: 231 7.1% 19.4%;
  --input: 220 8.9% 46.1%;
  --ring: 211 100% 65.1%;
}
```

Status tints and priority values not listed in the block take the hex values from section 2.
