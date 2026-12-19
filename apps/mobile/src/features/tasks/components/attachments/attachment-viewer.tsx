import { PortalHost } from '@rn-primitives/portal';
import { Image } from 'expo-image';
import { Download, Ellipsis, Image as ImageIcon, Share2, Trash2, X } from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { toast, Toaster } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import type { OutboxEntry } from '@/data/attachment-outbox';
import { useStorageUrl } from '@/data/attachment-urls';
import type { AttachmentDoc } from '@/data/attachments';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { fmt } from '@/i18n';
import { useBackLayer } from '@/lib/back-layer';
import { openSystemSettings } from '@/lib/system-settings';

import { AS } from '../../attachment-strings';
import { OptionMenu, type MenuHandle, type MenuOption } from '../option-menu';
import { useViewerInput } from './viewer-input';
import {
  clampScale,
  nextIndex,
  shouldClose,
  swipeDirection,
  viewerCaptionDate,
} from './viewer-math';

import type { SaveResult } from '../../data/attachment-files';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

/**
 * The viewer is an RN Modal, a window above the app root: its alerts render in this host inside
 * it, or they would open beneath it, unseen (F-4d vii).
 */
export const VIEWER_PORTAL_HOST = 'attachment-viewer';
/** Toaster inside the viewer Modal ("Saved to Photos"); the root one is covered by it. */
export const VIEWER_TOASTER = 'attachment-viewer';

type Props = {
  images: readonly AttachmentDoc[];
  startId: string;
  coverId: string | null;
  outbox: Readonly<Record<string, OutboxEntry>>;
  directory: PeopleDirectory;
  viewerId: string | null;
  canSetCover: boolean;
  canDelete(a: AttachmentDoc): boolean;
  saveLabel: string;
  onClose(): void;
  onShare(a: AttachmentDoc): void;
  onSave(a: AttachmentDoc): Promise<SaveResult>;
  onToggleCover(a: AttachmentDoc): void;
  onDelete(a: AttachmentDoc): void;
  onShowComment(commentId: string): void;
};

/**
 * T14 Attachment viewer (ux-spec 12.9): full-screen, black in both themes. Pinch to zoom up to
 * 4×, double-tap 2× and back, swipe left/right between the task's images, swipe down closes.
 * The top bar fades after 3 s (tap the image to toggle) unless a screen reader is on, where
 * "Next photo" / "Previous photo" / "Zoom in" / "Zoom out" actions replace the gestures.
 * Deleted while open: moves to the next photo, or closes after the last.
 */
export function AttachmentViewer(props: Props) {
  const { images, startId, onClose } = props;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [pos, setPos] = React.useState<{ id: string; index: number }>(() => ({
    id: startId,
    index: Math.max(
      0,
      images.findIndex((i) => i.id === startId),
    ),
  }));
  const currentId = pos.id;
  const [barVisible, setBarVisible] = React.useState(true);
  // Mouse or key use restarts the 3 s before the bar fades (web).
  const [activeAt, setActiveAt] = React.useState(0);
  const [screenReader, setScreenReader] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [photosOff, setPhotosOff] = React.useState(false);
  const menu = React.useRef<MenuHandle>(null);

  const foundIndex = images.findIndex((i) => i.id === currentId);
  // Deleted while open: stay at the same position (the next photo), or close after the last.
  const index = foundIndex >= 0 ? foundIndex : Math.min(pos.index, Math.max(0, images.length - 1));
  const current = images[index];
  React.useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);

  React.useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled?.().then((on) => alive && setScreenReader(on));
    const sub = AccessibilityInfo.addEventListener?.('screenReaderChanged', setScreenReader);
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  React.useEffect(() => {
    if (screenReader || !barVisible) return;
    const t = setTimeout(() => setBarVisible(false), 3000);
    return () => clearTimeout(t);
  }, [barVisible, screenReader, currentId, activeAt]);

  const go = React.useCallback(
    (delta: number) => {
      const next = nextIndex(index, delta, images.length);
      const target = images[next];
      if (target) setPos({ id: target.id, index: next });
    },
    [images, index],
  );

  useBackLayer(!!current, onClose);

  if (!current) return null;

  const uploader =
    current.uploaderId === props.viewerId
      ? AS.you
      : props.directory.person(current.uploaderId).name || AS.someone;
  const date = viewerCaptionDate(current.createdAtMs);
  const isCover = props.coverId === current.id;

  const options: MenuOption[] = [
    { key: 'share', label: AS.viewer.share, icon: Share2, testID: TestIds.viewer.share },
    { key: 'save', label: props.saveLabel, icon: Download, testID: TestIds.viewer.save },
    ...(props.canSetCover
      ? [
          {
            key: 'cover',
            label: isCover ? AS.menu.removeCover : AS.menu.setCover,
            icon: ImageIcon,
            testID: TestIds.viewer.setCover,
          },
        ]
      : []),
    ...(props.canDelete(current)
      ? [
          {
            key: 'delete',
            label: AS.menu.delete,
            icon: Trash2,
            destructive: true,
            testID: TestIds.viewer.delete,
          },
        ]
      : []),
  ];

  const onMenu = async (key: string) => {
    if (key === 'share') props.onShare(current);
    else if (key === 'cover') props.onToggleCover(current);
    else if (key === 'delete') setConfirmDelete(true);
    else if (key === 'save') {
      const result = await props.onSave(current);
      if (result === 'denied') setPhotosOff(true);
      // Shown by the viewer's own Toaster: the app's one sits under this Modal.
      else if (result === 'saved') toast(AS.photos.saved, { toasterId: VIEWER_TOASTER });
    }
  };

  const showBar = barVisible || screenReader;

  return (
    <Modal
      visible
      transparent={false}
      animationType={reduceMotion ? 'none' : 'fade'}
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar barStyle="light-content" />
        <View testID={TestIds.viewer.screen} className="flex-1" style={{ backgroundColor: '#000' }}>
          <ZoomablePhoto
            key={current.id}
            attachment={current}
            localUri={props.outbox[current.id]?.fileUri ?? null}
            label={fmt(AS.viewer.imageLabel, {
              name: uploader,
              date,
              n: index + 1,
              m: images.length,
            })}
            onToggleBar={() => setBarVisible((v) => !v)}
            onActive={() => {
              setBarVisible(true);
              setActiveAt(Date.now());
            }}
            onSwipe={go}
            onClose={onClose}
          />

          {showBar ? (
            <View
              className="absolute left-0 right-0 top-0 flex-row items-center justify-between px-2"
              style={{ paddingTop: insets.top + 4, backgroundColor: 'rgba(0,0,0,0.45)' }}
            >
              <Pressable
                testID={TestIds.viewer.close}
                onPress={onClose}
                className="h-12 w-12 items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={AS.viewer.close}
              >
                <Icon as={X} size="lg" color="#fff" />
              </Pressable>
              <Text testID={TestIds.viewer.counter} className="text-white">
                {fmt(AS.viewer.counter, { n: index + 1, m: images.length })}
              </Text>
              <Pressable
                testID={TestIds.viewer.more}
                onPress={() => menu.current?.present()}
                className="h-12 w-12 items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={AS.viewer.more}
              >
                <Icon as={Ellipsis} size="lg" color="#fff" />
              </Pressable>
            </View>
          ) : null}

          {showBar ? (
            <View
              className="absolute bottom-0 left-0 right-0 px-4 pt-3"
              style={{ paddingBottom: insets.bottom + 12, backgroundColor: 'rgba(0,0,0,0.45)' }}
            >
              <Text testID={TestIds.viewer.caption} variant="subhead" className="text-white">
                {fmt(AS.viewer.caption, { name: uploader, date })}
              </Text>
              {current.commentId ? (
                <Pressable
                  onPress={() => props.onShowComment(current.commentId as string)}
                  className="min-h-12 justify-center"
                  accessibilityRole="link"
                >
                  <Text variant="subhead" className="text-white underline">
                    {AS.viewer.inComment}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {screenReader && images.length > 1 ? (
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={fmt(AS.viewer.counter, { n: index + 1, m: images.length })}
              accessibilityActions={[
                { name: 'increment', label: AS.viewer.next },
                { name: 'decrement', label: AS.viewer.previous },
              ]}
              onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            />
          ) : null}
        </View>

        <OptionMenu
          ref={menu}
          title={current.name}
          sections={[{ options }]}
          onSelect={(key) => void onMenu(key)}
        />
        <ConfirmDialog
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={fmt(AS.deleteDialog.title, { name: current.name })}
          description={AS.deleteDialog.body}
          confirmLabel={AS.deleteDialog.confirm}
          cancelLabel={AS.deleteDialog.cancel}
          destructive
          confirmTestID={TestIds.attachments.deleteConfirm}
          portalHost={VIEWER_PORTAL_HOST}
          onConfirm={() => {
            props.onDelete(current);
            setConfirmDelete(false);
          }}
        />
        <ConfirmDialog
          open={photosOff}
          onClose={() => setPhotosOff(false)}
          title={AS.photos.title}
          description={AS.photos.body}
          confirmLabel={AS.photos.openSettings}
          cancelLabel={AS.photos.cancel}
          portalHost={VIEWER_PORTAL_HOST}
          onConfirm={() => openSystemSettings()}
        />
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <PortalHost name={VIEWER_PORTAL_HOST} />
        </View>
        <Toaster id={VIEWER_TOASTER} />
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomablePhoto({
  attachment,
  localUri,
  label,
  onToggleBar,
  onActive,
  onSwipe,
  onClose,
}: {
  attachment: AttachmentDoc;
  localUri: string | null;
  label: string;
  onToggleBar(): void;
  onActive(): void;
  onSwipe(delta: number): void;
  onClose(): void;
}) {
  const { width, height } = useWindowDimensions();
  // Full file; the thumbnail stands in until it loads or while the file is not uploaded yet.
  const full = useStorageUrl(attachment.storagePath, localUri);
  const thumb = useStorageUrl(attachment.thumbPath, null);
  const uri = full.url ?? thumb.url;

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const reset = (s: SharedValue<number>, v: number) => {
    'worklet';
    s.value = withTiming(v, { duration: 180 });
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = clampScale(savedScale.value * e.scale, true);
    })
    .onEnd(() => {
      const s = clampScale(scale.value, false);
      savedScale.value = s;
      reset(scale, s);
      if (s === 1) {
        savedTx.value = 0;
        savedTy.value = 0;
        reset(tx, 0);
        reset(ty, 0);
      }
    });

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onUpdate((e) => {
      if (savedScale.value > 1) {
        tx.value = savedTx.value + e.translationX;
        ty.value = savedTy.value + e.translationY;
      } else {
        // Not zoomed: follow the finger down (to close) or sideways (to page).
        ty.value = Math.max(0, e.translationY);
        tx.value = e.translationX * 0.5;
      }
    })
    .onEnd((e) => {
      if (savedScale.value > 1) {
        savedTx.value = tx.value;
        savedTy.value = ty.value;
        return;
      }
      if (shouldClose(e.translationY, e.velocityY)) {
        scheduleOnRN(onClose);
        return;
      }
      const dir = swipeDirection(e.translationX, e.velocityX, e.translationY);
      reset(tx, 0);
      reset(ty, 0);
      if (dir !== 0) scheduleOnRN(onSwipe, dir);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const next = savedScale.value > 1 ? 1 : 2;
      savedScale.value = next;
      reset(scale, next);
      savedTx.value = 0;
      savedTy.value = 0;
      reset(tx, 0);
      reset(ty, 0);
    });

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .onEnd(() => {
      scheduleOnRN(onToggleBar);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const zoomBy = (factor: number) => {
    const next = clampScale(savedScale.value * factor, false);
    savedScale.set(next);
    scale.set(withTiming(next, { duration: 180 }));
    if (next === 1)
      for (const v of [savedTx, savedTy, tx, ty]) v.set(withTiming(0, { duration: 180 }));
  };
  useViewerInput({ onPage: onSwipe, onZoom: zoomBy, onActive });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[{ flex: 1, alignItems: 'center', justifyContent: 'center' }, style]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        accessibilityActions={[
          { name: 'zoomIn', label: AS.viewer.zoomIn },
          { name: 'zoomOut', label: AS.viewer.zoomOut },
        ]}
        onAccessibilityAction={(e) => zoomBy(e.nativeEvent.actionName === 'zoomIn' ? 2 : 0.5)}
      >
        {uri ? (
          <Image
            source={{ uri }}
            accessibilityIgnoresInvertColors
            placeholder={thumb.url ? { uri: thumb.url } : undefined}
            style={{ width, height }}
            contentFit="contain"
            cachePolicy="disk"
          />
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}
