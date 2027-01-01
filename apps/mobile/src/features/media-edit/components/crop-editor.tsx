import { Image } from 'expo-image';
import {
  Check,
  Crop,
  Image as ImageIcon,
  Minus,
  Plus,
  RotateCw,
  Square,
  Undo2,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';

import { BarButton, ToolButton, ToolRow } from './tool-button';
import { cutAt, grabAt, SIDES, stepSide, turnedAspect } from '../domain/crop';
import { cropReducer, croppedEdit, currentLook, startCrop } from '../domain/crop-session';
import { sameRect, type Edit } from '../domain/edits';
import { useMediaKeys } from '../hooks/use-media-keys';
import { ME } from '../strings';

type Props = {
  uri: string;
  placeholder: string | null;
  /** Width by height of the upright, unturned photo. */
  aspect: number;
  edit: Edit;
  top: number;
  bottom: number;
  onDone(edit: Edit): void;
  onClose(): void;
};

const IDS = TestIds.cropEditor;
/** Room around the photo, so that a corner at its edge can still be taken hold of. */
const MARGIN = 24;
/**
 * At the sides phones need more: Android keeps the outer 30 dp (40 at most) for its "swipe to go
 * back", and a corner dragged inwards from there would close the editor.
 */
const SIDE_MARGIN = Platform.OS === 'web' ? MARGIN : 48;
/** Half of the 48 dp square around a corner that takes hold of it. */
const REACH = 24;
const SHADE = 'rgba(0,0,0,0.55)';
const LINE = 'rgba(255,255,255,0.7)';
const SHAPES = [
  { shape: 'free', icon: Crop },
  { shape: 'original', icon: ImageIcon },
  { shape: 'square', icon: Square },
] as const;

/**
 * T24 Crop (KD-87): drag the corners or the frame, or use the − and + of each side; quarter turns
 * and shapes below. "Done" makes it one step of the photo's edits; Close leaves the photo as it was.
 */
export function CropEditor(props: Props) {
  const [session, dispatch] = React.useReducer(cropReducer, props, startCrop);
  const [stage, setStage] = React.useState({ width: 0, height: 0 });
  const look = currentLook(session);
  const { rect } = look;
  const viewAspect = turnedAspect(props.aspect, look.turns);
  const undo = () => dispatch({ type: 'undo' });

  useMediaKeys({
    onArrow: (dx, dy, shift) => dispatch({ type: 'arrow', dx, dy, resize: shift }),
    onUndo: undo,
  });

  // The photo as large as it fits, centred.
  const width = Math.max(
    0,
    Math.min(stage.width - 2 * SIDE_MARGIN, (stage.height - 2 * MARGIN) * viewAspect),
  );
  const height = width / viewAspect;
  const left = (stage.width - width) / 2;
  const top = (stage.height - height) / 2;
  const frame = {
    x: left + rect.x * width,
    y: top + rect.y * height,
    w: rect.w * width,
    h: rect.h * height,
  };

  const at = (e: { x: number; y: number }) => ({ x: e.x / width, y: e.y / height });
  const drag = Gesture.Pan()
    .runOnJS(true)
    .minDistance(2)
    .maxPointers(1)
    .onBegin((e) => {
      const part = grabAt(e, frame, REACH);
      if (part && width > 0) dispatch({ type: 'grab', part, at: at(e) });
    })
    // Not `translationX`: that starts counting only once the drag is recognised.
    .onUpdate((e) => dispatch({ type: 'drag', at: at(e) }))
    .onFinalize(() => dispatch({ type: 'drop' }));

  const sideways = look.turns % 2 === 1;
  return (
    <View testID={IDS.screen} className="flex-1 bg-card">
      <View className="flex-row items-center gap-1 px-2 pb-1" style={{ paddingTop: props.top + 4 }}>
        <BarButton icon={X} label={ME.close} onPress={props.onClose} testID={IDS.close} />
        <Text variant="headline" role="heading" className="flex-1" numberOfLines={1}>
          {ME.crop}
        </Text>
        <BarButton
          icon={Undo2}
          label={ME.undo}
          onPress={undo}
          disabled={session.looks.length < 2}
          testID={IDS.undo}
        />
        <Button testID={IDS.done} onPress={() => props.onDone(croppedEdit(session))}>
          <Icon as={Check} size="md" className="text-primary-foreground" />
          <Text>{ME.done}</Text>
        </Button>
      </View>

      <GestureDetector gesture={drag}>
        <View
          testID={IDS.frame}
          className="flex-1 overflow-hidden"
          style={{ backgroundColor: '#000' }}
          onLayout={(e) => setStage(e.nativeEvent.layout)}
          collapsable={false}
        >
          <Image
            accessibilityIgnoresInvertColors
            source={{ uri: props.uri }}
            placeholder={props.placeholder ? { uri: props.placeholder } : null}
            contentFit="fill"
            placeholderContentFit="fill"
            accessible
            accessibilityLabel={ME.frame}
            style={{
              position: 'absolute',
              left: left + (width - (sideways ? height : width)) / 2,
              top: top + (height - (sideways ? width : height)) / 2,
              width: sideways ? height : width,
              height: sideways ? width : height,
              transform: [{ rotate: `${look.turns * 90}deg` }],
            }}
          />
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Shade style={{ left: 0, right: 0, top: 0, height: frame.y }} />
            <Shade style={{ left: 0, right: 0, top: frame.y + frame.h, bottom: 0 }} />
            <Shade style={{ left: 0, width: frame.x, top: frame.y, height: frame.h }} />
            <Shade style={{ left: frame.x + frame.w, right: 0, top: frame.y, height: frame.h }} />
            <FrameLines frame={frame} />
          </View>
        </View>
      </GestureDetector>

      <View className="gap-2 pt-2" style={{ paddingBottom: props.bottom + 8 }}>
        <ToolRow>
          <ToolButton
            icon={RotateCw}
            label={ME.rotate}
            testID={IDS.rotate}
            onPress={() => dispatch({ type: 'turn' })}
          />
          {SHAPES.map(({ shape, icon }) => (
            <ToolButton
              key={shape}
              icon={icon}
              label={ME[shape]}
              testID={IDS.shape(shape)}
              selected={look.shape === shape}
              onPress={() => dispatch({ type: 'shape', shape })}
            />
          ))}
        </ToolRow>
        <ToolRow>
          {SIDES.map((side) => (
            <View
              key={side}
              className="min-h-12 flex-row items-center rounded-control border border-input"
            >
              <BarButton
                icon={Minus}
                label={ME.cutLess[side]}
                testID={IDS.less(side)}
                disabled={cutAt(rect, side) < 0.0005}
                onPress={() => dispatch({ type: 'side', side, direction: -1 })}
              />
              <Text testID={IDS.side(side)} variant="subhead" accessibilityLiveRegion="polite">
                {fmt(ME.sideCut, {
                  side: ME.sides[side],
                  n: Math.round(cutAt(rect, side) * 100),
                })}
              </Text>
              <BarButton
                icon={Plus}
                label={ME.cutMore[side]}
                testID={IDS.more(side)}
                disabled={sameRect(stepSide(rect, side, 1), rect)}
                onPress={() => dispatch({ type: 'side', side, direction: 1 })}
              />
            </View>
          ))}
        </ToolRow>
      </View>
    </View>
  );
}

function Shade({ style }: { style: object }) {
  return <View style={[{ position: 'absolute', backgroundColor: SHADE }, style]} />;
}

/** The frame, its thirds, and thick corners to drag. */
function FrameLines({ frame }: { frame: { x: number; y: number; w: number; h: number } }) {
  const arm = Math.min(24, frame.w / 3, frame.h / 3);
  return (
    <View
      style={{
        position: 'absolute',
        left: frame.x,
        top: frame.y,
        width: frame.w,
        height: frame.h,
        borderWidth: 1,
        borderColor: '#fff',
      }}
    >
      {(['33.33%', '66.66%'] as const).map((at) => (
        <React.Fragment key={at}>
          <View style={[styles.line, { left: at, top: 0, bottom: 0, width: 1 }]} />
          <View style={[styles.line, { top: at, left: 0, right: 0, height: 1 }]} />
        </React.Fragment>
      ))}
      {(['left', 'right'] as const).flatMap((x) =>
        (['top', 'bottom'] as const).map((y) => (
          <View
            key={x + y}
            style={[
              styles.corner,
              { [x]: -3, [y]: -3, width: arm, height: arm },
              x === 'left' ? { borderLeftWidth: 4 } : { borderRightWidth: 4 },
              y === 'top' ? { borderTopWidth: 4 } : { borderBottomWidth: 4 },
            ]}
          />
        )),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', backgroundColor: LINE },
  corner: { position: 'absolute', borderColor: '#fff' },
});
