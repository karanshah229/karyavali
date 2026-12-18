/**
 * Web set-up, imported once by the root layout before any screen renders:
 * 1. NativeWind classes reach animated components (NativeWind registers only plain ones);
 * 2. accessibility props are translated to ARIA on every React Native element (see ./aria.ts), and
 *    multi-line text boxes grow with their text (./auto-grow.ts).
 * NativeWind's JSX runtime looks each element type up in `interopComponents`, which is the hook.
 */
import { cssInterop } from 'nativewind';
import * as React from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { interopComponents } from 'react-native-css-interop/dist/runtime/api';
// Registers the plain components first, so the wrappers below are not replaced later.
import 'react-native-css-interop/dist/runtime/components';
import Reanimated from 'react-native-reanimated';

import { toAria, type Kind } from './aria';
import { autoGrows, useAutoGrow } from './auto-grow';
import { installBehaviour } from './behaviour';
import { registerServiceWorker } from './service-worker';
import './web.css';

const STYLE = { className: 'style' } as const;
const SCROLL = { className: 'style', contentContainerClassName: 'contentContainerStyle' } as const;
cssInterop(Animated.View, STYLE);
cssInterop(Animated.Text, STYLE);
cssInterop(Reanimated.View, STYLE);
cssInterop(Reanimated.Text, STYLE);
cssInterop(Reanimated.ScrollView, SCROLL);

type AnyComponent = React.ComponentType<Record<string, unknown>>;
const registry = interopComponents as Map<unknown, unknown>;

const KINDS: [unknown, Kind][] = [
  [View, 'view'],
  [Animated.View, 'view'],
  [Reanimated.View, 'view'],
  [Text, 'text'],
  [Pressable, 'pressable'],
  [TextInput, 'input'],
  [Image, 'image'],
  [ScrollView, 'other'],
  [Switch, 'other'],
  [ActivityIndicator, 'other'],
];

function setRef(ref: React.ForwardedRef<unknown>, value: unknown): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

for (const [base, kind] of KINDS) {
  const Inner = (registry.get(base) ?? base) as AnyComponent;
  const WithAria = React.forwardRef<unknown, Record<string, unknown>>(
    function WithAria(props, ref) {
      return React.createElement(Inner, { ...toAria(kind, props), ref });
    },
  );
  // Multi-line boxes start one line tall and grow with their text, as on phones (./auto-grow.ts).
  const TextBox = React.forwardRef<unknown, Record<string, unknown>>(function TextBox(props, ref) {
    const grow = autoGrows(props);
    const fit = useAutoGrow(grow);
    const both = React.useCallback(
      (node: unknown) => {
        fit(node);
        setRef(ref, node);
      },
      [fit, ref],
    );
    return React.createElement(Inner, {
      ...toAria(kind, props),
      ...(grow ? { rows: 1 } : null),
      ref: both,
    });
  });
  registry.set(base, kind === 'input' ? TextBox : WithAria);
}

// 3. Focus, dragging, Escape, Back and announcements as on phones.
if (typeof document !== 'undefined') {
  installBehaviour();
  // After the first paint: saving the files must not slow the start.
  window.addEventListener('load', () => void registerServiceWorker());
}
