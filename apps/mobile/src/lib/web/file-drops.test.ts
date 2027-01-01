import { JSDOM } from 'jsdom';

import { createFileDrops, hasText, readFiles, type FileDropTarget } from './file-drops';

// React Native's Jest setup doesn't run in Jest's own jsdom environment.
const { window } = new JSDOM() as unknown as { window: Window & typeof globalThis };
const { document } = window;
const fileDrops = createFileDrops(window);

const file = (name: string, type = 'image/png') => new File(['x'], name, { type });

/** What a browser hands over: jsdom has no DataTransfer. */
function transfer(files: File[], plain = '', folders: string[] = []) {
  return {
    types: files.length + folders.length ? ['Files'] : ['text/plain'],
    files,
    dropEffect: 'copy',
    items: [
      ...files.map((f) => ({
        kind: 'file',
        getAsFile: () => f,
        webkitGetAsEntry: () => ({ isDirectory: false, name: f.name }),
      })),
      ...folders.map((name) => ({
        kind: 'file',
        getAsFile: () => file(name, ''),
        webkitGetAsEntry: () => ({ isDirectory: true, name }),
      })),
    ],
    getData: (type: string) => (type === 'text/plain' ? plain : ''),
  } as unknown as DataTransfer;
}

function send(type: string, node: Element, data: DataTransfer | null = null, more = {}) {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  const key = type === 'paste' ? 'clipboardData' : 'dataTransfer';
  Object.assign(event, { [key]: data, ...more });
  node.dispatchEvent(event);
  return event;
}

describe('files dropped on or pasted into the page (KD-87)', () => {
  const at = (id: string) => document.getElementById(id)!;
  const onPage = jest.fn();
  const onComment = jest.fn();
  let remove: (() => void)[] = [];
  const target = (id: string, page: boolean, onFiles: jest.Mock): FileDropTarget => ({
    region: () => document.getElementById(id),
    page,
    onFiles,
  });

  beforeAll(() => {
    // jsdom has no layout; `hidden` stands for a screen under the current one.
    window.Element.prototype.getClientRects = function rects(this: Element) {
      return (this.closest('[hidden]') ? [] : [{}]) as unknown as DOMRectList;
    };
  });
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    document.body.innerHTML = `
      <div id="under" hidden></div>
      <div id="page"><input id="title"><p id="notes"></p></div>
      <div id="composer"><textarea id="field"></textarea></div>
      <input id="search"><button id="side"></button>`;
    remove = [
      fileDrops.add(target('page', true, onPage)),
      fileDrops.add(target('composer', false, onComment)),
      fileDrops.add(target('under', true, jest.fn())),
    ];
  });
  afterEach(() => {
    remove.forEach((fn) => fn());
    jest.runAllTimers();
    jest.useRealTimers();
  });

  it('gives dropped files to the place under the pointer', () => {
    const data = transfer([file('a.png')]);
    expect(send('dragover', at('notes'), data).defaultPrevented).toBe(true);
    expect(data.dropEffect).toBe('copy');
    expect(fileDrops.current().over?.page).toBe(true);
    send('dragover', at('field'), data);
    expect(fileDrops.current().over?.page).toBe(false);
    send('drop', at('field'), data);
    expect(onComment).toHaveBeenCalledWith({ files: data.files, folders: [], by: 'drop' });
    expect(onPage).not.toHaveBeenCalled();
    expect(fileDrops.current().dragging).toBe(false);
  });

  it('keeps the browser from opening a file dropped elsewhere', () => {
    const data = transfer([file('a.png')]);
    expect(send('dragover', at('side'), data).defaultPrevented).toBe(true);
    expect(data.dropEffect).toBe('none');
    expect(fileDrops.current()).toEqual({ dragging: true, over: null });
    expect(send('drop', at('side'), data).defaultPrevented).toBe(true);
    expect(onPage).not.toHaveBeenCalled();
  });

  it('leaves dragged text to the browser', () => {
    expect(send('dragover', at('field'), transfer([], 'text')).defaultPrevented).toBe(false);
    expect(send('drop', at('field'), transfer([], 'text')).defaultPrevented).toBe(false);
  });

  it('takes nothing under an open dialog, nor its own pictures', () => {
    const data = transfer([file('a.png')]);
    document.body.insertAdjacentHTML('beforeend', '<div id="dialog" role="dialog"></div>');
    expect(send('drop', at('notes'), data).defaultPrevented).toBe(true);
    send('paste', document.body, data);
    at('dialog').remove();
    send('dragstart', at('notes'));
    send('dragover', at('notes'), data);
    expect(fileDrops.current().dragging).toBe(false);
    send('drop', at('notes'), data);
    expect(onPage).not.toHaveBeenCalled();
    // The picture was gone before `dragend`: the next move of the mouse ends it.
    send('mousemove', at('notes'));
    send('drop', at('notes'), data);
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it('ends when the drag leaves the window or is lost', () => {
    const data = transfer([file('a.png')]);
    send('dragover', at('notes'), data);
    send('dragleave', at('notes'), data, { relatedTarget: null });
    jest.advanceTimersByTime(200);
    expect(fileDrops.current().dragging).toBe(false);
    send('dragover', at('notes'), data);
    jest.advanceTimersByTime(2000);
    expect(fileDrops.current().dragging).toBe(false);
  });

  it('pastes files where the focus is, or into the page', () => {
    const data = transfer([file('image.png')]);
    send('paste', at('field'), data);
    expect(onComment).toHaveBeenCalledTimes(1);
    send('paste', at('title'), data);
    send('paste', document.body, data);
    send('paste', at('side'), data);
    expect(onPage).toHaveBeenCalledTimes(3);
    // Another text box keeps its paste.
    expect(send('paste', at('search'), data).defaultPrevented).toBe(false);
    expect(onPage).toHaveBeenCalledTimes(3);
  });

  it('leaves text, also with a picture of it, to the browser', () => {
    for (const data of [transfer([], 'hello'), transfer([file('image.png')], 'A\tB')])
      for (const id of ['field', 'title', 'notes'])
        expect(send('paste', at(id), data).defaultPrevented).toBe(false);
    expect(onPage).not.toHaveBeenCalled();
    expect(onComment).not.toHaveBeenCalled();
  });

  it('tells folders from files, and file names from text', () => {
    expect(readFiles(transfer([file('a.pdf')], '', ['Holiday']))).toEqual({
      files: [expect.objectContaining({ name: 'a.pdf' })],
      folders: ['Holiday'],
    });
    const two = [file('a.pdf'), file('b.png')];
    expect(hasText(transfer(two, 'a.pdf\rb.png'), two)).toBe(false);
    expect(hasText(transfer(two, 'a.pdf and more'), two)).toBe(true);
    expect(hasText(transfer([], 'a.pdf'), [])).toBe(true);
  });
});
