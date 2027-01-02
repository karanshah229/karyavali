import { Camera, FileUp, Images, Mic, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { addAttachment } from '@/data/attachments';
import type { TaskDoc } from '@/data/types';
import { voiceSupported, VS } from '@/features/voice';
import { fmt } from '@/i18n';

import { AttachmentTile } from './attachment-tile';
import { VoiceNoteRow } from './voice-note-row';
import { AS } from '../../attachment-strings';
import { anyWaiting, gridSlice, tileSize, tileState, VOICE_FIRST } from '../../domain/attachments';
import { playsInPlace } from '../../domain/voice-notes';
import { OptionMenu, type MenuHandle } from '../option-menu';

import type { AddSource, AttachmentPicker } from './use-attachment-picker';
import type { AttachmentsController } from './use-attachments-controller';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

const GAP = 8;

type Props = {
  task: TaskDoc;
  controller: AttachmentsController;
  /** Whose voice note it is. */
  directory: PeopleDirectory;
  viewerId: string | null;
  /** The task's own: pasted and dropped files go through it too (KD-87). */
  picker: AttachmentPicker;
  /** Owners and Members on a live task: the Add tile (12.1). */
  canAdd: boolean;
  /**
   * "Add details" → "Attachment" sets this: the section shows and its Add menu opens. It stays
   * set until a file arrives or the person backs out of the menu or the picker (F-4d vi).
   */
  adding: boolean;
  onAddingChange(adding: boolean): void;
};

/**
 * T3 Attachments section (ux-spec 12.4.5): "ATTACHMENTS · {n}", a 3-column grid of square tiles
 * (first 6, then "Show all ({n})"), an Add tile with "Take photo" · "Choose photos" ·
 * "Choose file" · "Record voice note", voice notes as rows under it (KD-87), upload states on tiles and the inline error lines under the grid.
 * Shown while any attachment exists or while "Add details" → "Attachment" is being picked: no
 * attachments and nothing being added hides it, also after the last one is deleted (F-4d xi).
 */
export function AttachmentsSection({
  task,
  controller,
  directory,
  viewerId,
  picker,
  canAdd,
  adding,
  onAddingChange,
}: Props) {
  const [width, setWidth] = React.useState(0);
  const [expanded, setExpanded] = React.useState(false);
  const [missing, setMissing] = React.useState<Record<string, boolean>>({});
  const addMenu = React.useRef<MenuHandle>(null);
  const wasAdding = React.useRef(adding);
  const count = controller.attachments.length;

  React.useEffect(() => {
    const started = adding && !wasAdding.current;
    wasAdding.current = adding;
    if (!started) return;
    if (canAdd) addMenu.current?.present();
    else onAddingChange(false);
  }, [adding, canAdd, onAddingChange]);

  // The picked file has arrived in the list: the section now shows because of it.
  React.useEffect(() => {
    if (adding && count > 0) onAddingChange(false);
  }, [adding, count, onAddingChange]);

  const onMissing = React.useCallback(
    (id: string, value: boolean) =>
      setMissing((m) => (!!m[id] === value ? m : { ...m, [id]: value })),
    [],
  );

  const { attachments, outbox, online } = controller;
  if (attachments.length === 0 && !adding && !picker.busy && picker.errors.length === 0) {
    // Keeps the "Camera is off" alert mounted after a refused camera hid the section.
    return picker.element;
  }

  const size = tileSize(width, GAP);
  const tiles = gridSlice(
    attachments.filter((a) => !playsInPlace(a)),
    expanded,
  );
  const voices = gridSlice(attachments.filter(playsInPlace), expanded, VOICE_FIRST);
  const hiddenCount = tiles.hiddenCount + voices.hiddenCount;
  const states = attachments.map((a) =>
    tileState({ outbox: outbox[a.id], online, remoteMissing: missing[a.id] }),
  );

  const add = async (source: AddSource) => {
    // One after the other: the first ones show while the rest are made ready.
    const files = await picker.pick(source, { onFile: (file) => void addAttachment(task, file) });
    // Nothing picked: back out. Otherwise the list effect ends adding once the file shows.
    if (files.length === 0) onAddingChange(false);
  };

  return (
    <View className="mt-groups" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* Header text at the row inset (32 from the screen edge, P13), 8 above the grid. */}
      <Text
        testID={TestIds.attachments.header}
        variant="section"
        role="heading"
        className="px-gutter pb-stack"
      >
        {attachments.length > 0
          ? fmt(AS.section.headerCount, { n: attachments.length })
          : AS.section.header}
      </Text>
      {width > 0 ? (
        <View className="flex-row flex-wrap" style={{ gap: GAP }}>
          {tiles.visible.map((a) => (
            <AttachmentTile
              key={a.id}
              attachment={a}
              size={size}
              state={states[attachments.indexOf(a)] ?? { kind: 'ready' }}
              isCover={controller.coverId === a.id}
              localThumb={outbox[a.id]?.thumbUri ?? null}
              opening={controller.opening === a.id}
              note={controller.notes[a.id] ?? null}
              onPress={() => controller.press(a)}
              onLongPress={() => controller.longPress(a)}
              onMissing={onMissing}
            />
          ))}
          {canAdd && hiddenCount === 0 ? (
            <Pressable
              testID={TestIds.attachments.add}
              onPress={() => addMenu.current?.present()}
              disabled={picker.busy}
              style={{ width: size, height: size }}
              className="items-center justify-center gap-1 rounded-control border border-dashed border-input active:bg-accent"
              accessibilityRole="button"
              accessibilityLabel={AS.section.addLabel}
            >
              <Icon as={Plus} size="lg" className="text-primary" />
              <Text variant="subhead" className="text-primary">
                {AS.section.add}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {voices.visible.length > 0 ? (
        <View className="gap-2 pt-2">
          {voices.visible.map((a) => (
            <VoiceNoteRow
              key={a.id}
              attachment={a}
              title={
                a.uploaderId === viewerId
                  ? VS.mine
                  : fmt(VS.from, { name: directory.person(a.uploaderId).label })
              }
              state={states[attachments.indexOf(a)] ?? { kind: 'ready' }}
              localUri={outbox[a.id]?.fileUri ?? null}
              note={controller.notes[a.id] ?? null}
              onMore={() => controller.longPress(a)}
            />
          ))}
        </View>
      ) : null}
      {hiddenCount > 0 ? (
        <Pressable
          testID={TestIds.attachments.showAll}
          onPress={() => setExpanded(true)}
          className="min-h-12 justify-center"
          accessibilityRole="button"
        >
          <Text className="text-primary">{fmt(AS.section.showAll, { n: attachments.length })}</Text>
        </Pressable>
      ) : null}
      {anyWaiting(states) ? (
        <Text variant="footnote" className="pt-2 text-muted-foreground">
          {AS.tile.waiting}
        </Text>
      ) : null}
      {picker.preparing ? (
        <Text
          testID={TestIds.attachments.preparing}
          variant="footnote"
          className="pt-2 text-muted-foreground"
          accessibilityLiveRegion="polite"
        >
          {AS.preparing}
        </Text>
      ) : null}
      {picker.errors.length > 0 ? (
        <View testID={TestIds.attachments.error} className="pt-2" accessibilityLiveRegion="polite">
          {picker.errors.map((line) => (
            <Text key={line} variant="footnote" className="text-destructive">
              {line}
            </Text>
          ))}
        </View>
      ) : null}

      <OptionMenu
        ref={addMenu}
        title={AS.add.title}
        sections={[
          {
            options: [
              {
                key: 'camera',
                label: AS.add.takePhoto,
                icon: Camera,
                testID: TestIds.attachments.addCamera,
              },
              {
                key: 'photos',
                label: AS.add.choosePhotos,
                icon: Images,
                testID: TestIds.attachments.addPhotos,
              },
              {
                key: 'file',
                label: AS.add.chooseFile,
                icon: FileUp,
                testID: TestIds.attachments.addFile,
              },
              ...(voiceSupported()
                ? [
                    {
                      key: 'voice',
                      label: VS.record,
                      icon: Mic,
                      testID: TestIds.attachments.addVoice,
                    },
                  ]
                : []),
            ],
          },
        ]}
        onSelect={(key) => void add(key as AddSource)}
        onCancel={() => onAddingChange(false)}
      />
      {picker.element}
    </View>
  );
}
