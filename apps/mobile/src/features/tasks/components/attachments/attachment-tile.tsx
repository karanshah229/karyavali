import {
  CircleAlert,
  Clock,
  File as FileIcon,
  FileText,
  ImageIcon,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { formatFileSize, isImageMime } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { AttachmentDoc } from '@/data/attachments';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';

import { AttachmentThumb } from './attachment-thumb';
import { AS } from '../../attachment-strings';
import { middleTruncate, type TileState } from '../../domain/attachments';

/** File-type icon for a file tile and the T14 file card. */
export function fileIcon(mime: string): LucideIcon {
  if (isImageMime(mime)) return ImageIcon;
  if (mime === 'application/pdf' || mime.startsWith('text/')) return FileText;
  return FileIcon;
}

/** Progress ring over an uploading tile. */
function Ring({ progress, size = 36 }: { progress: number; size?: number }) {
  const { colors } = useColorScheme();
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.muted} strokeWidth={3} fill="none" />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={colors.primary}
        strokeWidth={3}
        fill="none"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={c * (1 - progress)}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

type Props = {
  attachment: AttachmentDoc;
  size: number;
  state: TileState;
  isCover: boolean;
  /** Local copy while it waits in the outbox (the uploader sees the photo at once). */
  localThumb: string | null;
  /** A file being downloaded to open it. */
  opening?: boolean;
  /** Inline line on a file tile ("Connect to the internet to open this file."). */
  note?: string | null;
  onPress(): void;
  onLongPress(): void;
  onMissing?(id: string, missing: boolean): void;
};

/** One square grid tile (12.4.5): image thumbnail or file card, with its upload state. */
export function AttachmentTile({
  attachment,
  size,
  state,
  isCover,
  localThumb,
  opening,
  note,
  onPress,
  onLongPress,
  onMissing,
}: Props) {
  const image = isImageMime(attachment.mime) && !!attachment.thumbPath;
  const onMissingThumb = React.useCallback(
    (missing: boolean) => onMissing?.(attachment.id, missing),
    [onMissing, attachment.id],
  );
  const stateLabel =
    state.kind === 'uploading'
      ? fmt(AS.tile.uploading, { n: Math.round(state.progress * 100) })
      : state.kind === 'waiting'
        ? AS.tile.waiting
        : state.kind === 'failed'
          ? AS.tile.failed
          : null;
  const label = [
    image
      ? fmt(AS.tile.imageLabel, { name: attachment.name })
      : fmt(AS.tile.fileLabel, { name: attachment.name, size: formatFileSize(attachment.size) }),
    isCover ? AS.tile.coverSuffix : null,
    stateLabel,
    note ?? null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      testID={TestIds.attachments.tile(attachment.id)}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={{ width: size, height: size }}
      className="overflow-hidden rounded-control bg-muted active:opacity-80"
      accessibilityRole={image ? 'imagebutton' : 'button'}
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'longpress', label: AS.menu.open }]}
      onAccessibilityAction={() => onLongPress()}
    >
      {image ? (
        <AttachmentThumb
          path={attachment.thumbPath}
          localUri={localThumb}
          size={size}
          style={{ opacity: state.kind === 'uploading' || state.kind === 'waiting' ? 0.6 : 1 }}
          onMissing={onMissingThumb}
        />
      ) : (
        <View className="flex-1 justify-between p-2">
          <Icon as={fileIcon(attachment.mime)} size="lg" className="text-muted-foreground" />
          <View>
            <Text variant="footnote" numberOfLines={2}>
              {middleTruncate(attachment.name)}
            </Text>
            <Text variant="caption" className="text-muted-foreground">
              {note ?? formatFileSize(attachment.size)}
            </Text>
          </View>
        </View>
      )}

      {isCover && image ? (
        <View className="absolute bottom-1.5 left-1.5 rounded-badge bg-black/60 px-1.5 py-0.5">
          <Text variant="caption" className="text-white">
            {AS.section.cover}
          </Text>
        </View>
      ) : null}

      {state.kind === 'uploading' ? (
        <View className="absolute inset-0 items-center justify-center">
          <Ring progress={state.progress} />
        </View>
      ) : null}
      {opening ? (
        <View className="absolute inset-0 items-center justify-center bg-black/20">
          <ActivityIndicator />
        </View>
      ) : null}
      {state.kind === 'waiting' ? (
        <View className="absolute right-1.5 top-1.5 rounded-full bg-card p-1">
          <Icon as={Clock} size="sm" className="text-muted-foreground" />
        </View>
      ) : null}
      {state.kind === 'failed' ? (
        <View className="absolute inset-0 items-center justify-center bg-black/30">
          <Icon as={CircleAlert} size="lg" className="text-destructive" />
        </View>
      ) : null}
    </Pressable>
  );
}
