/**
 * The teacher's earnings page reads well to assistive tech: every tab sits in a tab list, and the figure
 * tiles and the month bars are named by the words they show (WCAG 2.5.3 Label in Name), on a desk and a phone.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';
import { earningsLedger } from '@/mock/teacher-earnings';

import { SampleTeacherEarningsScreen } from './TeacherEarningsScreen';

const draw = (wide: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>
        <SampleTeacherEarningsScreen e={earningsLedger} />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );

interface Node {
  parent: Node | null;
  children: (Node | string)[];
  props: { accessibilityRole?: string; role?: string; accessibilityLabel?: string };
}

/** The words a control shows, joined with spaces. */
const shownText = (node: Node): string =>
  node.children
    .map((c) => (typeof c === 'string' ? c : shownText(c)))
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const inTabList = (node: Node): boolean => {
  for (let up = node.parent; up; up = up.parent) {
    if (up.props.accessibilityRole === 'tablist' || up.props.role === 'tablist') return true;
  }
  return false;
};

describe.each([
  ['desk', true],
  ['phone', false],
])('the teacher’s earnings page on a %s', (_name, wide) => {
  it('puts every tab in a tab list', async () => {
    await draw(wide);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBeGreaterThan(0);
    expect(tabs.filter((t) => !inTabList(t)).map((t) => t.props.accessibilityLabel)).toEqual([]);
  });

  it('names the figure tiles and the month bars by the words they show', async () => {
    await draw(wide);
    const named = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel).filter((l): l is string => typeof l === 'string');
    expect(named.filter((l) => /: (UGX|0)/.test(l))).toEqual([]);
  });

  it('reads the Max button and the achievement badges by the words they show', async () => {
    await draw(wide);
    const clash = screen
      .getAllByRole('button')
      .filter((b) => /^Max: |Classes Taught/.test(shownText(b)))
      .filter((b) => typeof b.props.accessibilityLabel === 'string' && !b.props.accessibilityLabel.includes(shownText(b)))
      .map((b) => `${b.props.accessibilityLabel} / ${shownText(b)}`);
    expect(clash).toEqual([]);
  });
});
