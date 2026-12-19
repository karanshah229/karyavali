import * as AlertDialogPrimitive from '@rn-primitives/alert-dialog';
import * as React from 'react';
import { Platform, Pressable, View, type ViewProps } from 'react-native';
import { FullWindowOverlay as RNFullWindowOverlay } from 'react-native-screens';

import { buttonTextVariants, buttonVariants } from '@/components/ui/button';
import { OverlayScrim } from '@/components/ui/overlay-scrim';
import { TextClassContext } from '@/components/ui/text';
import { useBackLayer } from '@/lib/back-layer';
import { cn } from '@/lib/utils';

const AlertDialog = AlertDialogPrimitive.Root;

const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

const AlertDialogPortal = AlertDialogPrimitive.Portal;

const FullWindowOverlay = Platform.OS === 'ios' ? RNFullWindowOverlay : React.Fragment;

/** testID of the full-screen layer that holds every alert (diagnostics: e2e logcat names it). */
export const ALERT_OVERLAY_TEST_ID = 'alert.overlay';

/**
 * Full-screen layer: the dim scrim fades in behind the alert, the alert itself is never inside an
 * animated opacity (see OverlayScrim for why).
 */
function AlertDialogOverlay({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AlertDialogPrimitive.Overlay>, 'asChild'> & {
  children?: React.ReactNode;
}) {
  return (
    <FullWindowOverlay>
      <AlertDialogPrimitive.Overlay
        className={cn(
          'absolute bottom-0 left-0 right-0 top-0 z-50 flex items-center justify-center p-2',
          Platform.select({
            web: 'animate-in fade-in-0 fixed bg-overlay',
          }),
          className,
        )}
        {...props}
        asChild={Platform.OS !== 'web'}
      >
        {Platform.OS === 'web' ? (
          <>{children}</>
        ) : (
          <Pressable testID={ALERT_OVERLAY_TEST_ID} role="none">
            <OverlayScrim />
            {children}
          </Pressable>
        )}
      </AlertDialogPrimitive.Overlay>
    </FullWindowOverlay>
  );
}

function AlertDialogContent({
  className,
  portalHost,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  portalHost?: string;
}) {
  const { open, onOpenChange } = AlertDialogPrimitive.useRootContext();
  useBackLayer(open, () => onOpenChange(false));
  return (
    <AlertDialogPortal hostName={portalHost}>
      <AlertDialogOverlay>
        <AlertDialogPrimitive.Content
          className={cn(
            'bg-popover border-border z-50 flex w-full max-w-[calc(100%-2rem)] flex-col gap-4 rounded-group border p-6 shadow-lg shadow-black/5 sm:max-w-lg',
            Platform.select({
              web: 'animate-in fade-in-0 zoom-in-95 duration-200',
            }),
            className,
          )}
          {...props}
        />
      </AlertDialogOverlay>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader({ className, ...props }: ViewProps) {
  return (
    <TextClassContext.Provider value="text-center sm:text-left">
      <View className={cn('flex flex-col gap-2', className)} {...props} />
    </TextClassContext.Provider>
  );
}

function AlertDialogFooter({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      className={cn('text-foreground ios:text-title3-ios android:text-title3-android', className)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      className={cn(
        'text-muted-foreground ios:text-subhead-ios android:text-subhead-android',
        className,
      )}
      {...props}
    />
  );
}

/**
 * The primitive's Action reports "closed" (onOpenChange(false)) BEFORE it runs onPress, so a
 * handler that reads state cleared on close (a pending request, a selected row) found nothing
 * and the press did nothing (T13 "Complete anyway"). On native, run onPress first, then close.
 */
function ActionPressable({
  onPress,
  disabled = false,
  asChild: _asChild,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action>) {
  const { onOpenChange } = AlertDialogPrimitive.useRootContext();
  return (
    <Pressable
      role="button"
      aria-disabled={disabled ?? undefined}
      accessibilityState={{ disabled: disabled ?? false }}
      disabled={disabled ?? undefined}
      {...(props as React.ComponentProps<typeof Pressable>)}
      onPress={(ev) => {
        if (disabled) return;
        onPress?.(ev);
        onOpenChange(false);
      }}
    />
  );
}

function AlertDialogAction({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action>) {
  const Action = Platform.OS === 'web' ? AlertDialogPrimitive.Action : ActionPressable;
  return (
    <TextClassContext.Provider value={buttonTextVariants({ className })}>
      <Action className={cn(buttonVariants(), className)} {...props} />
    </TextClassContext.Provider>
  );
}

function AlertDialogCancel({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel>) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ className, variant: 'outline' })}>
      <AlertDialogPrimitive.Cancel
        className={cn(buttonVariants({ variant: 'outline' }), className)}
        {...props}
      />
    </TextClassContext.Provider>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
};
