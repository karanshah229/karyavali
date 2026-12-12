/**
 * Regression: the release build crashed on Android because NativeTabs `md` icons need
 * expo-symbols (an optional dependency of expo-router that fails only at runtime).
 * Every optional library the tab layout relies on must resolve.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('tab layout native dependencies', () => {
  const layout = readFileSync(
    path.join(__dirname, '..', '..', 'app', '(app)', '(tabs)', '_layout.tsx'),
    'utf8',
  );

  it('has expo-symbols installed when tabs use Material (md) icons', () => {
    if (!/\bmd=/.test(layout)) return;
    expect(() => require.resolve('expo-symbols')).not.toThrow();
    // The same check expo-router runs when it converts an `md` icon.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireExpoSymbols } = require('expo-router/build/optional-libraries/expo-symbols');
    expect(() => requireExpoSymbols('missing expo-symbols')).not.toThrow();
  });

  it('keeps every tab label visible on Android (4+ tabs default to selected-only)', () => {
    expect(layout).toMatch(/<NativeTabs[^.][^>]*labelVisibilityMode="labeled"/s);
  });

  it('orders the five tabs with Search in the centre and no search role (D3, F-3a)', () => {
    const order = [...layout.matchAll(/name="\((my-tasks|projects|search|inbox|settings)\)"/g)].map(
      (m) => m[1],
    );
    expect(order).toEqual(['my-tasks', 'projects', 'search', 'inbox', 'settings']);
    // role="search" makes iOS 26 place Search as a separate trailing button.
    expect(layout).not.toMatch(/\brole="search"/);
  });
});
