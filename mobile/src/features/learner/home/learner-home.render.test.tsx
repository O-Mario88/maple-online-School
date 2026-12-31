/**
 * The learner's home asks a learner who has not chosen a class and subjects to set up learning, and opens the
 * set-up from there; a learner with a class sees no such prompt. Nothing names a curriculum the API did not.
 * Its greeting is the page's one h1.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { learnerDashboard } from '@/mock/learner-dashboard';

import type { LearnerDashboard } from './dashboard';
import { DashboardView } from './LearnerHome';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const draw = (needsClass: boolean, d: LearnerDashboard = learnerDashboard, wide = false) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <DashboardView d={d} onJoin={jest.fn()} onSaveGoal={jest.fn()} needsClass={needsClass} />
      </ShellContext.Provider>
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

  it('speaks to a learner with no school of their practice, never of a term or a school', async () => {
    const own = { ...learnerDashboard, own: true, progress: 86, progressDelta: null, goal: null, notices: [], subjects: [{ subject: 'Biology', score: 86 }, { subject: 'History', score: null }] };
    await draw(false, own, true);
    for (const words of ['Practice average', '86%', '–', 'Set the practice average you are aiming for, and watch how close you are.', 'No announcements yet.']) expect(screen.getAllByText(words).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('History, nothing marked yet')).toBeTruthy();
    expect(screen.queryByText(/term average|your school/i)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Set a target' }));
    expect(screen.getByText('Choose the practice average you are aiming for.')).toBeTruthy();
  });

  it('asks for practice before there is an average', async () => {
    await draw(false, { ...learnerDashboard, own: true, progress: null, progressDelta: null, subjects: [] });
    expect(screen.getByText('Your average shows here once you finish an exercise or a paper.')).toBeTruthy();
    expect(screen.getByText('Your subjects appear here once you choose them.')).toBeTruthy();
  });

  it('names its greeting as the page’s one h1', async () => {
    await draw(false);
    const ones = screen.getAllByRole('header').filter((h) => h.props['aria-level'] === 1);
    expect(ones).toHaveLength(1);
    expect(ones[0]).toHaveTextContent(/^Good (morning|afternoon|evening), .+ 👋$/);
  });
});
