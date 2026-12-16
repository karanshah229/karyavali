/**
 * React Native accessibility props → the ARIA props React Native Web understands. It supports only
 * some of them, so without this, states ("selected", "checked"), hints and hidden subtrees would
 * never reach a browser's screen reader. Applied to every element by ./interop.web.ts.
 */
type Props = Record<string, unknown>;
export type Kind = 'view' | 'text' | 'pressable' | 'input' | 'image' | 'other';

/** Roles whose "selected" is `aria-selected`; a plain button uses `aria-pressed` instead. */
const SELECTABLE = new Set(['tab', 'option', 'row', 'gridcell', 'treeitem']);
const CHECKABLE = new Set(['radio', 'checkbox', 'switch', 'menuitemradio', 'menuitemcheckbox']);

export function toAria(kind: Kind, input: Props): Props {
  const {
    accessibilityState,
    accessibilityValue,
    accessibilityElementsHidden,
    importantForAccessibility,
    accessibilityHint,
    accessibilityActions: _actions,
    onAccessibilityAction: _onAction,
    accessibilityViewIsModal,
    accessibilityIgnoresInvertColors: _invert,
    accessible,
    ...props
  } = input;
  const role = (props.role ?? props.accessibilityRole) as string | undefined;
  const set = (key: string, value: unknown) => {
    if (value !== undefined && value !== null && props[key] === undefined) props[key] = value;
  };

  const state = accessibilityState as Props | undefined;
  if (state) {
    if (state.disabled) set('aria-disabled', true);
    if (state.busy) set('aria-busy', true);
    set('aria-expanded', state.expanded);
    set('aria-checked', state.checked);
    if (state.selected !== undefined) {
      if (role && SELECTABLE.has(role)) set('aria-selected', state.selected);
      else if (role && CHECKABLE.has(role)) set('aria-checked', state.selected);
      else if (role === 'link') set('aria-current', state.selected ? 'true' : undefined);
      else if (role === 'button') set('aria-pressed', state.selected);
    }
  }
  // These roles are invalid without a checked state.
  if (role && CHECKABLE.has(role)) set('aria-checked', false);

  const value = accessibilityValue as Props | undefined;
  if (value) {
    set('aria-valuemin', value.min);
    set('aria-valuemax', value.max);
    set('aria-valuenow', value.now);
    set('aria-valuetext', value.text);
  }

  if (
    accessibilityElementsHidden === true ||
    importantForAccessibility === 'no-hide-descendants' ||
    (importantForAccessibility === 'no' && kind === 'image')
  ) {
    set('aria-hidden', true);
    if (kind === 'pressable' || kind === 'input') set('tabIndex', -1);
  }
  if (accessibilityHint) set('aria-description', accessibilityHint);
  if (accessibilityViewIsModal) set('aria-modal', true);

  // Right-click (or the keyboard's menu key) does what a long press does.
  const onLongPress = props.onLongPress as ((event: unknown) => void) | undefined;
  if (kind === 'pressable' && onLongPress)
    set('onContextMenu', (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      onLongPress(event);
    });

  // React Native Web knows only the older blurOnSubmit (Enter saves a title, adds the next item).
  if (kind === 'input' && props.submitBehavior !== undefined) {
    set('blurOnSubmit', props.submitBehavior === 'blurAndSubmit');
    delete props.submitBehavior;
  }

  // A label needs a role to be read. `accessible` groups the children into one labelled stop.
  const label = props['aria-label'] ?? props.accessibilityLabel;
  if (label && !role && props['aria-hidden'] !== true) {
    if (accessibilityViewIsModal) props.role = 'dialog';
    else if (kind === 'text' || (kind === 'view' && accessible === true)) props.role = 'img';
    else if (kind === 'view') props.role = 'group';
    else if (kind === 'pressable') props.role = 'button';
  }
  return props;
}
