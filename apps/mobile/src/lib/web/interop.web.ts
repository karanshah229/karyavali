/**
 * Web set-up, imported once by the root layout before any screen renders:
 * 1. NativeWind classes reach animated components (NativeWind registers only plain ones);
 * 2. accessibility props are translated to ARIA on every React Native element (see ./aria.ts).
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

for (const [base, kind] of KINDS) {
  const Inner = (registry.get(base) ?? base) as AnyComponent;
  const WithAria = React.forwardRef<unknown, Record<string, unknown>>(
    function WithAria(props, ref) {
      return React.createElement(Inner, { ...toAria(kind, props), ref });
    },
  );
  registry.set(base, WithAria);
}

/**
 * 3. Phones keep the keyboard (and the text box's focus) when a button is tapped
 * (`keyboardShouldPersistTaps="handled"`). Browsers move focus on mouse down, which ended editing
 * before a toolbar button or suggestion could act. Same rule here: a press on a control leaves
 * the text box focused; a press elsewhere still ends editing.
 */
const TEXT_BOX =
  'textarea, input:not([type]), input[type=text], input[type=tel], input[type=search]';
const CONTROL = 'button, [role=button], [role=checkbox], [role=radio], [role=switch], [role=tab]';
if (typeof document !== 'undefined')
  document.addEventListener('mousedown', (event) => {
    const target = event.target as Element | null;
    if (!document.activeElement?.matches(TEXT_BOX) || target?.closest(TEXT_BOX)) return;
    if (target?.closest(CONTROL)) event.preventDefault();
  });
