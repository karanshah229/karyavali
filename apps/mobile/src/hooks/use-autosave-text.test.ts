import { act, renderHook } from '@testing-library/react-native';

import { AUTOSAVE_MS, useAutosaveText } from './use-autosave-text';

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
});
