import { act, renderHook } from '@testing-library/react-native';

import { AUTOSAVE_MS, sameText, useAutosaveText } from './use-autosave-text';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function setup(
  saved = 'Home',
  extra: { valid?(v: string): boolean; required?: boolean } = {},
) {
  const save = jest.fn();
  const hook = await renderHook(
    (props: { saved: string }) => useAutosaveText({ saved: props.saved, save, ...extra }),
    { initialProps: { saved } },
  );
  return { save, hook };
}

describe('useAutosaveText (D14)', () => {
  it('saves once after the typing pause', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText('Ho'));
    await act(() => hook.result.current.onChangeText('Flat'));
    expect(hook.result.current.value).toBe('Flat');
    expect(save).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('Flat');
  });

  it('saves at once on blur, and not again after the pause', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText('Flat'));
    await act(() => hook.result.current.onBlur());
    expect(save).toHaveBeenCalledWith('Flat');
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not save an unchanged (trimmed) value', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText(' Home '));
    await act(() => hook.result.current.onBlur());
    expect(save).not.toHaveBeenCalled();
  });

  it('an emptied required field never saves and goes back on blur, with reverted set', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText('  '));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(hook.result.current.value).toBe('  ');
    await act(() => hook.result.current.onBlur());
    expect(save).not.toHaveBeenCalled();
    expect(hook.result.current.value).toBe('Home');
    expect(hook.result.current.reverted).toBe('Home');
    await act(() => hook.result.current.onChangeText('Flat'));
    expect(hook.result.current.reverted).toBeNull();
  });

  it('an optional field saves empty', async () => {
    const { save, hook } = await setup('Notes', { required: false });
    await act(() => hook.result.current.onChangeText(''));
    await act(() => hook.result.current.onBlur());
    expect(save).toHaveBeenCalledWith('');
  });

  it('skips an invalid value', async () => {
    const { save, hook } = await setup('Home', { valid: (v) => v.length <= 4 });
    await act(() => hook.result.current.onChangeText('Too long'));
    await act(() => hook.result.current.onBlur());
    expect(save).not.toHaveBeenCalled();
  });

  it('saves what is pending when it unmounts (leaving the screen, closing the sheet)', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText('Flat'));
    await hook.unmount();
    expect(save).toHaveBeenCalledWith('Flat');
  });

  it('shows a newer saved value when nothing typed is waiting', async () => {
    const { hook } = await setup();
    await hook.rerender({ saved: 'Office' });
    expect(hook.result.current.value).toBe('Office');
  });

  it('keeps a trailing new line when its own save comes back trimmed (project description)', async () => {
    const { save, hook } = await setup('Plan', { required: false });
    // Return, then a pause longer than the autosave delay.
    await act(() => hook.result.current.onChangeText('Plan more\n'));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenCalledWith('Plan more\n');
    // Storage trims: the saved value comes back without the new line.
    await hook.rerender({ saved: 'Plan more' });
    expect(hook.result.current.value).toBe('Plan more\n');
    await act(() => hook.result.current.onChangeText('Plan more\nNext'));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenLastCalledWith('Plan more\nNext');
    await hook.rerender({ saved: 'Plan more\nNext' });
    expect(hook.result.current.value).toBe('Plan more\nNext');
  });

  it('keeps a trailing new line in a first description', async () => {
    const { save, hook } = await setup('', { required: false });
    await act(() => hook.result.current.onChangeText('Plan\n'));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenCalledWith('Plan\n');
    await hook.rerender({ saved: 'Plan' });
    expect(hook.result.current.value).toBe('Plan\n');
  });

  it('keeps a trailing space in a name after the pause (names are trimmed and collapsed)', async () => {
    const { save, hook } = await setup();
    await act(() => hook.result.current.onChangeText('Home  office '));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(save).toHaveBeenCalledWith('Home  office ');
    await hook.rerender({ saved: 'Home office' });
    expect(hook.result.current.value).toBe('Home  office ');
  });

  it('still shows a different change from another device after a save', async () => {
    const { hook } = await setup();
    await act(() => hook.result.current.onChangeText('Flat '));
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    await hook.rerender({ saved: 'Office' });
    expect(hook.result.current.value).toBe('Office');
  });

  it('never replaces text that is still waiting to save', async () => {
    const { hook } = await setup();
    await act(() => hook.result.current.onChangeText('Fla'));
    await hook.rerender({ saved: 'Office' });
    expect(hook.result.current.value).toBe('Fla');
  });
});

describe('sameText', () => {
  it('ignores the ends and runs of spaces or new lines', () => {
    expect(sameText('Plan\n', 'Plan')).toBe(true);
    expect(sameText(' Home  office ', 'Home office')).toBe(true);
    expect(sameText('a\n\nb', 'a b')).toBe(true);
    expect(sameText('Plan', 'Plans')).toBe(false);
  });
});
