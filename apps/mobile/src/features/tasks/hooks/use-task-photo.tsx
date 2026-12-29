import { Camera, Clock } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import {
  isWaitingForPhoto,
  maySwitchNeedsPhoto,
  needsPhoto,
  waitingPhotoIds,
  waitsForPhotoOf,
} from '@karyavali/shared';

import { Callout } from '@/components/callout';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { retryUpload } from '@/data/attachments';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { PHS } from '../photo-strings';
import { usePeopleDirectory } from './use-people-directory';
import { AttachmentThumb } from '../components/attachments/attachment-thumb';
import { PropertyRow, RowHairline } from '../components/property-row';
import * as actions from '../data/task-actions';
import { joinNames } from '../domain/whatsapp-message';

import type { AttachmentsController } from '../components/attachments/use-attachments-controller';

const THUMB = 72;

type Input = {
  task: TaskDoc;
  project: ProjectDoc | null;
  viewerId: string | null;
  /** Owner or Member of the project, and the task can be changed now. */
  canEdit: boolean;
  /** A new task that is not written yet: the switch comes once it is. */
  draft: boolean;
  /** Opens the photo sheet again, for a photo that is not on this phone. */
  onNewPhoto(): void;
  attachments: Pick<AttachmentsController, 'attachments' | 'outbox' | 'openViewer'>;
};

/**
 * KD-91, the photo's part of T3: the notice while a photo is on its way, the "Needs a photo" row
 * with its switch, what "Add details" offers, and the photos for whoever approves. The sheet that
 * takes the photo is in completion-gate.tsx.
 */
export function useTaskPhoto(input: Input) {
  const { task, project, viewerId, canEdit, draft, attachments, onNewPhoto } = input;
  const needed = !draft && needsPhoto(task);
  // Turned off here: the row stays, so that it can be turned on again.
  const [switched, setSwitched] = React.useState(false);
  const maySwitch =
    !draft &&
    canEdit &&
    task.kind !== 'mirror' &&
    !!project &&
    !!viewerId &&
    maySwitchNeedsPhoto(task, project, viewerId);

  const photos = task.completion?.photos ?? {};
  const people = Object.keys(photos);
  const directory = usePeopleDirectory(draft ? [] : people);
  const set = (value: boolean) => {
    setSwitched(true);
    actions.setNeedsPhoto(task, value);
  };

  const mine = !draft && !!viewerId && waitsForPhotoOf(task, viewerId);
  const myId = mine ? (photos[viewerId] ?? '') : '';
  const failed = attachments.outbox[myId]?.state === 'failed';
  // Taken on another device, or this one lost it: only a photo that has arrived says `uploadedAt`.
  const elsewhere =
    mine &&
    !attachments.outbox[myId] &&
    attachments.attachments.some((a) => a.id === myId && !a.uploadedAt);
  const others = waitingPhotoIds(task).filter((id) => id !== viewerId);
  const notice =
    !draft && (mine || isWaitingForPhoto(task)) ? (
      <Callout
        testID={TestIds.photo.callout}
        className="mt-2"
        tone={failed ? 'destructive' : 'neutral'}
        icon={Clock}
        title={PHS.waiting}
        actions={
          failed
            ? [
                {
                  label: PHS.tryAgain,
                  testID: TestIds.photo.tryAgain,
                  primary: true,
                  onPress: () => retryUpload(myId),
                },
              ]
            : elsewhere
              ? [{ label: PHS.newPhoto, testID: TestIds.photo.newPhoto, onPress: onNewPhoto }]
              : []
        }
      >
        {failed
          ? PHS.failed
          : elsewhere
            ? PHS.elsewhere
            : mine
              ? PHS.mine
              : fmt(PHS.others, { names: joinNames(others.map(directory.nameOf)) })}
      </Callout>
    ) : null;

  const shown = people.flatMap((personId) => {
    const a = attachments.attachments.find((x) => x.id === photos[personId]);
    return a ? [{ personId, a }] : [];
  });
  /** For the approver: what they are asked about. */
  const strip =
    needed && shown.length > 0 ? (
      <View className="mt-1 flex-row flex-wrap gap-2" accessibilityLabel={PHS.photos}>
        {shown.map(({ personId, a }) => (
          <Pressable
            key={a.id}
            testID={TestIds.photo.thumb(a.id)}
            onPress={() => attachments.openViewer(a.id)}
            accessibilityRole="imagebutton"
            accessibilityLabel={fmt(PHS.photo, { name: directory.person(personId).name })}
          >
            <AttachmentThumb
              path={a.thumbPath ?? a.storagePath}
              localUri={attachments.outbox[a.id]?.thumbUri ?? null}
              size={THUMB}
            />
          </Pressable>
        ))}
      </View>
    ) : null;

  const row =
    !needed && !(switched && maySwitch) ? null : maySwitch ? (
      <Pressable
        testID={TestIds.photo.row}
        onPress={() => set(!needed)}
        role="switch"
        accessibilityLabel={PHS.row}
        accessibilityHint={PHS.hint}
        accessibilityState={{ checked: needed }}
        className="min-h-12 flex-row items-center gap-3 bg-card px-gutter py-2 active:bg-accent"
      >
        <Icon as={Camera} size="md" scaleWithText className="text-muted-foreground" />
        <View className="flex-1">
          <Text>{PHS.row}</Text>
          <Text variant="footnote" className="text-muted-foreground">
            {PHS.hint}
          </Text>
        </View>
        <Switch
          testID={TestIds.photo.switch}
          checked={needed}
          onCheckedChange={set}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <RowHairline />
      </Pressable>
    ) : (
      <PropertyRow
        testID={TestIds.photo.row}
        icon={Camera}
        label={PHS.row}
        readOnly
        accessibilityLabel={`${PHS.row}: ${PHS.on}`}
      >
        <Text>{PHS.on}</Text>
      </PropertyRow>
    );

  return {
    notice,
    row,
    strip,
    /** "Add details" offers it while there is no row. */
    canAdd: maySwitch && !row,
    turnOn: () => set(true),
  };
}
