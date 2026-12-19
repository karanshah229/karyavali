const { isWeb } = require('nativewind/dist/tailwind/common');
const { hairlineWidth } = require('nativewind/theme');
const plugin = require('tailwindcss/plugin');

/** Colour utility backed by a CSS variable from global.css (HSL triplet). */
const v = (name) => `hsl(var(--${name}) / <alpha-value>)`;

const TAGS = ['gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple', 'pink'];

/**
 * Type scale (design-tokens.md §4). iOS and Android sizes differ, so each style has an `-ios`
 * and `-android` entry; the Text component picks one with `ios:` / `android:` prefixes.
 */
const type = {
  'large-title-ios': ['34px', { lineHeight: '41px', fontWeight: '700' }],
  'large-title-android': ['28px', { lineHeight: '36px', fontWeight: '400' }],
  'title1-ios': ['28px', { lineHeight: '34px', fontWeight: '700' }],
  'title1-android': ['24px', { lineHeight: '32px', fontWeight: '400' }],
  'title2-ios': ['22px', { lineHeight: '28px', fontWeight: '600' }],
  'title2-android': ['22px', { lineHeight: '28px', fontWeight: '400' }],
  'title3-ios': ['20px', { lineHeight: '25px', fontWeight: '600' }],
  'title3-android': ['22px', { lineHeight: '28px', fontWeight: '500' }],
  'headline-ios': ['17px', { lineHeight: '22px', fontWeight: '600' }],
  'headline-android': ['16px', { lineHeight: '24px', fontWeight: '500' }],
  'body-ios': ['17px', { lineHeight: '22px' }],
  'body-android': ['16px', { lineHeight: '24px' }],
  'callout-ios': ['16px', { lineHeight: '21px', fontWeight: '500' }],
  'callout-android': ['16px', { lineHeight: '24px', fontWeight: '500' }],
  'subhead-ios': ['15px', { lineHeight: '20px' }],
  'subhead-android': ['14px', { lineHeight: '20px' }],
  footnote: ['13px', { lineHeight: '18px' }],
  caption: ['12px', { lineHeight: '16px' }],
  'label-ios': ['15px', { lineHeight: '20px', fontWeight: '600' }],
  'label-android': ['14px', { lineHeight: '20px', fontWeight: '500' }],
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        border: v('border'),
        input: v('input'),
        ring: v('ring'),
        background: v('background'),
        foreground: v('foreground'),
        overlay: 'var(--overlay)',
        skeleton: v('skeleton'),
        primary: {
          DEFAULT: v('primary'),
          foreground: v('primary-foreground'),
          tint: v('primary-tint'),
        },
        secondary: { DEFAULT: v('secondary'), foreground: v('secondary-foreground') },
        destructive: {
          DEFAULT: v('destructive'),
          foreground: v('destructive-foreground'),
          tint: v('destructive-tint'),
        },
        success: { DEFAULT: v('success'), tint: v('success-tint') },
        warning: { DEFAULT: v('warning'), tint: v('warning-tint') },
        muted: { DEFAULT: v('muted'), foreground: v('muted-foreground') },
        accent: { DEFAULT: v('accent'), foreground: v('accent-foreground') },
        popover: { DEFAULT: v('popover'), foreground: v('popover-foreground') },
        card: { DEFAULT: v('card'), foreground: v('card-foreground') },
        /** `bg-segment-selected`: the selected segment, lighter than its `bg-muted` track (P5). */
        segment: { selected: v('segment-selected') },
        status: {
          'not-started': v('status-not-started'),
          'not-started-tint': v('status-not-started-tint'),
          'in-progress': v('status-in-progress'),
          'in-progress-tint': v('status-in-progress-tint'),
          done: v('status-done'),
          'done-tint': v('status-done-tint'),
        },
        priority: {
          urgent: v('priority-urgent'),
          high: v('priority-high'),
          'high-tint': v('priority-high-tint'),
          medium: v('priority-medium'),
          low: v('priority-low'),
        },
        blocked: { DEFAULT: v('blocked'), tint: v('blocked-tint') },
        dormant: v('dormant'),
        tag: Object.fromEntries(
          TAGS.flatMap((t) => [
            [`${t}-fg`, v(`tag-${t}-fg`)],
            [`${t}-bg`, v(`tag-${t}-bg`)],
          ]),
        ),
      },
      fontSize: type,
      /**
       * Radius scale (design-tokens.md §6, decision O3): src/theme/tokens.ts `radius`, kept in step
       * by src/theme/tailwind.test.ts. Use the semantic names. `sm` / `md` / `lg` / `xl` remain
       * until the KD-10.14 sweep moves their callers over; 10 is retired, so `md` is now 12.
       */
      borderRadius: {
        badge: '6px',
        control: '12px',
        group: '16px',
        pill: '9999px',
        sm: '6px',
        md: '12px',
        lg: 'var(--radius)',
        xl: '16px',
      },
      borderWidth: {
        hairline: hairlineWidth(),
      },
      minHeight: { target: '48px' },
      minWidth: { target: '48px' },
      /**
       * Named layout spacing (design-tokens.md §5): src/theme/tokens.ts `layout`. `px-gutter`
       * (16, screen edge and row padding), `gap-groups` / `mt-groups` (24, between groups),
       * `mt-stack` / `mb-stack` (8, header to its group, toolbar to the first block).
       */
      spacing: { fab: '56px', gutter: '16px', groups: '24px', stack: '8px' },
    },
  },
  future: {
    hoverOnlyWhenSupported: true,
  },
  plugins: [
    require('tailwindcss-animate'),
    // The web app uses the Android (Material) look, so `android:` classes apply there too.
    ...(isWeb ? [plugin(({ addVariant }) => addVariant('android', '&'))] : []),
  ],
};
