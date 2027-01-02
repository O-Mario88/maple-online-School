/**
 * My Learning Progress as the API gives it: the four measures kept apart, nothing invented. The page names no
 * curriculum the API did not, shows no mastery figure from the service that is not integrated, draws no bar for a
 * measure at nothing, and reads its tabs and feedback by the words they show.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import type { LearnerProgress } from '@/lib/curriculum/progress';

import { LearnerProgressScreen } from './LearnerProgressScreen';

// Promotion readiness reads its own records and has its own tests (features/promotion).
jest.mock('@/features/promotion/ReadinessCard', () => ({ ReadinessCard: () => null }));

const mockSetParams = jest.fn();
let mockParams: Record<string, string> = {};

const mockProgress = {
  context: { ready: true, curriculum: '', country: 'UG', levels: [], schools: [] },
  curriculum: '',
  subjects: [
    {
      subject: {
        key: 'class-12',
        name: 'Mathematics',
        slug: 'mathematics',
        subject: 1,
        class: 12,
        level: { id: 6, name: 'P6', board: 'uneb-ple' },
        topics: 3,
        resources: 2,
        kinds: {},
        lessons: 3,
        done: 1,
      },
      curriculum: '',
      coverage: { done: 1, of: 5 },
      activities: { done: 0, of: 1 },
      practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 },
      outcomes: { of: 4, demonstrating: 0, developing: 0, further_practice: 0 },
    },
  ],
  to_do: [],
  feedback: [
    {
      kind: 'integration',
      activity_id: 501,
      title: 'Sharing the borehole water fairly',
      subject_key: 'class-12',
      subject_name: 'Mathematics',
      stage: 'assessment',
      feedback: 'Show your check in a sentence.',
      by: 'Sarah N.',
      at: '2026-12-03T10:30:00Z',
    },
  ],
  recommendations: [],
  skills: [],
} as unknown as LearnerProgress;

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: (...a: unknown[]) => mockSetParams(...a) },
}));
jest.mock('@/lib/curriculum/progress-queries', () => ({
  useLearnerProgress: () => ({ data: mockProgress, isPending: false, isError: false, error: null, refetch: jest.fn() }),
  usePortfolio: () => ({ data: { entries: [] }, isPending: false, isError: false, error: null, refetch: jest.fn() }),
  useSubjectProgress: () => ({ data: undefined, isPending: true, isError: false, error: null, refetch: jest.fn() }),
}));
jest.mock('./SkillTreeWorkspace', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { MySkillTree: () => <Text>the skill tree</Text> };
});
jest.mock('./MasteryIntelligenceSection', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { MasteryIntelligenceSection: () => <Text>the mastery matrix</Text> };
});
jest.mock('@/lib/learning/queries', () => {
  const none = () => ({ data: [], isPending: false, isError: false, error: null });
  return { useAssignments: none, useSubmissions: none, useGrades: none };
});
jest.mock('@/lib/reports/queries', () => {
  const none = () => ({ data: [], isPending: false, isError: false, error: null });
  return { useMySubjectMarks: none, useReports: none };
});

const draw = (wide = false) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <LearnerProgressScreen />
      </ShellContext.Provider>
    </SafeAreaProvider>,
  );

/** A rendered element, as far as walking up to its parents needs. */
interface Node {
  parent: Node | null;
  props: Record<string, unknown>;
}

function inTabList(node: Node): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (p.props.accessibilityRole === 'tablist' || p.props.role === 'tablist') return true;
  }
  return false;
}

/** A rendered tree as toJSON gives it. */
interface Json {
  props?: { style?: unknown };
  children?: (Json | string)[] | null;
}

/** Every width a style in the tree sets. */
function widths(node: Json | Json[] | string | null): unknown[] {
  if (node === null || typeof node === 'string') return [];
  if (Array.isArray(node)) return node.flatMap(widths);
  const own = (StyleSheet.flatten(node.props?.style as never) as { width?: unknown } | undefined)?.width;
  return [own, ...(node.children ?? []).flatMap(widths)];
}

describe('My Learning Progress', () => {
  beforeEach(() => {
    mockSetParams.mockClear();
    mockParams = {};
  });

  it('shows its six views in a tab list, in the order Edwin approved', async () => {
    await draw();
    const overview = screen.getByRole('tab', { name: /^Overview/ });
    expect(inTabList(overview)).toBe(true);
    expect(overview.props.accessibilityLabel).toBeUndefined();
    ['Overview', 'Skill Tree', 'Mastery & Gaps', 'Subjects', 'Generic Skills', 'Portfolio'].forEach((name, i) => expect(screen.getAllByRole('tab')[i]).toHaveTextContent(new RegExp(`^${name}`)));
    await fireEvent.press(screen.getByRole('tab', { name: /^Portfolio/ }));
    expect(mockSetParams).toHaveBeenCalledWith({ view: 'portfolio', subject: undefined });
  });

  it.each([
    ['tree', 'the skill tree'],
    ['mastery', 'the mastery matrix'],
    ['nonsense', 'Across Your Subjects'],
  ])('a link to ?view=%s opens that view, and a wrong one the overview', async (view, shown) => {
    mockParams = { view };
    await draw();
    expect(screen.getByText(shown)).toBeTruthy();
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  });

  it('keeps the design it had before it was inside My Plan: its own buttons and no others (Edwin, 1 Jan 2027)', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'My Assignments' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /career/i })).toBeNull();
  });

  it.each([false, true])('names its title as the page’s one h1 (wide: %s)', async (wide) => {
    await draw(wide);
    const ones = screen.getAllByRole('header').filter((h) => h.props['aria-level'] === 1);
    expect(ones).toHaveLength(1);
    expect(ones[0]).toHaveTextContent('My Learning Progress');
  });

  it('names no curriculum the API did not', async () => {
    await draw();
    expect(screen.queryByText(/NCDC/)).toBeNull();
    expect(screen.queryByText(/UNEB/)).toBeNull();
  });

  it('draws no bar for a measure at nothing', async () => {
    const view = await draw();
    const all = widths(view.toJSON() as Json | Json[] | null);
    expect(all).not.toContain('4%');
    expect(all).toContain('20%');
  });

  it('reads a teacher’s feedback by what it shows', async () => {
    await draw();
    const card = screen.getByRole('link', { name: /Sharing the borehole water fairly.*Show your check in a sentence/s });
    expect(card.props.accessibilityLabel).toBeUndefined();
  });
});
