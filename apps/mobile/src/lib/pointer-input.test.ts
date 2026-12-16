import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Reanimated's Babel plugin turns gesture callbacks into UI-thread worklets only when their chain
 * starts at `Gesture.`. `helper(Gesture.Pan()).onStart(...)` compiles and works in browsers, but on
 * Android the callbacks run on the wrong thread and drags and hold menus stop working.
 */
it('never wraps the start of a gesture chain in a helper', () => {
  const root = path.join(__dirname, '..');
  const wrapped =
    /(?<![.\w])\w+\(\s*Gesture\.(Pan|Tap|LongPress|Pinch|Fling|Rotation|Native|Manual)\(/;
  const offenders = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => wrapped.test(readFileSync(path.join(root, file), 'utf8')));
  expect(offenders).toEqual([]);
});
