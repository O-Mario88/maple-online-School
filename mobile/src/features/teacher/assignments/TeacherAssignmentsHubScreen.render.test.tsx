/**
 * The Assignments Hub's tabs sit in a tab list and are read by what they show, the name then the
 * count (WCAG 1.3.1 and 2.5.3), so a screen reader hears them as one set of tabs and voice control
 * finds "All Assignments 1" by the words on screen. Marking's own controls (the queue's tabs, the
 * assignment chips, the submission rows and the hints switch) follow the same rules, as axe asks of the
 * built page.
 */
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { labelsMissingTheirWords } from '../../../../test/label-in-name';

import { assignmentBuilder } from '@/mock/teacher-assignment-new';
import { speedGrader } from '@/mock/teacher-speed-grader';

import { SampleTeacherAssignmentsHubScreen } from './TeacherAssignmentsHubScreen';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SampleTeacherAssignmentsHubScreen builder={assignmentBuilder} grader={speedGrader} initialTab="marking" />
    </SafeAreaProvider>,
  );

/** A rendered element, as far as walking up to its parents needs. */
interface Node {
  parent: Node | null;
  props: Record<string, unknown>;
}

/** A tab list is a container, not one element, so it is found by walking up from its tab. */
function inTabList(node: Node): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (p.props.accessibilityRole === 'tablist' || p.props.role === 'tablist') return true;
  }
  return false;
}

describe('Assignments Hub tabs', () => {
  it('sit in a tab list and read their name then their count', async () => {
    await draw();
    const all = screen.getByRole('tab', { name: /^All Assignments \d+$/ });
    expect(inTabList(all)).toBe(true);
    expect(inTabList(screen.getByRole('tab', { name: /^Marking( \d+)?$/ }))).toBe(true);
  });

  it('keeps Marking’s queue tabs in a tab list and reads its controls by their words', async () => {
    await draw();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.filter((t) => !inTabList(t))).toEqual([]);
    expect(screen.getByRole('tab', { name: /^To Grade \(\d+\)$/ })).toBeTruthy();
    expect(labelsMissingTheirWords()).toEqual([]);
  });
});
