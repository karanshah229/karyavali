import { Image } from 'expo-image';
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Gesture, GestureDetector, PointerType } from 'react-native-gesture-handler';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';

import { MarksLayer } from './marks-layer';
import { MARGIN, REACH, SIDE_MARGIN } from './stage-margins';
import { endDrag, markAt, moveDrag, startDrag, type Drag } from '../domain/marking';
import { boundsOf, handlesOf, isShown, replaceMark, type Mark } from '../domain/marks';
import { placeOf, type Place, type Point } from '../domain/place';
import { ME } from '../strings';

import type { Edit } from '../domain/edits';
import type { Marking } from '../hooks/use-marking';

const IDS = TestIds.mediaPreview;
const SWIPE = 60;

function holder<T>() {
  let value: T | null = null;
  return { get: () => value, set: (next: T | null) => void (value = next) };
}

/** What a screen reader says for a mark: "Arrow, 1 of 3". */
export function markLabel(mark: Mark, n: number, m: number): string {
  return mark.kind === 'text'
    ? fmt(ME.marks.textOf, { text: mark.text, n, m })
    : fmt(ME.marks.nOf, { mark: ME.markNames[mark.kind], n, m });
}

/** Where a photo of this shape is on a stage of this size, with room around it while it is edited. */
export function fitPhoto(stage: { width: number; height: number }, aspect: number, room: boolean) {
  const [x, y] = room ? [SIDE_MARGIN, MARGIN] : [0, 0];
  const width = Math.max(0, Math.min(stage.width - 2 * x, (stage.height - 2 * y) * aspect));
  const height = width / aspect;
  return { left: (stage.width - width) / 2, top: (stage.height - height) / 2, width, height };
}

/**
 * The photo of the preview with its marks (KD-87). Without a tool a swipe pages; with one a drag
 * draws, or moves and resizes the chosen mark. A tap chooses a mark.
 */
export function PhotoStage({
  uri,
  placeholder,
  label,
  failed,
  edit,
  aspect,
  stage,
  onStage,
  marking,
  onPage,
}: {
  /** Null while the edited photo is being made. */
  uri: string | null;
  placeholder: string | null;
  label: string;
  failed: boolean;
  edit: Edit;
  /** Of the photo as it shows, cropped and turned; null until it is known. */
  aspect: number | null;
  stage: { width: number; height: number };
  onStage(size: { width: number; height: number }): void;
  marking: Marking;
  onPage(by: number): void;
}) {
  const { marks, selected, tool, active } = marking;
  const [draft, setDraft] = React.useState<Drag | null>(null);
  // The gesture's own copy: the last move may not have been drawn yet when the finger is lifted.
  const [live] = React.useState(() => holder<Drag>());

  const fit = aspect && stage.width > 0 ? fitPhoto(stage, aspect, active) : null;
  const place: Place | null = fit && fit.width > 0 ? placeOf(edit, fit) : null;
  const inPhoto = (e: Point): Point => ({ x: e.x - (fit?.left ?? 0), y: e.y - (fit?.top ?? 0) });
  const follow = (drag: Drag | null) => {
    live.set(drag);
    setDraft(drag?.moved ? drag : null);
  };

  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(active ? 2 : 20)
    .maxPointers(1)
    .onBegin((e) => {
      live.set(
        active && place
          ? startDrag({ tool, marks, selected, look: marking.look }, inPhoto(e), place, REACH)
          : null,
      );
    })
    .onUpdate((e) => {
      const drag = live.get();
      if (drag && place) follow(moveDrag(drag, inPhoto(e), place));
    })
    .onEnd((e) => {
      if (live.get() || tool || Math.abs(e.translationX) <= SWIPE) return;
      onPage(e.translationX < 0 ? 1 : -1);
    })
    .onFinalize((_e, completed) => {
      const drag = live.get();
      const mark = completed && drag && place ? endDrag(drag, place) : null;
      follow(null);
      if (mark) marking.put(mark);
    });
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e, completed) => {
      // On the web Enter on a mark's button is a tap too, in the wrong place: the button handles it.
      if (!completed || !place || e.pointerType === PointerType.KEY) return;
      marking.select(markAt(marks, inPhoto(e), place, REACH / 2) ?? null);
    });

  const shown = draft ? replaceMark(marks, draft.mark) : marks;
  const held = draft ? (draft.how === 'draw' ? null : draft.mark) : selected;
  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <View
        testID={IDS.stage}
        className="flex-1 items-center justify-center overflow-hidden"
        style={{ backgroundColor: '#000' }}
        onLayout={(e) => onStage(e.nativeEvent.layout)}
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
            // In the measured place it fills it: the marks are drawn for exactly that.
            contentFit={fit ? 'fill' : 'contain'}
            placeholderContentFit={fit ? 'fill' : 'contain'}
            style={fit ? { position: 'absolute', ...fit } : { width: '100%', height: '100%' }}
            // Or the browser drags the picture away instead of drawing on it.
            draggable={false}
            accessible
            accessibilityLabel={label}
          />
        ) : (
          <ActivityIndicator color="#fff" accessibilityLabel={ME.loading} />
        )}
        {uri && !failed && place && fit ? (
          <>
            <MarksLayer marks={shown} place={place} left={fit.left} top={fit.top} />
            {held ? <Held mark={held} place={place} left={fit.left} top={fit.top} /> : null}
            {marks.map((mark, i) =>
              isShown(mark, place) ? (
                <MarkButton
                  key={mark.id}
                  testID={TestIds.markBar.mark(i)}
                  label={markLabel(mark, i + 1, marks.length)}
                  bounds={boundsOf(mark, place)}
                  left={fit.left}
                  top={fit.top}
                  selected={mark.id === selected?.id}
                  onPress={() => marking.select(mark)}
                />
              ) : null,
            )}
          </>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const LEAST = 24;

/**
 * A mark for the keyboard and screen readers. Fingers and the mouse go to the stage below, which
 * knows what is drawn where.
 */
function MarkButton({
  bounds,
  left,
  top,
  label,
  selected,
  onPress,
  testID,
}: {
  bounds: { x: number; y: number; w: number; h: number };
  left: number;
  top: number;
  label: string;
  selected: boolean;
  onPress(): void;
  testID: string;
}) {
  const width = Math.max(LEAST, bounds.w);
  const height = Math.max(LEAST, bounds.h);
  return (
    <Pressable
      testID={testID}
      pointerEvents="none"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={{
        position: 'absolute',
        left: left + bounds.x + (bounds.w - width) / 2,
        top: top + bounds.y + (bounds.h - height) / 2,
        width,
        height,
      }}
    />
  );
}

/** Around the chosen mark: a frame, and a round handle wherever it can be dragged larger. */
function Held({ mark, place, left, top }: { mark: Mark; place: Place; left: number; top: number }) {
  const { x, y, w, h } = boundsOf(mark, place);
  const room = mark.kind === 'draw' ? 8 : 0;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top }}>
      {mark.kind === 'arrow' ? null : (
        <View
          style={{
            position: 'absolute',
            left: x - room - 2,
            top: y - room - 2,
            width: w + 2 * room + 4,
            height: h + 2 * room + 4,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: '#fff',
            outlineWidth: 1,
            outlineColor: 'rgba(0,0,0,0.6)',
            outlineStyle: 'solid',
          }}
        />
      )}
      {handlesOf(mark, place).map((handle) => (
        <View
          key={handle.handle}
          className="bg-primary"
          style={{
            position: 'absolute',
            left: handle.x - 9,
            top: handle.y - 9,
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 2,
            borderColor: '#fff',
          }}
        />
      ))}
    </View>
  );
}
