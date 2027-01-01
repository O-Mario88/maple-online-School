/** The row that joins My Plan, Progress and Career Compass: one is open, each opens its own page, only for a learner. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

import { PlanPages } from './SectionTabs';

const mockPush = jest.fn<void, unknown[]>();
let mockPortal: string | null = 'learner';
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true }));
jest.mock('@/lib/portal-context', () => ({ useOptionalPortal: () => mockPortal }));

const draw = (open: 'plan' | 'progress' | 'careers', wide: boolean) =>
  render(
    <ShellContext.Provider value={{ inShell: true, wide }}>
      <PlanPages open={open} />
    </ShellContext.Provider>,
  );

beforeEach(() => {
  mockPush.mockClear();
  mockPortal = 'learner';
});

test.each([
  ['plan', true],
  ['progress', false],
  ['careers', true],
] as const)('on %s (wide: %s) exactly that page is the open one, and the order is plan, progress, careers', async (open, wide) => {
  await draw(open, wide);
  const tabs = screen.getAllByRole('tab');
  expect(tabs).toHaveLength(3);
  ['My Plan', 'Progress', 'Career Compass'].forEach((label, i) => expect(tabs[i]).toHaveTextContent(label));
  expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  expect(tabs[['plan', 'progress', 'careers'].indexOf(open)]).toBeSelected();
});

test('each opens its own page, as the menu would', async () => {
  await draw('plan', false);
  await fireEvent.press(screen.getByRole('tab', { name: 'Progress' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Career Compass' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'My Plan' }));
  expect(mockPush.mock.calls.map((c) => c[0])).toEqual(['/learn/progress', '/learn/careers', '/learn/plan']);
});

test.each(['parent', 'teacher', 'school', null])('a %s reading one of these pages sees no row', async (portal) => {
  mockPortal = portal;
  await draw('progress', true);
  expect(screen.queryByRole('tab')).toBeNull();
});
