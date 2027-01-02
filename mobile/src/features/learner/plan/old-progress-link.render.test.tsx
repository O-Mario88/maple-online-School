/** My Plan's Skill Tree moved to Progress: an old link to it lands there once, with what else it asked for. */
import { render, screen } from '@testing-library/react-native';

import LearningPlanScreen from '@/app/(app)/learn/plan';

let mockParams: Record<string, string> = {};
const mockWent = jest.fn<null, unknown[]>(() => null);
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, Redirect: ({ href }: { href: unknown }) => mockWent(href) }));
jest.mock('@/features/learner/plan/PersonalizedPlanScreen', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { PersonalizedPlanScreen: ({ startTab }: { startTab?: string }) => <Text>{`plan ${startTab ?? 'overview'}`}</Text> };
});

beforeEach(() => void mockWent.mockClear());

test('the old Skill Tree link opens Progress on its Skill Tree', async () => {
  mockParams = { tab: 'progress', subject: 'class-12' };
  await render(<LearningPlanScreen />);
  expect(mockWent.mock.calls).toEqual([[{ pathname: '/learn/progress', params: { view: 'tree', subject: 'class-12' } }]]);
});

test.each([[undefined, 'overview'], ['career', 'career'], ['schedule', 'schedule']])('?tab=%s stays on My Plan', async (tab, shown) => {
  mockParams = tab ? { tab } : {};
  await render(<LearningPlanScreen />);
  expect(screen.getByText(`plan ${shown}`)).toBeTruthy();
  expect(mockWent).not.toHaveBeenCalled();
});
