import {
  Image as ImageIcon,
  Share2,
  Trash2,
  ExternalLink,
  RotateCcw,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform } from 'react-native';

import { canDeleteAttachment, isImageMime } from '@karyavali/shared';

import { ConfirmDialog, useConfirm } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { outboxForTask, useAttachmentOutbox } from '@/data/attachment-outbox';
import { storageUrl } from '@/data/attachment-urls';
import {
  cancelUpload,
  deleteAttachment,
  retryUpload,
  setTaskCover,
  startAttachmentOutbox,
  useAttachments,
  type AttachmentDoc,
} from '@/data/attachments';
import type { TaskDoc } from '@/data/types';
import { stopPlayback } from '@/features/voice';
import { useIsOnline } from '@/hooks/use-network';
import { fmt } from '@/i18n';

import { AttachmentViewer, VIEWER_TOASTER } from './attachment-viewer';
import { AS } from '../../attachment-strings';
import { openFile, saveImage, shareFile } from '../../data/attachment-files';
import { playsInPlace } from '../../domain/voice-notes';
import { OptionMenu, type MenuHandle, type MenuOption } from '../option-menu';

import type { TaskAttachmentsValue } from './attachments-context';
import type { TaskRights } from '../../domain/access';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

type MenuTarget = { attachment: AttachmentDoc; kind: 'full' | 'uploading' | 'failed' };

/**
 * State and actions behind T3 attachments (12.4.5, 12.9): the live list, the outbox, the
 * long-press menu, delete confirmation, opening files, and the T14 viewer. The task screen
 * renders `elements` once and passes the rest to the grid, the cover and the comment rows.
 */
export function useAttachmentsController({
  task,
  rights,
  viewerId,
  directory,
  onShowComment,
}: {
  task: TaskDoc;
  rights: TaskRights;
  viewerId: string | null;
  directory: PeopleDirectory;
  onShowComment?(commentId: string): void;
}) {
  const list = useAttachments(task.projectId, task.id);
  const attachments = list.data;
  const allOutbox = useAttachmentOutbox((s) => s.entries);
  const online = useIsOnline();
  const menu = React.useRef<MenuHandle>(null);
  const [target, setTarget] = React.useState<MenuTarget | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<AttachmentDoc | null>(null);
  const { confirm, element: confirmElement } = useConfirm();
  const [viewerId_, setViewer] = React.useState<string | null>(null);
  const [opening, setOpening] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState<Record<string, string>>({});

  React.useEffect(() => startAttachmentOutbox(), []);
  // A voice note of this task doesn't play on without its task (KD-87).
  React.useEffect(() => () => stopPlayback(), []);

  const outbox = React.useMemo(() => {
    const out: Record<string, (typeof allOutbox)[string]> = {};
    for (const e of outboxForTask(allOutbox, task.id)) out[e.id] = e;
    return out;
  }, [allOutbox, task.id]);

  const coverId = task.coverAttachmentId ?? null;

  const setNote = (id: string, note: string | null) =>
    setNotes((n) => {
      const next = { ...n };
      if (note) next[id] = note;
      else delete next[id];
      return next;
    });

  /** Downloads and opens a file; `toasterId` when the T14 viewer covers the app's Toaster. */
  const openAttachmentFile = React.useCallback(
    async (a: AttachmentDoc, toasterId?: string) => {
      setOpening(a.id);
      setNote(a.id, null);
      let url: string | null = null;
      try {
        url = online ? await storageUrl(a.storagePath) : null;
      } catch {
        url = null;
      }
      const result = await openFile(a, url, online);
      setOpening(null);
      if (result === 'offline') setNote(a.id, AS.tile.offlineFile);
      else if (result === 'no_app' || result === 'failed') {
        toast(AS.tile.noApp, {
          action: { label: AS.menu.share, onClick: () => url && void shareFile(a, url) },
          ...(toasterId ? { toasterId } : {}),
        });
      }
    },
    [online],
  );

  /**
   * T14 at this attachment, whatever its type (KD-33): the viewer is a slideshow of all of them;
   * a file shows as a card whose "Open" downloads and opens it.
   */
  const open = React.useCallback((a: AttachmentDoc) => setViewer(a.id), []);

  const press = (a: AttachmentDoc) => {
    const entry = outbox[a.id];
    if (entry) {
      setTarget({ attachment: a, kind: entry.state === 'failed' ? 'failed' : 'uploading' });
      menu.current?.present();
      return;
    }
    open(a);
  };

  const longPress = (a: AttachmentDoc) => {
    const entry = outbox[a.id];
    setTarget({
      attachment: a,
      kind: entry ? (entry.state === 'failed' ? 'failed' : 'uploading') : 'full',
    });
    menu.current?.present();
  };

  const canDelete = (a: AttachmentDoc) =>
    !!viewerId && canDeleteAttachment(a, viewerId, rights.role);

  const share = async (a: AttachmentDoc) => {
    try {
      await shareFile(a, await storageUrl(a.storagePath));
    } catch {
      setNote(a.id, AS.tile.offlineFile);
    }
  };

  const toggleCover = (a: AttachmentDoc) => setTaskCover(task, coverId === a.id ? null : a);

  const menuOptions: MenuOption[] = !target
    ? []
    : target.kind === 'uploading'
      ? [{ key: 'cancel', label: AS.menu.cancelUpload, icon: X, destructive: true }]
      : target.kind === 'failed'
        ? [
            { key: 'retry', label: AS.menu.tryAgain, icon: RotateCcw },
            { key: 'remove', label: AS.menu.remove, icon: Trash2, destructive: true },
          ]
        : [
            ...(playsInPlace(target.attachment)
              ? []
              : [{ key: 'open', label: AS.menu.open, icon: ExternalLink }]),
            { key: 'share', label: AS.menu.share, icon: Share2 },
            ...(rights.full && isImageMime(target.attachment.mime) && target.attachment.thumbPath
              ? [
                  {
                    key: 'cover',
                    label:
                      coverId === target.attachment.id ? AS.menu.removeCover : AS.menu.setCover,
                    icon: ImageIcon,
                    testID: TestIds.attachments.setCover,
                  },
                ]
              : []),
            ...(canDelete(target.attachment)
              ? [
                  {
                    key: 'delete',
                    label: AS.menu.delete,
                    icon: Trash2,
                    destructive: true,
                    testID: TestIds.attachments.delete,
                  },
                ]
              : []),
          ];

  const onMenu = (key: string) => {
    const a = target?.attachment;
    if (!a) return;
    if (key === 'cancel') cancelUpload(task, a.id);
    else if (key === 'retry') retryUpload(a.id);
    else if (key === 'remove')
      confirm({
        title: fmt(AS.removeDialog.title, { name: a.name }),
        description: AS.removeDialog.body,
        confirmLabel: AS.removeDialog.confirm,
        cancelLabel: AS.deleteDialog.cancel,
        confirmTestID: TestIds.attachments.removeConfirm,
        onConfirm: () => deleteAttachment(task, a),
      });
    else if (key === 'open') open(a);
    else if (key === 'share') void share(a);
    else if (key === 'cover') toggleCover(a);
    else if (key === 'delete') setConfirmDelete(a);
  };

  // The viewer moves on when the one on screen is deleted, and closes itself after the last.
  const viewerOpen = viewerId_ != null;
  const shown = attachments.filter((a) => !playsInPlace(a));

  const context: TaskAttachmentsValue = React.useMemo(
    () => ({
      attachments,
      outbox,
      openViewer: (id: string) => setViewer(id),
      openFile: (a: AttachmentDoc) => open(a),
    }),
    [attachments, outbox, open],
  );

  const elements = (
    <>
      <OptionMenu
        ref={menu}
        title={target?.attachment.name ?? AS.section.header}
        sections={[{ options: menuOptions }]}
        testID={TestIds.attachments.menu}
        onSelect={onMenu}
      />
      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={fmt(AS.deleteDialog.title, { name: confirmDelete?.name ?? '' })}
        description={AS.deleteDialog.body}
        confirmLabel={AS.deleteDialog.confirm}
        cancelLabel={AS.deleteDialog.cancel}
        destructive
        confirmTestID={TestIds.attachments.deleteConfirm}
        onConfirm={() => {
          if (confirmDelete) deleteAttachment(task, confirmDelete);
          setConfirmDelete(null);
        }}
      />
      {confirmElement}
      {viewerOpen ? (
        <AttachmentViewer
          items={shown}
          startId={viewerId_ as string}
          coverId={coverId}
          outbox={outbox}
          directory={directory}
          viewerId={viewerId}
          canSetCover={rights.full}
          canDelete={canDelete}
          saveLabel={Platform.OS === 'ios' ? AS.viewer.saveIos : AS.viewer.saveAndroid}
          online={online}
          opening={opening}
          notes={notes}
          onClose={() => setViewer(null)}
          onOpenFile={(a) => void openAttachmentFile(a, VIEWER_TOASTER)}
          onShare={(a) => void share(a)}
          onSave={async (a) => {
            try {
              return await saveImage(a, await storageUrl(a.storagePath));
            } catch {
              return 'failed';
            }
          }}
          onToggleCover={toggleCover}
          onDelete={(a) => deleteAttachment(task, a)}
          onShowComment={(commentId) => {
            setViewer(null);
            onShowComment?.(commentId);
          }}
        />
      ) : null}
    </>
  );

  return {
    attachments,
    loading: list.loading,
    outbox,
    online,
    coverId,
    notes,
    opening,
    press,
    longPress,
    openViewer: (id: string) => setViewer(id),
    context,
    elements,
  };
}

export type AttachmentsController = ReturnType<typeof useAttachmentsController>;
