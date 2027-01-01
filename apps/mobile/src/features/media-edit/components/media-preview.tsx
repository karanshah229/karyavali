import { PortalHost } from '@rn-primitives/portal';
import { Image } from 'expo-image';
import { Crop, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react-native';
import * as React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLayout } from '@/hooks/use-layout';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { fmt } from '@/i18n';
import { useBackLayer } from '@/lib/back-layer';
import { overlay } from '@/theme/tokens';

import { CropEditor } from './crop-editor';
import { BarButton, ToolButton, ToolRow } from './tool-button';
import { canRedo, canUndo, currentEdit, isEdited, type Edit } from '../domain/edits';
import {
  hasEdits,
  sessionReducer,
  startSession,
  type MediaPhoto,
  type Session,
  type SessionAction,
} from '../domain/session';
import { useMediaKeys } from '../hooks/use-media-keys';
import { usePreviewPictures } from '../hooks/use-preview-pictures';
import { ME } from '../strings';

/** Alerts render in this host inside the Modal, or they would open beneath it (F-4d vii). */
const PORTAL_HOST = 'media-preview';
const IDS = TestIds.mediaPreview;
const TILE = 56;

export type EditedPhoto<P extends MediaPhoto = MediaPhoto> = P & { edit?: Edit };

type Props<P extends MediaPhoto> = {
  photos: readonly P[];
  /** How many may be added in all; 1: no strip and no "+". */
  max: number;
  /** "+": chooses at most `room` more. */
  onMore(room: number): Promise<P[]>;
  onAdd(photos: EditedPhoto<P>[]): void;
  /** Closed without adding; also after the last photo was removed. */
  onClose(): void;
};

/** GIFs would stop moving. */
const isGif = ({ mime, name }: MediaPhoto) =>
  mime?.toLowerCase() === 'image/gif' || /\.gif$/i.test(name ?? '');

/**
 * T24 Photo preview (KD-87): what was chosen or taken, large, before anyone else sees it. The tools
 * are on top, the photos in a strip below with "+", and one button adds them all. Nothing is made
 * smaller or uploaded here: that starts after "Add".
 */
export function MediaPreview<P extends MediaPhoto>({
  photos,
  max,
  onMore,
  onAdd,
  onClose,
}: Props<P>) {
  const [session, dispatch] = React.useReducer(
    sessionReducer as (s: Session<P>, a: SessionAction<P>) => Session<P>,
    photos,
    startSession,
  );
  const [cropping, setCropping] = React.useState(false);
  const [choosing, setChoosing] = React.useState(false);
  const { confirm, element: confirmElement } = useConfirm();
  const [asking, setAsking] = React.useState(false);
  const pictures = usePreviewPictures(session);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { colorScheme, isDark } = useColorScheme();
  const { wide } = useLayout();
  const window = useWindowDimensions();

  const { items, index } = session;
  const item = items[index]!;
  const count = items.length;
  const edge = wide ? { top: 0, bottom: 0 } : insets;
  const thumb = pictures.thumb(item);
  const failed = pictures.failed(item);
  const edited = isEdited(item.steps);
  const gif = isGif(item.photo);

  const ask = (request: Parameters<typeof confirm>[0]) => {
    setAsking(true);
    confirm({
      ...request,
      portalHost: PORTAL_HOST,
      onConfirm: () => {
        setAsking(false);
        request.onConfirm();
      },
      onCancel: () => setAsking(false),
    });
  };
  const close = () => {
    // Esc and Back reach the alert too; it closes itself.
    if (asking) return;
    if (cropping) setCropping(false);
    else if (!hasEdits(session)) onClose();
    else
      ask({
        title: ME.discard.title,
        description: ME.discard.body,
        confirmLabel: ME.discard.confirm,
        cancelLabel: ME.discard.cancel,
        confirmTestID: IDS.discard,
        onConfirm: onClose,
      });
  };
  const drop = () => (count === 1 ? onClose() : dispatch({ type: 'remove' }));
  const remove = () => {
    if (!edited) drop();
    else
      ask({
        title: ME.removeEdited.title,
        description: ME.removeEdited.body,
        confirmLabel: ME.removeEdited.confirm,
        cancelLabel: ME.removeEdited.cancel,
        confirmTestID: IDS.removeConfirm,
        onConfirm: drop,
      });
  };
  const more = async () => {
    setChoosing(true);
    try {
      dispatch({ type: 'add', photos: await onMore(max - count), room: max });
    } catch {
      // The photo picker didn't open: everything stays as it is.
    } finally {
      setChoosing(false);
    }
  };
  const add = () =>
    onAdd(
      items.map(({ photo, steps }) =>
        isEdited(steps) ? { ...photo, edit: currentEdit(steps) } : photo,
      ),
    );

  useBackLayer(true, close, { guard: hasEdits(session) });

  return (
    <Modal
      visible
      transparent={wide}
      // On the web the window is a dialog, and Esc closes it, only once an animation has ended.
      animationType={reduceMotion || wide || Platform.OS === 'web' ? 'none' : 'fade'}
      presentationStyle={wide ? 'overFullScreen' : 'fullScreen'}
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
      {...(Platform.OS === 'web' ? { 'aria-label': ME.title } : null)}
    >
      <GestureHandlerRootView
        style={[
          { flex: 1 },
          wide && {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: overlay[colorScheme],
          },
        ]}
      >
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <View
          className={wide ? 'overflow-hidden rounded-group bg-card' : 'flex-1 bg-card'}
          style={
            wide
              ? {
                  width: Math.min(960, window.width - 64),
                  height: Math.min(860, window.height - 48),
                }
              : null
          }
        >
          {cropping && thumb ? (
            <CropEditor
              key={item.id}
              uri={item.photo.uri}
              placeholder={thumb.uri}
              aspect={thumb.width / thumb.height}
              edit={currentEdit(item.steps)}
              top={edge.top}
              bottom={edge.bottom}
              onClose={() => setCropping(false)}
              onDone={(edit) => {
                dispatch({ type: 'edit', edit });
                setCropping(false);
              }}
            />
          ) : (
            <View testID={IDS.screen} className="flex-1">
              <View
                className="flex-row items-center gap-1 px-2"
                style={{ paddingTop: edge.top + 4 }}
              >
                <BarButton icon={X} label={ME.close} onPress={close} testID={IDS.close} />
                <Text
                  testID={IDS.counter}
                  variant="headline"
                  role="heading"
                  className="flex-1"
                  numberOfLines={1}
                  accessibilityLiveRegion="polite"
                >
                  {count > 1 ? fmt(ME.counter, { n: index + 1, m: count }) : ME.title}
                </Text>
                <BarButton
                  icon={Undo2}
                  label={ME.undo}
                  onPress={() => dispatch({ type: 'undo' })}
                  disabled={!canUndo(item.steps)}
                  testID={IDS.undo}
                />
                <BarButton
                  icon={Redo2}
                  label={ME.redo}
                  onPress={() => dispatch({ type: 'redo' })}
                  disabled={!canRedo(item.steps)}
                  testID={IDS.redo}
                />
                <BarButton icon={Trash2} label={ME.remove} onPress={remove} testID={IDS.remove} />
              </View>
              <View className="py-1">
                <ToolRow label={ME.tools}>
                  <ToolButton
                    icon={Crop}
                    label={ME.crop}
                    onPress={() => setCropping(true)}
                    disabled={gif || !thumb}
                    testID={IDS.crop}
                  />
                  {gif ? (
                    <Text variant="footnote" className="text-muted-foreground">
                      {ME.gif}
                    </Text>
                  ) : null}
                </ToolRow>
              </View>

              <PhotoStage
                uri={edited ? (pictures.edited(item)?.uri ?? null) : item.photo.uri}
                placeholder={edited ? null : (thumb?.uri ?? null)}
                label={fmt(edited ? ME.photoEdited : ME.photo, { n: index + 1, m: count })}
                failed={failed}
                onPage={(by) => dispatch({ type: 'go', index: index + by })}
              />
              <PreviewKeys
                onPage={(by) => dispatch({ type: 'go', index: index + by })}
                onDelete={remove}
                onUndo={() => dispatch({ type: 'undo' })}
                onRedo={() => dispatch({ type: 'redo' })}
              />

              <View
                className="flex-row items-center gap-3 px-3 pt-3"
                style={{ paddingBottom: edge.bottom + 12 }}
              >
                {max > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ flex: 1 }}
                    contentContainerStyle={{ gap: 8, alignItems: 'center' }}
                  >
                    {items.map((entry, i) => (
                      <Pressable
                        key={entry.id}
                        testID={IDS.item(i)}
                        onPress={() => dispatch({ type: 'go', index: i })}
                        className={
                          i === index
                            ? 'overflow-hidden rounded-control border-[3px] border-primary bg-muted'
                            : 'overflow-hidden rounded-control border border-border bg-muted'
                        }
                        style={{ width: TILE, height: TILE }}
                        accessibilityRole="button"
                        accessibilityLabel={fmt(isEdited(entry.steps) ? ME.photoEdited : ME.photo, {
                          n: i + 1,
                          m: count,
                        })}
                        accessibilityState={{ selected: i === index }}
                      >
                        <Image
                          accessibilityIgnoresInvertColors
                          source={pictures.edited(entry)?.uri ?? pictures.thumb(entry)?.uri ?? null}
                          contentFit="cover"
                          // The button has the name; the web needs an empty one here, and `alt` is lost.
                          accessibilityLabel=""
                          style={{ width: '100%', height: '100%' }}
                          accessible={false}
                        />
                      </Pressable>
                    ))}
                    {count < max ? (
                      <Pressable
                        testID={IDS.more}
                        onPress={() => void more()}
                        disabled={choosing}
                        className="items-center justify-center rounded-control border border-dashed border-input active:bg-accent"
                        style={{ width: TILE, height: TILE }}
                        accessibilityRole="button"
                        accessibilityLabel={ME.more}
                      >
                        <Icon as={Plus} size="lg" />
                      </Pressable>
                    ) : null}
                  </ScrollView>
                ) : (
                  <View className="flex-1" />
                )}
                <Button testID={IDS.add} onPress={add} disabled={choosing} size="lg">
                  <Text>{count > 1 ? fmt(ME.addMany, { n: count }) : ME.add}</Text>
                </Button>
              </View>
            </View>
          )}
        </View>
        {confirmElement}
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <PortalHost name={PORTAL_HOST} />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Keys of the preview only: the crop editor has its own. */
function PreviewKeys(props: {
  onPage(by: number): void;
  onDelete(): void;
  onUndo(): void;
  onRedo(): void;
}) {
  useMediaKeys({
    onArrow: (dx) => dx !== 0 && props.onPage(dx),
    onDelete: props.onDelete,
    onUndo: props.onUndo,
    onRedo: props.onRedo,
  });
  return null;
}

const SWIPE = 60;

function PhotoStage({
  uri,
  placeholder,
  label,
  failed,
  onPage,
}: {
  /** Null while the edited photo is being made. */
  uri: string | null;
  placeholder: string | null;
  label: string;
  failed: boolean;
  onPage(by: number): void;
}) {
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-20, 20])
    .onEnd((e) => {
      if (Math.abs(e.translationX) > SWIPE) onPage(e.translationX < 0 ? 1 : -1);
    });
  return (
    <GestureDetector gesture={swipe}>
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: '#000' }}
        collapsable={false}
      >
        {failed ? (
          <Text className="px-6 text-center text-white">{ME.unreadable}</Text>
        ) : uri ? (
          <Image
            accessibilityIgnoresInvertColors
            key={uri}
            testID={IDS.photo}
            source={{ uri }}
            placeholder={placeholder ? { uri: placeholder } : null}
            contentFit="contain"
            placeholderContentFit="contain"
            style={{ width: '100%', height: '100%' }}
            accessible
            accessibilityLabel={label}
          />
        ) : (
          <ActivityIndicator color="#fff" accessibilityLabel={ME.loading} />
        )}
      </View>
    </GestureDetector>
  );
}
