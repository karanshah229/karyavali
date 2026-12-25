import * as React from 'react';
import { Platform } from 'react-native';
import { Toaster as SonnerToaster, toast } from 'sonner-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * App-wide toasts (sonner-native). Mount `<Toaster />` once in the root layout; call `toast()`
 * anywhere. The spec keeps toasts rare (ux-spec §9.6: never for sync errors, never modal).
 *
 * - No `richColors`: tinted titles miss 4.5:1 in places; the icon carries the colour cue.
 * - Every toast can be closed, and close/action buttons reach 48 dp.
 * - Text scales with the system font size.
 * - Android: the library's container has no height of its own, and Android hides what sticks out of
 *   such a view from TalkBack (and Maestro): no way to "Try again" or Close. It reaches down to the
 *   bottom instead; touches next to a toast go through it.
 *
 * A full-screen Modal covers the root Toaster: mount a named one inside it
 * (`<Toaster id="viewer" />`) and send its toasts with `toast(…, { toasterId: 'viewer' })`.
 */
function Toaster({ id }: { id?: string } = {}) {
  const { isDark } = useColorScheme();
  return (
    <SonnerToaster
      id={id}
      // iOS: a named Toaster lives inside a natively presented Modal, above the app window.
      fullWindowOverlay={!id}
      position="top-center"
      offset={56}
      positionerStyle={Platform.OS === 'android' ? { bottom: 0 } : undefined}
      closeButton
      allowFontScaling
      theme={isDark ? 'dark' : 'light'}
      duration={4000}
      toastOptions={{
        actionButtonStyle: { minHeight: 48, justifyContent: 'center' },
        closeButtonStyle: { minWidth: 48, minHeight: 48 },
      }}
    />
  );
}

export { toast, Toaster };
