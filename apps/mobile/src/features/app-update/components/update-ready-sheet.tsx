import { useGlobalSearchParams } from 'expo-router';
import * as React from 'react';
import { AppState } from 'react-native';

import { Button } from '@/components/ui/button';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetBody, SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { APP_ENV } from '@/lib/env';

import { currentActivity } from '../data/activity';
import { restartOnUpdate, updatesSupported } from '../data/updates';
import { mayInterrupt } from '../domain/update-prompt';
import { useUpdatePrompt } from '../stores/update-prompt';
import { US } from '../strings';

/** How often a waiting prompt looks whether it may show. */
export const WAIT_STEP_MS = 1000;

/** The first check waits this long after the shell mounts, so it never slows the first screen. */
export const START_DELAY_MS = 3000;

/** Dev app only: any page with `?preview=update-ready` opens the sheet without an update (tour). */
export const PREVIEW = 'update-ready';

/**
 * "Update ready" (KD-67, ux-spec 12.17), mounted in the signed-in shell, so never during sign-in or
 * setup. Looks for a critical update at app start and on every return from the background.
 */
export function UpdateReadyHost() {
  const { preview } = useGlobalSearchParams<{ preview?: string }>();
  if (APP_ENV === 'dev' && preview === PREVIEW) return <UpdateReadyPreview />;
  return updatesSupported() ? <UpdateReadyPrompt /> : null;
}

function UpdateReadyPreview() {
  const [open, setOpen] = React.useState(true);
  const close = () => setOpen(false);
  return <UpdateReadySheet open={open} onRestart={async () => close()} onLater={close} />;
}

function UpdateReadyPrompt() {
  const phase = useUpdatePrompt((s) => s.phase);

  React.useEffect(() => {
    const start = setTimeout(
      () => void useUpdatePrompt.getState().check(Date.now()),
      START_DELAY_MS,
    );
    let away = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      if (state !== 'active' || !away) return;
      away = false;
      void useUpdatePrompt.getState().returned(Date.now());
    });
    return () => {
      clearTimeout(start);
      sub.remove();
      useUpdatePrompt.getState().hidden();
    };
  }, []);

  // Focus, uploads and open layers have no common event, so a waiting prompt looks once a second.
  // Two clear looks in a row: not in the gap between a sheet that closes and the one it opens.
  React.useEffect(() => {
    if (phase !== 'waiting') return;
    let clear = 0;
    const timer = setInterval(() => {
      clear = mayInterrupt(currentActivity()) ? clear + 1 : 0;
      if (clear >= 2) useUpdatePrompt.getState().show();
    }, WAIT_STEP_MS);
    return () => clearInterval(timer);
  }, [phase]);

  const later = () => useUpdatePrompt.getState().later(Date.now());
  return (
    <UpdateReadySheet
      open={phase === 'shown'}
      // On success the app is gone; if it could not restart, ask again later.
      onRestart={() => restartOnUpdate().catch(later)}
      onLater={later}
    />
  );
}

/** The scrim and Android's Back are "Later". */
function UpdateReadySheet({
  open,
  onRestart,
  onLater,
}: {
  open: boolean;
  onRestart(): Promise<void>;
  onLater(): void;
}) {
  const sheet = React.useRef<SheetRef>(null);
  const [restarting, setRestarting] = React.useState(false);
  React.useEffect(() => {
    if (open) sheet.current?.present();
    else sheet.current?.dismiss();
  }, [open]);

  return (
    <Sheet ref={sheet} onDismiss={onLater} accessibilityLabel={US.title}>
      <SheetView testID={TestIds.updateReady.sheet} style={SHRINK}>
        <SheetHeader title={US.title} />
        <SheetBody contentClassName="px-4">
          <Text variant="muted">{US.body}</Text>
        </SheetBody>
        <SheetFooter>
          <Button
            testID={TestIds.updateReady.restart}
            disabled={restarting}
            onPress={() => {
              setRestarting(true);
              void onRestart().finally(() => setRestarting(false));
            }}
          >
            <Text>{US.restart}</Text>
          </Button>
          <Button
            variant="ghost"
            testID={TestIds.updateReady.later}
            disabled={restarting}
            onPress={() => sheet.current?.dismiss()}
          >
            <Text>{US.later}</Text>
          </Button>
        </SheetFooter>
      </SheetView>
    </Sheet>
  );
}

const SHRINK = { flexShrink: 1 } as const;
