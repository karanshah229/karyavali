import { Ellipsis } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { storageUrl } from '@/data/attachment-urls';
import type { AttachmentDoc } from '@/data/attachments';
import { CannotPlay, VoicePlayer, VS } from '@/features/voice';
import { useIsOnline } from '@/hooks/use-network';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { AS } from '../../attachment-strings';

import type { TileState } from '../../domain/attachments';

type Props = {
  attachment: AttachmentDoc;
  title: string;
  /** The file while it is still on this device only. */
  localUri: string | null;
  state?: TileState;
  /** Why something didn't work ("Share" without a connection). */
  note?: string | null;
  /** "⋯": share, delete, or what to do with its upload. */
  onMore?(): void;
  inComment?: boolean;
};

/** A voice note on a task, under the tiles, or in a comment (KD-87). */
export function VoiceNoteRow(props: Props) {
  const { attachment, title, localUri, state, note, onMore, inComment } = props;
  const online = useIsOnline();
  const { id } = attachment;
  const find = async () => {
    if (localUri) return localUri;
    try {
      return await storageUrl(attachment.storagePath);
    } catch {
      throw new CannotPlay(online ? 'not_there' : 'offline');
    }
  };
  const upload =
    state?.kind === 'uploading'
      ? fmt(AS.tile.uploading, { n: Math.round(state.progress * 100) })
      : state?.kind === 'waiting'
        ? AS.tile.waiting
        : state?.kind === 'failed'
          ? AS.tile.failed
          : null;
  return (
    <View
      testID={inComment ? TestIds.voice.inComment(id) : TestIds.voice.row(id)}
      className={cn('rounded-control bg-card py-2 pl-2', onMore ? 'pr-0' : 'pr-3')}
    >
      <VoicePlayer
        id={id}
        title={title}
        lengthMs={attachment.durationMs ?? 0}
        find={find}
        note={note ?? upload}
        trailing={
          onMore ? (
            <Pressable
              testID={TestIds.voice.more(id)}
              onPress={onMore}
              className="h-12 w-12 items-center justify-center rounded-full active:bg-accent"
              role="button"
              accessibilityLabel={`${VS.play.more}, ${title}`}
            >
              <Icon as={Ellipsis} size="md" className="text-muted-foreground" />
            </Pressable>
          ) : null
        }
      />
    </View>
  );
}
