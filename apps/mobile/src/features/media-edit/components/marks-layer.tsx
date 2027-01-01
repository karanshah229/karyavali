import * as React from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';

import { ShapesView } from './shapes-view';
import { shapesOf } from '../domain/shapes';

import type { Mark } from '../domain/marks';
import type { Place } from '../domain/place';

/** The marks over a photo on screen, in the size the photo has there (KD-87 slice 3). */
export const MarksLayer = React.memo(function MarksLayer({
  marks,
  place,
  left,
  top,
}: {
  marks: readonly Mark[];
  place: Place;
  left: number;
  top: number;
}) {
  const { width, height } = place;
  if (marks.length === 0 || width < 1 || height < 1) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left, top, width, height, overflow: 'hidden' }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <ShapesView shapes={shapesOf(marks, place)} />
      </Svg>
    </View>
  );
});
