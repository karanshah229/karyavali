import { Paperclip } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { installFileDrops, type FileDropTarget } from '@/lib/web/file-drops';

import { toPickedFiles } from '../../data/received-files';

import type { FileTargetProps } from './file-target';

export type { FileTargetProps };

const drops = installFileDrops();

/** The place files can be dropped: an edge and its words, shown only while files are dragged. */
export function FileTarget({ label, testID, enabled, page = false, onFiles }: FileTargetProps) {
  const node = React.useRef<React.ComponentRef<typeof View>>(null);
  const latest = React.useRef(onFiles);
  React.useLayoutEffect(() => {
    latest.current = onFiles;
  });
  const [target] = React.useState<FileDropTarget>(() => ({
    region: () => (node.current as unknown as Element | null)?.parentElement ?? null,
    page,
    onFiles: (received) => void toPickedFiles(received).then((files) => latest.current(files)),
  }));
  React.useEffect(() => (enabled ? drops.add(target) : undefined), [enabled, target]);

  const drag = React.useSyncExternalStore(drops.subscribe, drops.current);
  const over = enabled && drag.over === target;
  React.useEffect(() => {
    if (over) AccessibilityInfo.announceForAccessibility(label);
  }, [over, label]);

  return (
    <View ref={node} style={StyleSheet.absoluteFill} pointerEvents="none">
      {enabled && drag.dragging ? (
        <View
          testID={testID}
          className={cn(
            'm-1 flex-1 items-center justify-center rounded-group border-2 p-1',
            over ? 'border-primary bg-primary/10' : 'border-dashed border-input',
          )}
        >
          <View
            className={cn(
              'max-w-full flex-row items-center gap-2 rounded-control border px-3 py-1',
              over ? 'border-primary bg-primary' : 'border-input bg-card',
            )}
          >
            <Icon
              as={Paperclip}
              size="sm"
              className={over ? 'text-primary-foreground' : 'text-foreground'}
            />
            <Text
              variant="subhead"
              className={cn('shrink', over ? 'text-primary-foreground' : 'text-foreground')}
            >
              {label}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
