/**
 * Files dragged over the page or pasted into it (KD-87). Places that take files register here; a file
 * let go anywhere else does nothing, where the browser would open it and leave the app.
 */
export type Received = {
  files: File[];
  /** Names of dropped folders: browsers hand them over like files, but they can't be read. */
  folders: string[];
  by: 'drop' | 'paste';
};

export type FileDropTarget = {
  /** The part of the page that takes the files. Null: not on the page. */
  region(): Element | null;
  /** Also takes what is pasted while no text box has the focus. */
  page: boolean;
  onFiles(received: Received): void;
};

export type FileDrag = { dragging: boolean; over: FileDropTarget | null };

const IDLE: FileDrag = { dragging: false, over: null };
const DIALOG = '[role=dialog], [role=alertdialog], dialog[open]';
const TEXT_BOX = 'input, textarea, select, [contenteditable=""], [contenteditable=true]';
/** Without a sign of the drag for this long it has ended (browsers send one every 350 ms or less). */
const LOST_MS = 1500;
/** After the pointer left the window; a drag that only moved on cancels it. */
const LEFT_MS = 100;

const shown = (element: Element | null): element is Element =>
  !!element && element.getClientRects().length > 0;

export function createFileDrops(window: Window) {
  const { document } = window;
  const targets = new Set<FileDropTarget>();
  const listeners = new Set<() => void>();
  let drag = IDLE;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Something of this page is dragged, such as a picture in it: nothing to add. */
  let own = false;

  const set = (next: FileDrag) => {
    if (next.dragging === drag.dragging && next.over === drag.over) return;
    drag = next;
    listeners.forEach((listener) => listener());
  };
  const endIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => set(IDLE), ms);
  };
  /** A sheet, menu or the photo preview is open: what is under it takes nothing. */
  const covered = () => [...document.querySelectorAll(DIALOG)].some(shown);
  // Screens under the current one stay in the page, hidden.
  const live = () => [...targets].filter((target) => shown(target.region()));
  const at = (node: EventTarget | null) =>
    live().find((target) => target.region()?.contains(node as Node | null)) ?? null;

  const onDrag = (event: DragEvent) => {
    const data = event.dataTransfer;
    if (!data?.types.includes('Files')) return;
    event.preventDefault();
    const dragging = !own && !covered();
    const over = dragging ? at(event.target) : null;
    data.dropEffect = over ? 'copy' : 'none';
    set(dragging ? { dragging, over } : IDLE);
    endIn(LOST_MS);
  };
  const onDrop = (event: DragEvent) => {
    const data = event.dataTransfer;
    if (!data?.types.includes('Files')) return;
    event.preventDefault();
    const target = own || covered() ? null : at(event.target);
    clearTimeout(timer);
    set(IDLE);
    if (target) target.onFiles({ ...readFiles(data), by: 'drop' });
  };
  const onPaste = (event: ClipboardEvent) => {
    const data = event.clipboardData;
    if (!data || event.defaultPrevented || covered()) return;
    const { target: node } = event;
    const typing = !!(node as Element | null)?.closest?.(TEXT_BOX);
    const target =
      at(node) ??
      (typing
        ? null
        : live()
            .filter(({ page }) => page)
            .at(-1));
    if (!target) return;
    const received = readFiles(data);
    if (received.files.length === 0 || hasText(data, received.files)) return;
    event.preventDefault();
    target.onFiles({ ...received, by: 'paste' });
  };

  window.addEventListener('dragenter', onDrag);
  window.addEventListener('dragover', onDrag);
  window.addEventListener('drop', onDrop);
  window.addEventListener('dragleave', (event) => {
    if (drag.dragging && !event.relatedTarget) endIn(LEFT_MS);
  });
  window.addEventListener('dragstart', () => {
    own = true;
    // The mouse moves again only after the drag; `dragend` is lost when its element is gone.
    const end = () => (own = false);
    window.addEventListener('dragend', end, { once: true });
    window.addEventListener('mousemove', end, { once: true });
  });
  document.addEventListener('paste', onPaste);

  return {
    add(target: FileDropTarget): () => void {
      targets.add(target);
      return () => {
        targets.delete(target);
        if (drag.over === target) set({ ...drag, over: null });
      };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current: () => drag,
  };
}

/** The files of a paste or a drop. Only while its event runs: the browser empties it afterwards. */
export function readFiles(data: DataTransfer): Pick<Received, 'files' | 'folders'> {
  const files: File[] = [];
  const folders: string[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry?.();
    const file = item.getAsFile();
    if (entry?.isDirectory) folders.push(entry.name);
    else if (file) files.push(file);
  }
  if (files.length + folders.length === 0) files.push(...Array.from(data.files ?? []));
  return { files, folders };
}

/**
 * Word, Excel and some web pages put a picture of the copied text next to the text: that is a paste
 * of text. A Mac puts only the names of copied files there, which is not.
 */
export function hasText(data: DataTransfer, files: readonly File[]): boolean {
  const plain = data.getData('text/plain').trim();
  if (!plain) return false;
  const names = new Set(files.map(({ name }) => name));
  return !plain.split(/[\r\n]+/).every((line) => names.has(line.trim()));
}

let installed: ReturnType<typeof createFileDrops> | null = null;

/** The app's own, started once. */
export function installFileDrops() {
  return (installed ??= createFileDrops(window));
}
