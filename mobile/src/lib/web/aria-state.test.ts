import { ariaFromState } from './aria-state';

describe('ariaFromState', () => {
  it('tells screen readers whether a radio or checkbox is checked', () => {
    expect(ariaFromState({ accessibilityRole: 'radio', accessibilityState: { checked: true } })).toMatchObject({ 'aria-checked': true });
    expect(ariaFromState({ role: 'checkbox', accessibilityState: { checked: false } })).toMatchObject({ 'aria-checked': false });
    expect(ariaFromState({ accessibilityRole: 'checkbox', accessibilityState: { checked: 'mixed' } })).toMatchObject({ 'aria-checked': 'mixed' });
  });

  it('reads "selected" as checked on a radio, and gives an unmarked radio aria-checked=false', () => {
    expect(ariaFromState({ accessibilityRole: 'radio', accessibilityState: { selected: true } })).toMatchObject({ 'aria-checked': true });
    expect(ariaFromState({ accessibilityRole: 'radio' })).toMatchObject({ 'aria-checked': false });
  });

  it('marks a selected tab with aria-selected, a selected button as pressed, and a selected link as current', () => {
    expect(ariaFromState({ accessibilityRole: 'tab', accessibilityState: { selected: false } })).toMatchObject({ 'aria-selected': false });
    expect(ariaFromState({ accessibilityRole: 'button', accessibilityState: { selected: true } })).toMatchObject({ 'aria-pressed': true });
    expect(ariaFromState({ accessibilityRole: 'link', accessibilityState: { selected: true } })).toMatchObject({ 'aria-current': 'page' });
    expect(ariaFromState({ accessibilityRole: 'link', accessibilityState: { selected: false } })).not.toHaveProperty('aria-current');
  });

  it('never puts an attribute on a role that does not allow it', () => {
    const plain = ariaFromState({ accessibilityState: { selected: true, checked: true, expanded: true } });
    expect(plain).not.toHaveProperty('aria-selected');
    expect(plain).not.toHaveProperty('aria-checked');
    expect(plain).not.toHaveProperty('aria-expanded');
    expect(ariaFromState({ accessibilityRole: 'button', accessibilityState: { selected: true } })).not.toHaveProperty('aria-selected');
  });

  it('passes on expanded, busy and disabled where they apply', () => {
    expect(ariaFromState({ accessibilityRole: 'button', accessibilityState: { expanded: false, busy: true, disabled: true } })).toMatchObject({
      'aria-expanded': false,
      'aria-busy': true,
      'aria-disabled': true,
    });
  });

  it('keeps an aria attribute the element already sets, and leaves props without state untouched', () => {
    expect(ariaFromState({ accessibilityRole: 'radio', 'aria-checked': true, accessibilityState: { checked: false } })).toMatchObject({ 'aria-checked': true });
    const props = { accessibilityRole: 'button', style: {} };
    expect(ariaFromState(props)).toBe(props);
  });

  it('tells how far a progress bar or a slider has come', () => {
    expect(ariaFromState({ accessibilityRole: 'progressbar', accessibilityValue: { min: 0, max: 100, now: 95 } })).toMatchObject({ 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 95 });
    expect(ariaFromState({ accessibilityRole: 'adjustable', accessibilityValue: { min: 0, max: 60, now: 12, text: '0:12' } })).toMatchObject({ 'aria-valuenow': 12, 'aria-valuetext': '0:12' });
    expect(ariaFromState({ accessibilityRole: 'button', accessibilityValue: { now: 3 } })).not.toHaveProperty('aria-valuenow');
    expect(ariaFromState({ accessibilityRole: 'progressbar', accessibilityValue: { now: 3 }, 'aria-valuenow': 5 })).toMatchObject({ 'aria-valuenow': 5 });
  });

  it('reads a group that is one thing by its name, as the phones do', () => {
    expect(ariaFromState({ accessible: true, accessibilityLabel: '3 members' })).toMatchObject({ role: 'img' });
    expect(ariaFromState({ accessible: true, 'aria-label': '3 members' })).toMatchObject({ role: 'img' });
    for (const props of [{ accessibilityLabel: 'Filters' }, { accessible: false, accessibilityLabel: 'Filters' }, { accessible: true }, { accessible: true, accessibilityLabel: 'Go', accessibilityRole: 'button' }, { accessible: true, accessibilityLabel: 'Go', onClick: () => {} }])
      expect(ariaFromState(props)).not.toHaveProperty('role');
  });
});
