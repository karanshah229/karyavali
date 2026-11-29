import { cn } from '@/lib/utils';

import { buttonTextVariants } from './button';
import { textVariants } from './text';

/**
 * Guard for the Android clipping bug ("+ Add task" rendered as "+ Add", "Add your first task" as
 * "Add your first"): Text and Button labels must not shrink below their measured width unless a
 * screen opts in with `shrink` / `flex-1`. (NativeWind classes are not resolved to styles in Jest,
 * so the class lists are checked.)
 */
describe('Text and button labels do not shrink by default', () => {
  it('Text base classes include shrink-0', () => {
    expect(textVariants({}).split(' ')).toContain('shrink-0');
    for (const variant of ['title3', 'muted', 'section', 'footnote'] as const) {
      expect(textVariants({ variant }).split(' ')).toContain('shrink-0');
    }
  });

  it('button label classes use shrink-0, never shrink', () => {
    for (const variant of ['default', 'outline', 'ghost', 'link'] as const) {
      const classes = buttonTextVariants({ variant }).split(' ');
      expect(classes).toContain('shrink-0');
      expect(classes).not.toContain('shrink');
    }
  });

  it('an explicit shrink or flex-1 class wins over the default', () => {
    expect(cn(textVariants({}), 'shrink').split(' ')).not.toContain('shrink-0');
    expect(cn(textVariants({}), 'flex-1').split(' ')).toContain('flex-1');
  });
});
