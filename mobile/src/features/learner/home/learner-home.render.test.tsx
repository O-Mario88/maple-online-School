/**
 * The learner's home asks a learner who has not chosen a class and subjects to set up learning, and opens the
 * set-up from there; a learner with a class sees no such prompt. Nothing names a curriculum the API did not.
 * Its greeting is the page's one h1.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { learnerDashboard } from '@/mock/learner-dashboard';

import { DashboardView } from './LearnerHome';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const draw = (needsClass: boolean) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <DashboardView d={learnerDashboard} onJoin={jest.fn()} onSaveGoal={jest.fn()} needsClass={needsClass} />
    </SafeAreaProvider>,
  );

describe('the learner’s home', () => {
  beforeEach(() => mockPush.mockClear());

  it('asks a learner with no class to set up learning', async () => {
    await draw(true);
    expect(screen.getByText('Choose your class and subjects')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Set up learning' }));
    expect(mockPush).toHaveBeenCalledWith('/get-started');
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });

  it('does not ask a learner who has a class', async () => {
    await draw(false);
    expect(screen.queryByText('Choose your class and subjects')).toBeNull();
  });

  it('names its greeting as the page’s one h1', async () => {
    await draw(false);
    const ones = screen.getAllByRole('header').filter((h) => h.props['aria-level'] === 1);
    expect(ones).toHaveLength(1);
    expect(ones[0]).toHaveTextContent(/^Good (morning|afternoon|evening), .+ 👋$/);
  });
});
