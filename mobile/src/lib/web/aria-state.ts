/**
 * React Native's `accessibilityState` ({ checked, selected, expanded, busy, disabled }) as the ARIA
 * attributes a browser understands. react-native-web 0.21 drops `accessibilityState` before it draws
 * an element, so on the web a radio was never "checked" and a tab never "selected" for screen readers.
 * Each state becomes the attribute the element's role allows: `selected` is aria-selected on a tab,
 * aria-checked on a radio, aria-pressed on a button and aria-current on a link. An aria attribute the
 * element already sets is kept. Used by src/lib/web/pick.ts, which metro.config.js puts in front of
 * react-native-web's prop filter on the web only; iOS and Android read accessibilityState themselves.
 */
type Props = Readonly<Record<string, unknown>>;
type Checked = boolean | 'mixed';

interface State {
  checked?: Checked;
  selected?: boolean;
  expanded?: boolean;
  busy?: boolean;
  disabled?: boolean;
}

const CHECKABLE = new Set(['radio', 'checkbox', 'switch', 'menuitemradio', 'menuitemcheckbox']);
const SELECTABLE = new Set(['tab', 'option', 'row', 'gridcell', 'columnheader', 'rowheader', 'treeitem']);
const TOGGLE = new Set(['button', 'togglebutton']);
const EXPANDABLE = new Set(['button', 'togglebutton', 'link', 'combobox', 'tab', 'menuitem', 'row', 'treeitem', 'gridcell', 'columnheader', 'rowheader']);

/** The ARIA attributes the state and role call for, before any the element sets itself. */
function attributesFor(role: string, state: State): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (state.disabled === true) out['aria-disabled'] = true;
  if (typeof state.busy === 'boolean') out['aria-busy'] = state.busy;
  if (typeof state.expanded === 'boolean' && EXPANDABLE.has(role)) out['aria-expanded'] = state.expanded;
  const on = state.checked ?? state.selected;
  if (CHECKABLE.has(role)) out['aria-checked'] = on ?? false;
  else if (SELECTABLE.has(role) && typeof state.selected === 'boolean') out['aria-selected'] = state.selected;
  else if (TOGGLE.has(role) && on !== undefined) out['aria-pressed'] = on;
  else if (role === 'link' && state.selected === true) out['aria-current'] = 'page';
  return out;
}

/** The props with their accessibilityState added as ARIA attributes; the same object when nothing applies. */
export function ariaFromState<P extends Props>(props: P): P {
  const role = String(props.role ?? props.accessibilityRole ?? '');
  const state = (props.accessibilityState ?? {}) as State;
  if (!props.accessibilityState && !CHECKABLE.has(role)) return props;
  const added = Object.entries(attributesFor(role, state)).filter(([key]) => props[key] === undefined);
  if (added.length === 0) return props;
  return { ...props, ...Object.fromEntries(added) };
}
