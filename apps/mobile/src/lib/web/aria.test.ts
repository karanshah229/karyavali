import { toAria } from './aria';

describe('toAria', () => {
  it('turns states into the ARIA attribute the role needs', () => {
    const selected = (role: string) =>
      toAria('pressable', { role, accessibilityState: { selected: true } });
    expect(selected('tab')['aria-selected']).toBe(true);
    expect(selected('radio')['aria-checked']).toBe(true);
    expect(selected('button')['aria-pressed']).toBe(true);
    expect(
      toAria('pressable', { accessibilityState: { disabled: true, expanded: false, busy: true } }),
    ).toMatchObject({ 'aria-disabled': true, 'aria-expanded': false, 'aria-busy': true });
  });

  it('gives checkable roles a checked state, and keeps explicit ARIA', () => {
    expect(toAria('pressable', { role: 'radio' })['aria-checked']).toBe(false);
    expect(
      toAria('pressable', { role: 'checkbox', 'aria-checked': true, accessibilityState: {} })[
        'aria-checked'
      ],
    ).toBe(true);
  });

  it('hides decorative parts and takes hidden controls out of the tab order', () => {
    expect(toAria('view', { importantForAccessibility: 'no-hide-descendants' })).toEqual({
      'aria-hidden': true,
    });
    expect(toAria('pressable', { accessibilityElementsHidden: true })).toEqual({
      'aria-hidden': true,
      tabIndex: -1,
    });
  });

  it('gives labelled elements a role, so the label is read', () => {
    expect(toAria('view', { accessibilityLabel: 'A', accessible: true }).role).toBe('img');
    expect(toAria('view', { accessibilityLabel: 'A' }).role).toBe('group');
    expect(toAria('pressable', { accessibilityLabel: 'A' }).role).toBe('button');
    expect(toAria('view', { accessibilityLabel: 'A', role: 'list' }).role).toBe('list');
  });

  it('opens the long-press menu on right-click', () => {
    const onLongPress = jest.fn();
    const props = toAria('pressable', { onLongPress });
    const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
    (props.onContextMenu as (e: unknown) => void)(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('maps submitBehavior to blurOnSubmit', () => {
    expect(toAria('input', { submitBehavior: 'blurAndSubmit' })).toEqual({ blurOnSubmit: true });
    expect(toAria('input', { submitBehavior: 'submit' })).toEqual({ blurOnSubmit: false });
  });
});
