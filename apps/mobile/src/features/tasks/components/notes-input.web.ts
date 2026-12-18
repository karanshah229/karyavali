import * as React from 'react';

import { htmlToMarkdown } from '../domain/html-to-markdown';
import { diffText, type Selection } from '../domain/markdown';
import { fitPaste, pasteKind, pastedFileName, roomFor } from '../domain/notes-paste';

import type { InputRef, NotesInput, NotesInputOptions } from './notes-input';
import type { PickedFile } from '../domain/attachments';

export type { NotesInput, NotesInputOptions };

/**
 * Browser side of the notes box (KD-8, KD-11):
 * - paste: images (with no text next to them) become attachments; formatted HTML becomes markdown;
 *   other pastes are the browser's own;
 * - Ctrl+Enter / Cmd+Enter: Done;
 * - height: grows with the text (taller on wide windows), then scrolls;
 * - undo: every change the editor makes goes through the browser's editing commands, so Ctrl+Z /
 *   Cmd+Z, the Edit menu and the right-click menu undo it like typing.
 */
const node = (input: InputRef) => input.current as unknown as HTMLTextAreaElement | null;

/** Wide windows: the box starts about 8 lines tall and grows to 60 % of the window. */
const WIDE_MIN = 216;
const WIDE_MAX_SHARE = 0.6;
/** Narrow windows: as on phones (min-h-24, then up to `maxHeight`). */
const NARROW_MIN = 96;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight)
      return p;
  }
  return null;
}

async function toPicked(file: File, index: number, at: Date): Promise<PickedFile> {
  let width: number | null = null;
  let height: number | null = null;
  if (file.type.startsWith('image/')) {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      bitmap.close();
    } catch {
      // Size unknown: the image is still re-encoded, only not shrunk first.
    }
  }
  return {
    uri: URL.createObjectURL(file),
    name: pastedFileName(file.name, file.type, at, index),
    mime: file.type || null,
    size: file.size,
    width,
    height,
  };
}

function clipboardFiles(data: DataTransfer): File[] {
  const files: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return files.length > 0 ? files : Array.from(data.files ?? []);
}

export function useNotesInput({
  input,
  editing,
  text,
  maxHeight,
  wide,
  maxLength,
  onPasteFiles,
  onDone,
}: NotesInputOptions): NotesInput {
  const latest = React.useRef({ onPasteFiles, onDone, maxLength });
  React.useLayoutEffect(() => {
    latest.current = { onPasteFiles, onDone, maxLength };
  });

  React.useEffect(() => {
    const el = node(input);
    if (!editing || !el?.addEventListener) return;
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data) return;
      const files = latest.current.onPasteFiles ? clipboardFiles(data) : [];
      const plain = data.getData('text/plain');
      const html = files.length > 0 && !plain.trim() ? '' : data.getData('text/html');
      const markdown = html ? htmlToMarkdown(html) : null;
      const kind = pasteKind({ files: files.length, plain, markdown });
      if (kind === 'default') return;
      event.preventDefault();
      if (kind === 'files') {
        const at = new Date();
        void Promise.all(files.map((f, i) => toPicked(f, i, at))).then((picked) =>
          latest.current.onPasteFiles?.(picked),
        );
        return;
      }
      const room = roomFor(
        el.value.length,
        el.selectionEnd - el.selectionStart,
        latest.current.maxLength,
      );
      const fitted = fitPaste(
        markdown as string,
        el.value.slice(0, el.selectionStart),
        el.value.slice(el.selectionEnd),
      );
      const insert = fitted.slice(0, room);
      // An editing command, so the paste is one step of the browser's undo.
      if (!document.execCommand('insertText', false, insert)) {
        el.setRangeText(insert, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault();
        latest.current.onDone();
      }
    };
    el.addEventListener('paste', onPaste);
    el.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('paste', onPaste);
      el.removeEventListener('keydown', onKeyDown);
    };
  }, [editing, input]);

  // Grows with the text: measured with height "auto", then set, keeping the page where it was.
  const [windowHeight, setWindowHeight] = React.useState(() =>
    typeof window === 'undefined' ? 800 : window.innerHeight,
  );
  React.useEffect(() => {
    const onResize = () => setWindowHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const min = wide ? WIDE_MIN : NARROW_MIN;
  const max = wide ? Math.max(WIDE_MIN, Math.round(windowHeight * WIDE_MAX_SHARE)) : maxHeight;
  React.useLayoutEffect(() => {
    const el = node(input);
    if (!editing || !el?.style) return;
    const parent = scrollParent(el);
    const top = parent?.scrollTop ?? 0;
    el.style.height = 'auto';
    const content = el.scrollHeight;
    el.style.height = `${Math.min(max, Math.max(min, content))}px`;
    el.style.overflowY = content > max ? 'auto' : 'hidden';
    if (parent && parent.scrollTop !== top) parent.scrollTop = top;
  }, [editing, input, text, min, max]);

  return {
    style: { minHeight: min, maxHeight: max },
    canPasteImage: false,
    pasteImage: () => Promise.resolve(),
  };
}

/**
 * Replaces the box's text with `next` through the browser's editing command, so Ctrl+Z / Cmd+Z
 * undoes a toolbar change like typing (setting the value from script is not undoable). If the
 * browser refuses the command, the value is set directly (that change alone can't be undone).
 * The box's input event then updates React's copy of the text. Always true in browsers.
 */
export function replaceText(
  input: InputRef,
  before: string,
  next: string,
  selection: Selection,
): boolean {
  const el = node(input);
  if (!el) return false;
  el.focus();
  if (el.value === before && typeof document.execCommand === 'function') {
    const { start, end, insert } = diffText(before, next);
    el.setSelectionRange(start, end);
    const done =
      insert === ''
        ? start === end || document.execCommand('delete')
        : document.execCommand('insertText', false, insert);
    if (done) {
      el.setSelectionRange(selection.start, selection.end);
      return true;
    }
  }
  // The element's own setter, so React's change tracking sees the new value.
  const setter =
    typeof HTMLTextAreaElement === 'undefined'
      ? undefined
      : Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (setter) setter.call(el, next);
  else el.value = next;
  el.setSelectionRange(selection.start, selection.end);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** The selection the toolbar acts on, read from the text box (moving the caret sends no event). */
export function currentSelection(input: InputRef, known: Selection): Selection {
  const el = node(input);
  return el && typeof el.selectionStart === 'number'
    ? { start: el.selectionStart, end: el.selectionEnd }
    : known;
}

/**
 * Browsers keep the text and selection in the text box itself (KD-11). React re-writes a
 * controlled textarea's default value on every key press, which ends the browser's typing step:
 * Ctrl+Z then removed one letter at a time. The editor follows the box through its input events.
 */
export const CONTROLLED = false;
