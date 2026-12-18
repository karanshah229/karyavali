import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as React from 'react';
import { AppState, type TextInput } from 'react-native';

import { pastedFileName } from '../domain/notes-paste';

import type { PickedFile } from '../domain/attachments';
import type { Selection } from '../domain/markdown';

/**
 * Phone side of the notes box (KD-8, KD-11). React Native's text box gives JavaScript no paste
 * event and no keyboard image insertion (Gboard's "commitContent"), so an image on the clipboard is
 * offered as a "Paste image" button in the formatting bar instead. Rich text from other apps pastes
 * as the system's plain text. The browser version is notes-input.web.ts.
 */
/** The notes text box (a textarea element in browsers). */
export type InputRef = React.RefObject<React.ComponentRef<typeof TextInput> | null>;

export type NotesInputOptions = {
  input: InputRef;
  editing: boolean;
  text: string;
  /** Tallest the box gets before it scrolls (6 lines on phones). */
  maxHeight: number;
  wide: boolean;
  maxLength: number;
  /** Absent when this person can't add attachments here (a new task not yet written). */
  onPasteFiles?: (files: PickedFile[]) => void;
  onDone(): void;
};

export type NotesInput = {
  /** Style for the text box. */
  style: { maxHeight?: number; minHeight?: number };
  /** Phones: an image is on the clipboard, so the bar shows "Paste image". */
  canPasteImage: boolean;
  pasteImage(): Promise<void>;
};

export function useNotesInput({ editing, maxHeight, onPasteFiles }: NotesInputOptions): NotesInput {
  const [hasImage, setHasImage] = React.useState(false);
  const enabled = editing && !!onPasteFiles;

  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    // Asking whether there is an image reads no content: no "pasted from your clipboard" notice.
    const check = () =>
      void Clipboard.hasImageAsync()
        .then((has) => alive && setHasImage(has))
        .catch(() => alive && setHasImage(false));
    check();
    const app = AppState.addEventListener('change', (state) => state === 'active' && check());
    const clip = Clipboard.addClipboardListener(check);
    return () => {
      alive = false;
      app.remove();
      Clipboard.removeClipboardListener(clip);
    };
  }, [enabled]);

  const pasteImage = React.useCallback(async () => {
    if (!onPasteFiles) return;
    const image = await Clipboard.getImageAsync({ format: 'png' }).catch(() => null);
    if (!image?.data) {
      setHasImage(false);
      return;
    }
    const name = pastedFileName('', 'image/png', new Date());
    const file = new File(Paths.cache, `${Date.now()}-${name}`);
    file.writeSync(image.data.replace(/^data:[^,]*,/, ''), { encoding: 'base64' });
    onPasteFiles([
      {
        uri: file.uri,
        name,
        mime: 'image/png',
        size: file.size ?? null,
        width: image.size.width || null,
        height: image.size.height || null,
      },
    ]);
  }, [onPasteFiles]);

  return { style: { maxHeight }, canPasteImage: enabled && hasImage, pasteImage };
}

/**
 * Replaces the box's text with `next` in a way the platform's own undo includes. Phones have no
 * such way: the caller sets the text and selection in React state (returns false).
 */
export function replaceText(
  _input: InputRef,
  _before: string,
  _next: string,
  _selection: Selection,
): boolean {
  return false;
}

/** The selection the toolbar acts on: phones report it in `onSelectionChange`. */
export function currentSelection(_input: InputRef, known: Selection): Selection {
  return known;
}

/** Phones: the text box shows React's `value` and `selection`; browsers keep their own. */
export const CONTROLLED = true;
