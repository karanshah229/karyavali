import { PortalHost } from '@rn-primitives/portal';
import { Image } from 'expo-image';
import {
  Crop,
  EyeOff,
  MoveUpRight,
  Pencil,
  Plus,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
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
import { MarkBar } from './mark-bar';
import { MarkTextEditor } from './mark-text-editor';
import { MarksLayer } from './marks-layer';
import { fitPhoto, PhotoStage } from './photo-stage';
import { BarButton, ToolButton, ToolRow } from './tool-button';
import {
  canRedo,
  canUndo,
  currentEdit,
  isEdited,
  isReshaped,
  marksOf,
  type Edit,
} from '../domain/edits';
import { placeOf } from '../domain/place';
import {
  hasEdits,
  sessionReducer,
  startSession,
  type MediaPhoto,
  type Session,
  type SessionAction,
} from '../domain/session';
import { useMarking } from '../hooks/use-marking';
import { useMediaKeys } from '../hooks/use-media-keys';
import { usePreviewPictures } from '../hooks/use-preview-pictures';
import { ME } from '../strings';

/** Alerts render in this host inside the Modal, or they would open beneath it (F-4d vii). */
const PORTAL_HOST = 'media-preview';
const IDS = TestIds.mediaPreview;
const TILE = 56;
const TOOLS = [
  { tool: 'draw', icon: Pencil },
  { tool: 'arrow', icon: MoveUpRight },
  { tool: 'box', icon: Square },
  { tool: 'text', icon: Type },
  { tool: 'hide', icon: EyeOff },
] as const;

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
 * are on top, the photos in a strip below with "+", and one button adds them all. Marks are only
 * drawn over the photo here; they become part of the file, which is made smaller and uploaded, after
 * "Add".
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
  const edit = currentEdit(item.steps);
  const reshaped = isReshaped(edit);
  const base = reshaped ? pictures.edited(item) : thumb;
  const aspect = base ? base.width / base.height : null;
  const [stage, setStage] = React.useState({ width: 0, height: 0 });
  const fit = aspect && stage.width > 0 ? fitPhoto(stage, aspect, true) : null;
  const marking = useMarking({
    itemId: item.id,
    edit,
    place: fit && fit.width > 0 ? placeOf(edit, fit) : null,
    onEdit: (next) => dispatch({ type: 'edit', edit: next }),
  });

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
  /** Esc and Back leave the chosen mark and the tool first; the × closes at once. */
  const back = () => {
    if (asking || cropping || !marking.stepBack()) close();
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

  useBackLayer(true, back, { guard: hasEdits(session) });

  return (
    <Modal
      visible
      transparent={wide}
      // On the web the window is a dialog, and Esc closes it, only once an animation has ended.
      animationType={reduceMotion || wide || Platform.OS === 'web' ? 'none' : 'fade'}
      presentationStyle={wide ? 'overFullScreen' : 'fullScreen'}
      onRequestClose={back}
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
              edit={edit}
              top={edge.top}
              bottom={edge.bottom}
              onClose={() => setCropping(false)}
              onDone={(next) => {
                dispatch({ type: 'edit', edit: next });
                setCropping(false);
              }}
            />
          ) : marking.writing ? (
            <MarkTextEditor
              text={
                marking.writing === 'edit' && marking.selected?.kind === 'text'
                  ? marking.selected.text
                  : ''
              }
              top={edge.top}
              onClose={marking.cancelText}
              onDone={marking.write}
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
                <ToolRow label={ME.tools} gap={2}>
                  <ToolButton
                    icon={Crop}
                    label={ME.crop}
                    onPress={() => {
                      marking.leave();
                      setCropping(true);
                    }}
                    disabled={gif || !thumb}
                    compact
                    testID={IDS.crop}
                  />
                  {TOOLS.map(({ tool, icon }) => (
                    <ToolButton
                      key={tool}
                      icon={icon}
                      label={ME.toolNames[tool]}
                      onPress={() => marking.chooseTool(tool)}
                      disabled={gif || !aspect}
                      selected={marking.tool === tool}
                      compact
                      testID={IDS.tool(tool)}
                    />
                  ))}
                  {gif ? (
                    <Text variant="footnote" className="text-muted-foreground">
                      {ME.gif}
                    </Text>
                  ) : null}
                </ToolRow>
              </View>

              <PhotoStage
                // Nothing half done is carried over to another photo.
                key={item.id}
                uri={reshaped ? (base?.uri ?? null) : item.photo.uri}
                placeholder={reshaped ? null : (thumb?.uri ?? null)}
                label={fmt(edited ? ME.photoEdited : ME.photo, { n: index + 1, m: count })}
                failed={failed}
                edit={edit}
                aspect={aspect}
                stage={stage}
                onStage={setStage}
                marking={marking}
                onPage={(by) => dispatch({ type: 'go', index: index + by })}
              />
              <PreviewKeys
                onArrow={(dx, dy, shift) => {
                  if (marking.selected) (shift ? marking.resizeByKey : marking.move)(dx, dy);
                  else if (dx !== 0) dispatch({ type: 'go', index: index + dx });
                }}
                onDelete={() => {
                  if (marking.selected) marking.remove();
                  // With a tool in hand it is meant for a mark, not for the whole photo.
                  else if (!marking.tool) remove();
                }}
                onUndo={() => dispatch({ type: 'undo' })}
                onRedo={() => dispatch({ type: 'redo' })}
              />

              <MarkBar marking={marking} />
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
                        <TileMarks
                          // Inside the border, as the picture.
                          size={TILE - 2 * (i === index ? 3 : 1)}
                          edit={currentEdit(entry.steps)}
                          picture={
                            isReshaped(currentEdit(entry.steps))
                              ? pictures.edited(entry)
                              : pictures.thumb(entry)
                          }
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

/** The marks on the small square in the strip, which shows the middle of the photo. */
function TileMarks({
  size,
  edit,
  picture,
}: {
  size: number;
  edit: Edit;
  picture: { width: number; height: number } | null;
}) {
  if (!picture || marksOf(edit).length === 0) return null;
  const factor = size / Math.min(picture.width, picture.height);
  const width = picture.width * factor;
  const height = picture.height * factor;
  return (
    <MarksLayer
      marks={marksOf(edit)}
      place={placeOf(edit, { width, height })}
      left={(size - width) / 2}
      top={(size - height) / 2}
    />
  );
}

/** Keys of the preview only: the crop editor and the text box have their own. */
function PreviewKeys({
  onArrow,
  onDelete,
  onUndo,
  onRedo,
}: {
  onArrow(dx: number, dy: number, shift: boolean): void;
  onDelete(): void;
  onUndo(): void;
  onRedo(): void;
}) {
  useMediaKeys({ onArrow, onDelete, onUndo, onRedo });
  return null;
}
