import { renderHook } from '@testing-library/react-native';

import { enterKeyAction, type EnterKeyEvent } from './enter-key';
import { shortcutHint as nativeHint, useSubmitKeys as useNativeKeys } from './submit-keys';

// The browser version, beside the phone one (an import would resolve to the phone file).
const { shortcutHint, shortcutLabel, useSubmitKeys } =
  jest.requireActual<typeof import('./submit-keys.web')>('./submit-keys.web');

const enter = (mods: Partial<EnterKeyEvent> = {}): EnterKeyEvent => ({ key: 'Enter', ...mods });

describe('enterKeyAction (KD-3)', () => {
  const desk = { mouse: true };

  it('Ctrl+Enter and Cmd+Enter always submit, in every kind of box and without a mouse', async () => {
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { ctrlKey: true, shiftKey: true }])
      for (const opts of [
        { ...desk, enter: 'submit' as const },
        { ...desk, enter: 'newline' as const },
        { mouse: false, newLines: false },
      ])
        expect(enterKeyAction(enter(mods), opts)).toBe('submit');
  });

  it('Shift+Enter is a new line, or nothing in a box without new lines', async () => {
    expect(enterKeyAction(enter({ shiftKey: true }), desk)).toBe('default');
    expect(enterKeyAction(enter({ shiftKey: true }), { ...desk, enter: 'newline' })).toBe(
      'default',
    );
    expect(enterKeyAction(enter({ shiftKey: true }), { ...desk, newLines: false })).toBe('block');
  });

  it('plain Enter submits single-purpose boxes and is a new line in long-form ones', async () => {
    expect(enterKeyAction(enter(), desk)).toBe('submit');
    expect(enterKeyAction(enter(), { ...desk, enter: 'newline' })).toBe('default');
  });

  it('without a mouse (a phone browser), plain Enter keeps the browser behaviour', async () => {
    expect(enterKeyAction(enter(), { mouse: false })).toBe('default');
    expect(enterKeyAction(enter(), { mouse: false, enter: 'newline' })).toBe('default');
  });

  it('leaves other keys, Alt+Enter and input-method composition alone', async () => {
    expect(enterKeyAction({ key: 'a', ctrlKey: true }, desk)).toBe('default');
    expect(enterKeyAction(enter({ altKey: true }), desk)).toBe('default');
    expect(enterKeyAction(enter({ isComposing: true }), desk)).toBe('default');
    expect(enterKeyAction(enter({ keyCode: 229, ctrlKey: true }), desk)).toBe('default');
  });
});

describe('useSubmitKeys on the web', () => {
  let fine = true;
  const original = (globalThis as { matchMedia?: unknown }).matchMedia;
  beforeAll(() => {
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: fine });
  });
  afterAll(() => {
    (globalThis as { matchMedia?: unknown }).matchMedia = original;
  });
  beforeEach(() => {
    fine = true;
  });

  type Handler = { onKeyPress(e: unknown): void };
  const keysFor = async (options: Parameters<typeof useSubmitKeys>[0]) =>
    (await renderHook(() => useSubmitKeys(options))).result.current as Handler;
  const press = (keys: Handler, mods: Partial<EnterKeyEvent> = {}, key = 'Enter') => {
    const event = {
      key,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...mods,
      nativeEvent: { isComposing: false, keyCode: 13 },
      target: { blur: jest.fn() },
      preventDefault: jest.fn(),
    };
    keys.onKeyPress(event);
    return event;
  };

  it('Ctrl+Enter runs the primary action instead of the browser default', async () => {
    const onSubmit = jest.fn();
    const e = press(await keysFor({ onSubmit, enter: 'newline' }), { ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledWith('shortcut');
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('plain Enter submits a single-purpose box and says it was Enter', async () => {
    const onSubmit = jest.fn();
    press(await keysFor({ onSubmit }));
    expect(onSubmit).toHaveBeenCalledWith('enter');
  });

  it('Shift+Enter leaves the new line to the browser', async () => {
    const onSubmit = jest.fn();
    const e = press(await keysFor({ onSubmit }), { shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('Shift+Enter is swallowed in a title', async () => {
    const e = press(await keysFor({ newLines: false }), { shiftKey: true });
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.target.blur).not.toHaveBeenCalled();
  });

  it('without an action, the keys end editing', async () => {
    const e = press(await keysFor({}), { metaKey: true });
    expect(e.target.blur).toHaveBeenCalled();
  });

  it('a phone browser keeps plain Enter, but Ctrl+Enter still submits', async () => {
    fine = false;
    const onSubmit = jest.fn();
    const keys = await keysFor({ onSubmit });
    expect(press(keys).preventDefault).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    press(keys, { ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledWith('shortcut');
  });

  it('ignores other keys', async () => {
    const onSubmit = jest.fn();
    expect(press(await keysFor({ onSubmit }), {}, 'a').preventDefault).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('names the shortcut on the button', async () => {
    expect(shortcutLabel()).toMatch(/^(Ctrl|⌘)\+Enter$/);
    expect(shortcutLabel('send')).toMatch(/^Enter to send, Shift\+Enter for a new line$/);
    expect(shortcutHint()).toMatchObject({
      'aria-keyshortcuts': expect.stringMatching(/^(Control|Meta)\+Enter$/),
      dataSet: { shortcut: expect.any(String) },
    });
    expect(shortcutHint('send')).toMatchObject({
      'aria-keyshortcuts': expect.stringMatching(/^Enter (Control|Meta)\+Enter$/),
      dataSet: { shortcutAbove: 'true' },
    });
  });
});

describe('phones', () => {
  it('add nothing: the keyboard keeps its own Return key', async () => {
    const { result } = await renderHook(() => useNativeKeys({ onSubmit: jest.fn() }));
    expect(result.current).toEqual({});
    expect(nativeHint('send')).toEqual({});
  });
});
