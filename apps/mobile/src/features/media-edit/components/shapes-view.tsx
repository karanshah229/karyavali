import * as React from 'react';
import { Platform } from 'react-native';
import { G, Path, Rect, Text, TSpan } from 'react-native-svg';

import { FONT_FAMILY, type Shape } from '../domain/shapes';

/** The marks inside an `Svg` whose units are the pixels of `shapes` (KD-87 slice 3). */
export function ShapesView({ shapes }: { shapes: readonly Shape[] }) {
  return shapes.map((shape, i) => {
    switch (shape.kind) {
      case 'block':
        return (
          <Rect
            key={i}
            x={shape.x}
            y={shape.y}
            width={shape.w}
            height={shape.h}
            fill={shape.color}
          />
        );
      case 'line':
        return (
          <Path
            key={i}
            d={shape.d}
            fill="none"
            stroke={shape.color}
            strokeWidth={shape.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'text':
        return (
          <G key={i} transform={`rotate(${shape.turn} ${shape.cx} ${shape.cy})`}>
            <Lines shape={shape} stroke={shape.edge} strokeWidth={shape.edgeWidth} />
            <Lines shape={shape} />
          </G>
        );
    }
  });
}

function Lines({
  shape: { lines, size, color },
  ...stroke
}: {
  shape: Extract<Shape, { kind: 'text' }>;
  stroke?: string;
  strokeWidth?: number;
}) {
  return lines.map(({ text, x, y }, i) => {
    const style = {
      ...stroke,
      fill: stroke.stroke ?? color,
      strokeLinejoin: 'round' as const,
      fontSize: size,
      fontWeight: 'bold' as const,
      textAnchor: 'middle' as const,
    };
    if (Platform.OS === 'web')
      return (
        <Text key={i} x={x} y={y} fontFamily={FONT_FAMILY} {...style}>
          {text}
        </Text>
      );
    // With an `inlineSize` Android sets the line as a whole; without, letter by letter, which
    // breaks Hindi. It is the width of a box to centre in, far wider than the line, or it would
    // wrap it again.
    const room = (Array.from(text).length + 4) * size * 2;
    return (
      <Text key={i} {...style}>
        <TSpan x={x - room / 2} y={y} inlineSize={room}>
          {text}
        </TSpan>
      </Text>
    );
  });
}
