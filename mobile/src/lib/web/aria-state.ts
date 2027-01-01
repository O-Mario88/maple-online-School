/**
 * React Native's `accessibilityState` ({ checked, selected, expanded, busy, disabled }) as the ARIA
 * attributes a browser understands. react-native-web 0.21 drops `accessibilityState` before it draws
 * an element, so on the web a radio was never "checked" and a tab never "selected" for screen readers.
 * Each state becomes the attribute the element's role allows: `selected` is aria-selected on a tab,
 * aria-checked on a radio, aria-pressed on a button and aria-current on a link. An aria attribute the
 * element already sets is kept. `accessibilityValue` is dropped the same way, so every progress bar was read out as
 * "indeterminate" (TalkBack, 1 Jan 2027); its figures become aria-valuenow and the rest. A group that is one thing with
 * a name (`accessible` and a label: "3 members") had its loose letters read instead, since a browser ignores the name of
 * an element without a role; it becomes an image with that name, which is how a phone reads it. Used by src/lib/web/pick.ts, which metro.config.js puts in front of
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

interface Value {
  min?: number;
  max?: number;
  now?: number;
  text?: string;
}

const CHECKABLE = new Set(['radio', 'checkbox', 'switch', 'menuitemradio', 'menuitemcheckbox']);
const SELECTABLE = new Set(['tab', 'option', 'row', 'gridcell', 'columnheader', 'rowheader', 'treeitem']);
const TOGGLE = new Set(['button', 'togglebutton']);
const EXPANDABLE = new Set(['button', 'togglebutton', 'link', 'combobox', 'tab', 'menuitem', 'row', 'treeitem', 'gridcell', 'columnheader', 'rowheader']);

/** The roles that have a value; 'adjustable' is React Native's name for a slider. */
const VALUED = new Set(['progressbar', 'adjustable', 'slider', 'spinbutton', 'meter', 'scrollbar']);

/** How far a bar or a slider has come, as the attributes a browser reads. */
function valueFor(role: string, value: Value): Record<string, unknown> {
  if (!VALUED.has(role)) return {};
  const said = { 'aria-valuemin': value.min, 'aria-valuemax': value.max, 'aria-valuenow': value.now, 'aria-valuetext': value.text };
  return Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined));
}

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

/** A group read as one thing by its name, with nothing to press: a browser needs a role before it uses the name. */
function isNamedWhole(props: Props, role: string): boolean {
  return props.accessible === true && role === '' && Boolean(props.accessibilityLabel ?? props['aria-label']) && !props.onClick && !props.href;
}

/** The props with their accessibilityState and accessibilityValue added as ARIA attributes, and a role where its name needs one; the same object when nothing applies. */
export function ariaFromState<P extends Props>(props: P): P {
  const role = String(props.role ?? props.accessibilityRole ?? '');
  if (isNamedWhole(props, role)) return { ...props, role: 'img' };
  const state = (props.accessibilityState ?? {}) as State;
  if (!props.accessibilityState && !props.accessibilityValue && !CHECKABLE.has(role)) return props;
  const added = Object.entries({ ...attributesFor(role, state), ...valueFor(role, (props.accessibilityValue ?? {}) as Value) }).filter(([key]) => props[key] === undefined);
  if (added.length === 0) return props;
  return { ...props, ...Object.fromEntries(added) };
}
