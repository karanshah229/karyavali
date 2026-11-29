import * as React from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * App-wide toasts (sonner-native). Mount `<Toaster />` once in the root layout; call `toast()`
 * anywhere. The spec keeps toasts rare (ux-spec §9.6: never for sync errors, never modal).
 *
 * - No `richColors`: tinted titles miss 4.5:1 in places; the icon carries the colour cue.
 * - Every toast can be closed, and close/action buttons reach 48 dp.
 * - Text scales with the system font size.
 */
function Toaster() {
  const { isDark } = useColorScheme();
  return (
    <SonnerToaster
      position="top-center"
      offset={56}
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
