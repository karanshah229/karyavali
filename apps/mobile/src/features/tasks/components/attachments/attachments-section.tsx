import { Camera, FileUp, Images, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { addAttachment } from '@/data/attachments';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { AttachmentTile } from './attachment-tile';
import { useAttachmentPicker } from './use-attachment-picker';
import { AS } from '../../attachment-strings';
import { anyWaiting, gridSlice, tileSize, tileState } from '../../domain/attachments';
import { OptionMenu, type MenuHandle } from '../option-menu';

import type { AttachmentsController } from './use-attachments-controller';
import type { PickSource } from '../../data/attachment-files';

const GAP = 8;

type Props = {
  task: TaskDoc;
  controller: AttachmentsController;
  /** Owners and Members on a live task: the Add tile (12.1). */
  canAdd: boolean;
  /** "Add details" → "Attachment" bumps this: the section shows and its Add menu opens. */
  addRequest: number;
};

/**
 * T3 Attachments section (ux-spec 12.4.5): "ATTACHMENTS · {n}", a 3-column grid of square tiles
 * (first 6, then "Show all ({n})"), an Add tile with "Take photo" · "Choose photos" ·
 * "Choose file", upload states on tiles and the inline error lines under the grid.
 * Shown once any attachment exists or after "Add details" → "Attachment".
 */
export function AttachmentsSection({ task, controller, canAdd, addRequest }: Props) {
  const [width, setWidth] = React.useState(0);
  const [expanded, setExpanded] = React.useState(false);
  const [missing, setMissing] = React.useState<Record<string, boolean>>({});
  const addMenu = React.useRef<MenuHandle>(null);
  const picker = useAttachmentPicker();
  const lastRequest = React.useRef(addRequest);

  React.useEffect(() => {
    if (addRequest === lastRequest.current) return;
    lastRequest.current = addRequest;
    if (canAdd) addMenu.current?.present();
  }, [addRequest, canAdd]);

  const onMissing = React.useCallback(
    (id: string, value: boolean) =>
      setMissing((m) => (!!m[id] === value ? m : { ...m, [id]: value })),
    [],
  );

  const { attachments, outbox, online } = controller;
  if (attachments.length === 0 && addRequest === 0 && picker.errors.length === 0) return null;

  const size = tileSize(width, GAP);
  const { visible, hiddenCount } = gridSlice(attachments, expanded);
  const states = attachments.map((a) =>
    tileState({ outbox: outbox[a.id], online, remoteMissing: missing[a.id] }),
  );

  const add = async (source: PickSource) => {
    const files = await picker.pick(source);
    for (const file of files) addAttachment(task, file);
  };

  return (
    <View className="mt-6" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Text testID={TestIds.attachments.header} variant="section" role="heading" className="pb-2">
        {attachments.length > 0
          ? fmt(AS.section.headerCount, { n: attachments.length })
          : AS.section.header}
      </Text>
      {width > 0 ? (
        <View className="flex-row flex-wrap" style={{ gap: GAP }}>
          {visible.map((a) => (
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
              className="items-center justify-center gap-1 rounded-[10px] border border-dashed border-input active:bg-accent"
              accessibilityRole="button"
              accessibilityLabel={AS.section.addLabel}
            >
              <Icon as={Plus} size={24} className="text-primary" />
              <Text variant="subhead" className="text-primary">
                {AS.section.add}
              </Text>
            </Pressable>
          ) : null}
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
            ],
          },
        ]}
        onSelect={(key) => void add(key as PickSource)}
      />
      {picker.element}
    </View>
  );
}
