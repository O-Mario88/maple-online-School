/** The home of a learner with a school while their own study is open: no class of the school's is on it (audit A77). */
import { render, screen } from '@testing-library/react-native';

import { setLearnerContext } from '@/lib/learner-context';

import { LiveDashboard } from './LearnerHome';

const mockSoon = new Date(Date.now() + 24 * 3_600_000).toISOString();
const mockHome = {
  goal: { target: null }, progress: { week_change: null }, streak: { days: 0, today: false }, reading: null, recorded: [],
  photos: { hero: null, hero_phone: null, live: null, assignments: null },
  practice: { average: 80, subjects: [{ subject: 'Biology', score: 80 }] },
};
jest.mock('./home-api', () => ({ useLearnerHome: () => ({ data: mockHome }), useSetTermTarget: () => ({ mutateAsync: jest.fn() }) }));
jest.mock('@/lib/lessons/queries', () => ({
  useLiveSessions: () => ({ data: [{ id: 1, lesson: 5, title: 'Fractions with the school', hostName: 'Tessa', status: 'scheduled', scheduled_start: mockSoon, duration_minutes: 40, meeting_link: '', replay_url: null }] }),
  useLessons: () => ({ data: [] }),
  useOpenLiveRoom: () => ({ open: jest.fn() }),
}));
jest.mock('@/lib/reports/queries', () => ({ useMySubjectMarks: () => ({ data: [] }) }));
jest.mock('@/lib/inbox/queries', () => ({ useInbox: () => ({ data: [] }), useUnreadCount: () => ({ data: 0 }) }));
jest.mock('@/features/learner/assignments/work-api', () => ({ useHomeWork: () => ({ data: [] }) }));
jest.mock('@/features/learner/subjects/subjects-api', () => ({ useSubjectLibrary: () => ({ data: { context: { ready: true } } }) }));
jest.mock('./LiveSuggestionsCard', () => ({ LiveSuggestionsCard: () => null }));

afterEach(() => setLearnerContext(null));

it("shows the school's next live class in school work", async () => {
  setLearnerContext('school');
  await render(<LiveDashboard firstName="Diana" />);
  expect(screen.queryAllByText(/Fractions with the school/).length).toBeGreaterThan(0);
  await screen.unmount();
});

it("leaves the school's live classes out of own study and shows the practice average", async () => {
  setLearnerContext('personal');
  await render(<LiveDashboard firstName="Diana" />);
  expect(screen.queryByText(/Fractions with the school/)).toBeNull();
  expect(screen.queryAllByText(/80%/).length).toBeGreaterThan(0);
  await screen.unmount();
});
