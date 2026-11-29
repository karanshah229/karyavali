# Karyavali design tokens — direction

Status: **v1.0, 2026-11-29**, written with [ux-spec.md](ux-spec.md). Implemented with NativeWind + React Native Reusables (shadcn for React Native), so colours are CSS variables in the shadcn style (`--background`, `--foreground`, …) holding HSL triplets, used as `hsl(var(--token))`.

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
| `--card` | `#FFFFFF` | `0 0% 100%` | `#1A1A1D` | `240 5.5% 10.8%` | Cards, grouped rows, sheets |
| `--card-foreground` | `#0B1220` | `220 48.8% 8.4%` | `#F2F4F7` | `216 23.8% 95.9%` | Text on cards |
| `--popover` | `#FFFFFF` | `0 0% 100%` | `#242428` | `240 5.3% 14.9%` | Menus, popovers, elevated sheets in dark |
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
| `--border` | `#DCE1E8` | `215 20.7% 88.6%` | `#2E2F35` | `231 7.1% 19.4%` | Decorative hairlines, separators, card outline (light). Not relied on to identify controls |
| `--input` | `#7A8494` | `217 10.8% 52.9%` | `#6B7280` | `220 8.9% 46.1%` | Text-field and checkbox boundaries (≥ 3:1, WCAG 1.4.11) |
| `--ring` | `#0062C4` | `210 100% 38.4%` | `#4DA3FF` | `211 100% 65.1%` | Focus ring, 2 pt, offset 2 pt |
| `--radius` | `12px` | | `12px` | | Base radius (see section 6) |

### 2.2 App-specific

| Token | Light hex | Dark hex | Use |
|---|---|---|---|
| `--primary-tint` | `#E6F0FB` | `#0F2740` | Selected row, "Today" pill, empty-state icon tile, new-card highlight |
| `--success` | `#1F7A3A` | `#4CC774` | Success messages, "All changes saved" icon |
| `--success-tint` | `#E7F4EC` | `#10291A` | Success pill background |
| `--warning` | `#8A5A00` | `#F5C451` | Offline line icon, cautions |
| `--warning-tint` | `#FBF3E0` | `#2E2610` | Warning pill background |
| `--destructive-tint` | `#FCEBEA` | `#3A1512` | Error rows, blocked badge background |
| `--overlay` | `rgba(11,18,32,0.40)` | `rgba(0,0,0,0.60)` | Sheet and dialog scrim |
| `--skeleton` | `#EEF0F3` | `#2A2B30` | Loading placeholders (same as `--muted`) |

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
| `--primary-foreground` `#04121F` | `--primary` `#4DA3FF` | 7.20 | 4.5 | Pass |
| `--primary` `#4DA3FF` (link text) | `--background` `#0A0A0C` | 7.53 | 4.5 | Pass |
| `--primary` `#4DA3FF` | `--card` `#1A1A1D` | 6.61 | 4.5 | Pass |
| `--primary` `#4DA3FF` | `--popover` `#242428` | 5.89 | 4.5 | Pass |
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
| `--input` `#6B7280` (boundary) | `--card` `#1A1A1D` | 3.59 | 3.0 | Pass |
| `--input` `#6B7280` (boundary) | `--background` `#0A0A0C` | 4.09 | 3.0 | Pass |
| `--input` `#6B7280` (boundary) | `--popover` `#242428` | 3.20 | 3.0 | Pass |
| `--ring` `#4DA3FF` | `--background` `#0A0A0C` | 7.53 | 3.0 | Pass |
| `--border` `#2E2F35` | `--card` `#1A1A1D` | 1.30 | none (decorative) | n/a |

Rules that follow from these numbers:
- Never put `--muted-foreground` text on `--primary-tint` or status tints; use the status foreground instead.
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
| `text-title3` | Title 3 20/25 semibold | Title Large 22/28 medium | Empty-state titles, sheet titles |
| `text-headline` | Headline 17/22 semibold | Title Medium 16/24 medium | Row titles needing emphasis, project names |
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

| Size token | Value |
|---|---|
| `target-min` | 44 pt iOS / 48 dp Android |
| `row-min` | 44 pt iOS / 48 dp Android single-line; 60 pt with subtitle |
| `icon-sm` / `icon-md` / `icon-lg` | 16 / 20 / 24 |
| `avatar-xs` / `sm` / `md` / `lg` / `xl` | 20 (History, facepile) / 24 / 32 (header) / 40 (rows) / 96 (profile) |
| `fab` | 56 |
| `completion-circle` | 24 visual, 44/48 target |
| `board-column-width` | screen width − 16 (gutter) − 32 (peek); full width at accessibility sizes |

## 6. Radii

| Token | Value | Use |
|---|---|---|
| `--radius` (`lg`) | 12 | Cards, grouped list sections, input groups |
| `radius-sm` | 6 | Checklist squares, small badges |
| `radius-md` | 10 | Text fields, buttons |
| `radius-xl` | 16 | Large tiles (empty-state icon tile), photo thumbnails |
| `radius-sheet` | system | iOS sheet corners and Android bottom sheet use platform values |
| `radius-full` | 9999 | Avatars, chips, pills, completion circles, FAB |
| Project icon | 10 (rounded square) | Distinguishes projects from people (circles) |

## 7. Elevation

Light mode uses soft shadows; dark mode uses surface lightness (background → card → popover → accent) and no shadows except while dragging.

| Token | Light | Dark | Android elevation | Use |
|---|---|---|---|---|
| `elevation-0` | none, 1 pt `--border` outline on cards | none | 0 | Cards at rest, rows |
| `elevation-1` | `0 1 2 rgba(11,18,32,0.06)` + outline | surface `--card` | 1 dp | Cards on the board |
| `elevation-2` | `0 4 12 rgba(11,18,32,0.10)` | surface `--popover` | 3 dp | Menus, popovers, FAB |
| `elevation-drag` | `0 8 24 rgba(11,18,32,0.18)`, scale 1.03 | surface `--accent` + `0 8 24 rgba(0,0,0,0.5)` + 1 pt `--input` outline | 8 dp | Card being dragged |
| `elevation-sheet` | system | system | system | Sheets and dialogs over `--overlay` |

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
