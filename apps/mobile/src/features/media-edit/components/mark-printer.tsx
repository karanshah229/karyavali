import * as React from 'react';
import { View } from 'react-native';
import Svg, { Image } from 'react-native-svg';

import { ShapesView } from './shapes-view';
import { usePrintQueue, type QueuedJob } from '../data/print-queue';

/**
 * Draws photos with their marks for the file (KD-87 slice 3, data/print-marks.ts). It is in the
 * root layout, under every screen: the preview has closed by then, and the task may be left while
 * its photos are made ready. Android only draws what is on the screen, so it is a few pixels in
 * size there; the picture is drawn separately, in its full size.
 */
export function MarkPrinter() {
  const job = usePrintQueue(({ jobs }) => jobs[0]);
  return job ? <Print key={job.id} job={job} /> : null;
}

const SIZE = 4;

function Print({ job: { width, height, tiles, shapes, done } }: { job: QueuedJob }) {
  const svg = React.useRef<Svg>(null);
  const [loaded, setLoaded] = React.useState(0);
  const ready = loaded >= tiles.length;

  React.useEffect(() => {
    if (!ready) return;
    // One frame later, so that it has been drawn with the photo once.
    const frame = requestAnimationFrame(() => svg.current?.toDataURL(done, { width, height }));
    return () => cancelAnimationFrame(frame);
  }, [ready, done, width, height]);

  return (
    <View
      style={{ position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      collapsable={false}
    >
      <Svg
        ref={svg}
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        {tiles.map((tile) => (
          <Image
            key={tile.uri}
            href={{ uri: tile.uri }}
            x={tile.x}
            y={tile.y}
            width={tile.width}
            height={tile.height}
            preserveAspectRatio="none"
            onLoad={() => setLoaded((n) => n + 1)}
          />
        ))}
        <ShapesView shapes={shapes} />
      </Svg>
    </View>
  );
}
