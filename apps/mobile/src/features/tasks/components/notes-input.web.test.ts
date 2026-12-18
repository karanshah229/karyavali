/**
 * KD-11 undo in browsers: the toolbar's changes go through the browser's editing command (which
 * the browser's own Ctrl+Z / Cmd+Z undoes) instead of setting the value from script.
 * A small stand-in for the textarea and `document.execCommand`.
 */
import { currentSelection, replaceText } from './notes-input.web';
import { applyFormat } from '../domain/markdown';

class FakeTextarea {
  value: string;
  selectionStart = 0;
  selectionEnd = 0;
  history: string[] = [];
  constructor(value: string) {
    this.value = value;
  }
  focus() {}
  setSelectionRange(start: number, end: number) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
  /** What the browser does for insertText / delete: one undoable step. */
  edit(insert: string) {
    this.history.push(this.value);
    this.value =
      this.value.slice(0, this.selectionStart) + insert + this.value.slice(this.selectionEnd);
    this.selectionStart = this.selectionEnd = this.selectionStart + insert.length;
  }
  events: string[] = [];
  dispatchEvent(event: Event) {
    this.events.push(event.type);
    return true;
  }
  undo() {
    this.value = this.history.pop() ?? this.value;
  }
}

let el: FakeTextarea;
const ref = () => ({ current: el }) as never;

beforeEach(() => {
  (globalThis as { document?: unknown }).document = {
    execCommand: jest.fn((command: string, _ui: boolean, value?: string) => {
      if (command === 'insertText') el.edit(value ?? '');
      else if (command === 'delete') el.edit('');
      else return false;
      return true;
    }),
  };
});
afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

describe('replaceText', () => {
  it('applies Bold as one editing step that undo reverses', () => {
    el = new FakeTextarea('buy milk');
    const r = applyFormat(el.value, { start: 4, end: 8 }, 'bold');
    expect(replaceText(ref(), 'buy milk', r.text, r.selection)).toBe(true);
    expect(el.value).toBe('buy **milk**');
    expect([el.selectionStart, el.selectionEnd]).toEqual([6, 10]);
    el.undo();
    expect(el.value).toBe('buy milk');
  });

  it('removes a heading with the delete command', () => {
    el = new FakeTextarea('## Plan');
    expect(replaceText(ref(), '## Plan', 'Plan', { start: 0, end: 0 })).toBe(true);
    expect(el.value).toBe('Plan');
    el.undo();
    expect(el.value).toBe('## Plan');
  });

  it('sets the value and sends an input event when the browser refuses the command', () => {
    el = new FakeTextarea('typed more');
    (document.execCommand as jest.Mock).mockReturnValueOnce(false);
    expect(replaceText(ref(), 'typed more', '- typed more', { start: 2, end: 2 })).toBe(true);
    expect(el.value).toBe('- typed more');
    expect(el.events).toEqual(['input']);
    expect(el.history).toEqual([]);
  });

  it('reads the selection from the box', () => {
    el = new FakeTextarea('abc');
    el.setSelectionRange(1, 2);
    expect(currentSelection(ref(), { start: 0, end: 0 })).toEqual({ start: 1, end: 2 });
  });
});
