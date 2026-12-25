import { PortalHost } from '@rn-primitives/portal';
import { Image } from 'expo-image';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Ellipsis,
  ExternalLink,
  Image as ImageIcon,
  Share2,
  Trash2,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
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

import { formatFileSize } from '@karyavali/shared';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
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

import { fileIcon } from './attachment-tile';
import { canShowPdf, PdfSlide } from './pdf-slide';
import { usePreloadNeighbours } from './use-preload-neighbours';
import { useViewerInput } from './viewer-input';
import {
  canPage,
  clampScale,
  fittedSize,
  nextIndex,
  shouldClose,
  slideIndex,
  slideKind,
  swipeDirection,
  viewerCaptionDate,
} from './viewer-math';
import { AS } from '../../attachment-strings';
import { tileState } from '../../domain/attachments';
import { OptionMenu, type MenuHandle, type MenuOption } from '../option-menu';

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
  /** Every attachment of the task, in the grid's order: the slideshow (KD-33). */
  items: readonly AttachmentDoc[];
  startId: string;
  coverId: string | null;
  outbox: Readonly<Record<string, OutboxEntry>>;
  directory: PeopleDirectory;
  viewerId: string | null;
  canSetCover: boolean;
  canDelete(a: AttachmentDoc): boolean;
  saveLabel: string;
  online: boolean;
  /** The file being downloaded to open it (its Open button shows a spinner). */
  opening: string | null;
  /** Lines under a file ("Connect to the internet to open this file."). */
  notes: Readonly<Record<string, string>>;
  onClose(): void;
  /** A file card's Open: the same download-and-open path as the grid's file tiles. */
  onOpenFile(a: AttachmentDoc): void;
  onShare(a: AttachmentDoc): void;
  onSave(a: AttachmentDoc): Promise<SaveResult>;
  onToggleCover(a: AttachmentDoc): void;
  onDelete(a: AttachmentDoc): void;
  onShowComment(commentId: string): void;
};

/**
 * The arrows' circle: darker than the bars so the white chevron keeps 3:1 over a white photo, with
 * a light ring so the button still shows as a circle on the black around a photo or file.
 */
const ARROW_FILL = 'rgba(0,0,0,0.6)';
const ARROW_RING = 'rgba(255,255,255,0.4)';
const BAR_FILL = 'rgba(0,0,0,0.45)';

/**
 * T14 Attachment viewer (ux-spec 12.9): full-screen, black in both themes, a slideshow of all
 * the task's attachments in the grid's order (KD-33). Photos show full size: pinch to zoom up to
 * 4×, double-tap 2× and back. On the web a PDF shows in the browser's own PDF view, where there is
 * one. Other files, and PDFs elsewhere, show as a card (icon, name, size) with "Open", which
 * downloads and opens the file as a file tile does. Previous / next arrows at the
 * sides (dimmed at the ends), swipe left/right, and on web the arrow keys page; swipe down closes.
 * Over a photo the bars and arrows fade after 3 s (tap the photo to toggle) unless a screen reader
 * is on; over a file they stay. A photo has its final size from the first frame, thumbnail or full
 * file, and the ones next to it are fetched ahead (KD-55). Deleted while open: moves to the next
 * one, or closes after the last.
 */
export function AttachmentViewer(props: Props) {
  const { items, startId, outbox, onClose } = props;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [pos, setPos] = React.useState<{ id: string; index: number }>(() => ({
    id: startId,
    index: Math.max(
      0,
      items.findIndex((i) => i.id === startId),
    ),
  }));
  const [barVisible, setBarVisible] = React.useState(true);
  // Mouse, key or arrow use restarts the 3 s before the bar fades.
  const [activeAt, setActiveAt] = React.useState(0);
  const [screenReader, setScreenReader] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [photosOff, setPhotosOff] = React.useState(false);
  const menu = React.useRef<MenuHandle>(null);
  // The photo on screen registers its zoom here, for the keys and the wheel (web).
  const zoomRef = React.useRef<((factor: number) => void) | null>(null);

  const ids = React.useMemo(() => items.map((i) => i.id), [items]);
  const index = slideIndex(ids, pos);
  const current = index >= 0 ? items[index] : undefined;
  const count = items.length;

  // PDFs that could not be shown in the viewer: they get the file card.
  const [pdfFailed, setPdfFailed] = React.useState<ReadonlySet<string>>(() => new Set());
  const [barHeights, setBarHeights] = React.useState({ top: 0, bottom: 0 });
  // One still in the outbox keeps the card, which tells how its upload is going.
  const showsPdf =
    !!current &&
    slideKind(current) === 'pdf' &&
    canShowPdf() &&
    !outbox[current.id] &&
    !pdfFailed.has(current.id);

  // The photo or PDF whose full file has loaded (or failed to).
  const [loadedId, setLoadedId] = React.useState<string | null>(null);
  const ready =
    !!current && ((slideKind(current) !== 'image' && !showsPdf) || loadedId === current.id);
  const isLocal = React.useCallback((id: string) => !!outbox[id], [outbox]);
  usePreloadNeighbours(items, index, ready, isLocal);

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
  }, [barVisible, screenReader, current?.id, activeAt]);

  const go = React.useCallback(
    (delta: number) => {
      const next = nextIndex(index, delta, items.length);
      const target = items[next];
      if (target) setPos({ id: target.id, index: next });
    },
    [items, index],
  );
  const active = React.useCallback(() => {
    setBarVisible(true);
    setActiveAt(Date.now());
  }, []);
  const pressArrow = (delta: number) => {
    go(delta);
    active();
  };

  useViewerInput({ onPage: go, onZoom: (factor) => zoomRef.current?.(factor), onActive: active });
  useBackLayer(!!current, onClose);

  if (!current) return null;

  const kind = slideKind(current);
  const uploader =
    current.uploaderId === props.viewerId
      ? AS.you
      : props.directory.person(current.uploaderId).name || AS.someone;
  const date = viewerCaptionDate(current.createdAtMs);
  const isCover = props.coverId === current.id;

  const fileLabel = fmt(AS.viewer.fileLabel, {
    file: current.name,
    size: formatFileSize(current.size),
    name: uploader,
    date,
    n: index + 1,
    m: count,
  });

  const options: MenuOption[] = [
    // A file card has its own button for this.
    ...(showsPdf
      ? [{ key: 'open', label: AS.menu.open, icon: ExternalLink, testID: TestIds.viewer.menuOpen }]
      : []),
    { key: 'share', label: AS.viewer.share, icon: Share2, testID: TestIds.viewer.share },
    ...(kind === 'image'
      ? [{ key: 'save', label: props.saveLabel, icon: Download, testID: TestIds.viewer.save }]
      : []),
    ...(props.canSetCover && kind === 'image'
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
    if (key === 'open') props.onOpenFile(current);
    else if (key === 'share') props.onShare(current);
    else if (key === 'cover') props.onToggleCover(current);
    else if (key === 'delete') setConfirmDelete(true);
    else if (key === 'save') {
      const result = await props.onSave(current);
      if (result === 'denied') setPhotosOff(true);
      // Shown by the viewer's own Toaster: the app's one sits under this Modal.
      else if (result === 'saved') toast(AS.photos.saved, { toasterId: VIEWER_TOASTER });
    }
  };

  // Over a file there is nothing to look at behind the bars: they stay.
  const showBar = barVisible || screenReader || kind !== 'image';
  const counter = fmt(AS.viewer.counter, { n: index + 1, m: count });
  const arrows = count > 1;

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
          {/* Order on screen readers and Tab: Close, ⋯, Previous, the attachment, Next, caption.
              The slide comes in the middle of that order, so the bars sit above it by zIndex. */}
          {showBar ? (
            <View
              onLayout={(e) => {
                const top = e.nativeEvent.layout.height;
                setBarHeights((h) => (h.top === top ? h : { ...h, top }));
              }}
              className="absolute left-0 right-0 top-0 flex-row items-center justify-between px-2"
              style={{ paddingTop: insets.top + 4, backgroundColor: BAR_FILL, zIndex: 1 }}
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
                {counter}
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

          {showBar && arrows ? (
            <Arrow delta={-1} enabled={canPage(index, -1, count)} onPress={pressArrow} />
          ) : null}

          {kind === 'image' ? (
            <ZoomablePhoto
              key={current.id}
              attachment={current}
              localUri={outbox[current.id]?.fileUri ?? null}
              label={fmt(AS.viewer.imageLabel, { name: uploader, date, n: index + 1, m: count })}
              zoomRef={zoomRef}
              onLoaded={() => setLoadedId(current.id)}
              onToggleBar={() => setBarVisible((v) => !v)}
              onSwipe={go}
              onClose={onClose}
            />
          ) : showsPdf ? (
            <PdfSlide
              key={current.id}
              storagePath={current.storagePath}
              label={fileLabel}
              top={barHeights.top}
              bottom={barHeights.bottom}
              onLoaded={() => setLoadedId(current.id)}
              onFailed={() => setPdfFailed((ids) => new Set(ids).add(current.id))}
            />
          ) : (
            <FileSlide
              key={current.id}
              attachment={current}
              label={fileLabel}
              status={fileStatus(outbox[current.id], props.online)}
              note={props.notes[current.id] ?? null}
              opening={props.opening === current.id}
              onOpen={() => props.onOpenFile(current)}
              onSwipe={go}
              onClose={onClose}
            />
          )}

          {showBar && arrows ? (
            <Arrow delta={1} enabled={canPage(index, 1, count)} onPress={pressArrow} />
          ) : null}

          {showBar ? (
            <View
              onLayout={(e) => {
                const bottom = e.nativeEvent.layout.height;
                setBarHeights((h) => (h.bottom === bottom ? h : { ...h, bottom }));
              }}
              className="absolute bottom-0 left-0 right-0 px-4 pt-3"
              style={{
                paddingBottom: insets.bottom + 12,
                backgroundColor: BAR_FILL,
                zIndex: 1,
              }}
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

/** Previous (-1) or next (1): a 48 pt circle at the side, centred; dimmed and inert at the end. */
function Arrow({
  delta,
  enabled,
  onPress,
}: {
  delta: -1 | 1;
  enabled: boolean;
  onPress(delta: number): void;
}) {
  const next = delta > 0;
  return (
    <Pressable
      testID={next ? TestIds.viewer.next : TestIds.viewer.previous}
      onPress={() => onPress(delta)}
      disabled={!enabled}
      className="absolute h-12 w-12 items-center justify-center rounded-pill"
      style={[
        {
          top: '50%',
          marginTop: -24,
          zIndex: 1,
          backgroundColor: ARROW_FILL,
          borderWidth: 1,
          borderColor: ARROW_RING,
        },
        next ? { right: 8 } : { left: 8 },
        enabled ? null : { opacity: 0.35 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={next ? AS.viewer.next : AS.viewer.previous}
      accessibilityState={{ disabled: !enabled }}
    >
      <Icon as={next ? ChevronRight : ChevronLeft} size="lg" color="#fff" />
    </Pressable>
  );
}

/** A file still in the outbox can't be opened yet: its state replaces "Open". */
function fileStatus(entry: OutboxEntry | undefined, online: boolean): string | null {
  const state = tileState({ outbox: entry, online });
  if (state.kind === 'uploading')
    return fmt(AS.tile.uploading, { n: Math.round(state.progress * 100) });
  if (state.kind === 'waiting') return AS.tile.waiting;
  if (state.kind === 'failed') return AS.tile.failed;
  return null;
}

/**
 * A file in the slideshow (KD-33), or a PDF that is not shown in the viewer: a `--card` group with
 * the file-type icon, the name and size, and "Open". Swipe left/right pages and swipe down closes,
 * as over a photo.
 */
function FileSlide({
  attachment,
  label,
  status,
  note,
  opening,
  onOpen,
  onSwipe,
  onClose,
}: {
  attachment: AttachmentDoc;
  label: string;
  status: string | null;
  note: string | null;
  opening: boolean;
  onOpen(): void;
  onSwipe(delta: number): void;
  onClose(): void;
}) {
  const pan = Gesture.Pan().onEnd((e) => {
    if (shouldClose(e.translationY, e.velocityY)) {
      scheduleOnRN(onClose);
      return;
    }
    const dir = swipeDirection(e.translationX, e.velocityX, e.translationY);
    if (dir !== 0) scheduleOnRN(onSwipe, dir);
  });

  return (
    <GestureDetector gesture={pan}>
      {/* 72 at the sides keeps the card clear of the arrows (8 + 48 + 16). */}
      <View className="flex-1 items-center justify-center" style={{ paddingHorizontal: 72 }}>
        <View
          testID={TestIds.viewer.file}
          className="w-full items-center gap-3 rounded-group bg-card p-6"
          style={{ maxWidth: 360 }}
        >
          <View
            accessible
            accessibilityRole="text"
            accessibilityLabel={label}
            className="w-full items-center gap-3"
          >
            <IconTile icon={fileIcon(attachment.mime)} />
            <Text variant="headline" className="text-center">
              {attachment.name}
            </Text>
            <Text variant="subhead" className="text-center text-muted-foreground">
              {formatFileSize(attachment.size)}
            </Text>
          </View>
          {status ? (
            <Text variant="footnote" className="text-center text-muted-foreground">
              {status}
            </Text>
          ) : (
            <Button
              testID={TestIds.viewer.open}
              onPress={onOpen}
              disabled={opening}
              className="self-stretch"
              // A label of its own: on Android a busy state with no label becomes the whole
              // description ("busy") and stays after the file opened or failed to.
              accessibilityLabel={AS.menu.open}
              accessibilityState={{ disabled: opening, busy: opening }}
            >
              {opening ? <ActivityIndicator size="small" /> : null}
              <Text>{AS.menu.open}</Text>
            </Button>
          )}
          {note ? (
            <Text
              variant="footnote"
              className="text-center text-muted-foreground"
              accessibilityLiveRegion="polite"
            >
              {note}
            </Text>
          ) : null}
        </View>
      </View>
    </GestureDetector>
  );
}

function ZoomablePhoto({
  attachment,
  localUri,
  label,
  zoomRef,
  onLoaded,
  onToggleBar,
  onSwipe,
  onClose,
}: {
  attachment: AttachmentDoc;
  localUri: string | null;
  label: string;
  zoomRef: React.RefObject<((factor: number) => void) | null>;
  /** The full file is on screen, or could not be loaded. */
  onLoaded(): void;
  onToggleBar(): void;
  onSwipe(delta: number): void;
  onClose(): void;
}) {
  const { width, height } = useWindowDimensions();
  // The thumbnail stands in, at the photo's final size, until the full file has loaded.
  const full = useStorageUrl(attachment.storagePath, localUri);
  const thumb = useStorageUrl(attachment.thumbPath, null);
  const box = fittedSize(attachment, { width, height });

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
  React.useEffect(() => {
    zoomRef.current = zoomBy;
    return () => {
      if (zoomRef.current === zoomBy) zoomRef.current = null;
    };
  });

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
        {/* The thumbnail is only ever the placeholder, never the source, and its fit is set: by
            default expo-image shows a placeholder no larger than its own 512 px, so the photo
            shrank between the thumbnail and the full file (KD-55). */}
        <Image
          testID={TestIds.viewer.photo}
          source={full.url ? { uri: full.url } : null}
          placeholder={thumb.url ? { uri: thumb.url } : null}
          accessibilityIgnoresInvertColors
          style={box ?? { width, height }}
          contentFit="contain"
          placeholderContentFit={box ? 'fill' : 'contain'}
          cachePolicy="disk"
          onLoadEnd={full.url ? onLoaded : undefined}
        />
      </Animated.View>
    </GestureDetector>
  );
}
