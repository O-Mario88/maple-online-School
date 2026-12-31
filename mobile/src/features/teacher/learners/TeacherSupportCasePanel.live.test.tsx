/**
 * In the real app the Intervention Centre's support case and the parent's weekly report show the learner's own record
 * from the API (Edwin, 17 Dec 2026: the learner intelligence figures come from the database), never the design's
 * sample learner.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/api/client', () => ({
  api: { GET: jest.fn(), POST: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn(), PUT: jest.fn() },
  session: { fetch: (req: Request) => mockFetch(req) },
  API_URL: 'http://api.test',
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

// eslint-disable-next-line import/first -- load components after mocks
import { ParentWeeklyReportPanel } from '@/features/parent/academics/ParentWeeklyReportPanel';
// eslint-disable-next-line import/first -- load components after mocks
import { TeacherSupportCasePanel } from './TeacherSupportCasePanel';

const clients: QueryClient[] = [];
afterEach(() => {
  for (const qc of clients) qc.clear();
  clients.length = 0;
  mockFetch.mockReset();
});

function renderWithProviders(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(qc);
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

function answer(body: unknown, ok = true) {
  mockFetch.mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => body });
}

const supportCase = {
  learner_id: 41,
  learner_name: 'Amina Nakato',
  academic_class: 'S2',
  subject_name: 'Chemistry',
  topic_name: 'Acids and Bases',
  topic_mastery_pct: null,
  support_profile: null,
  analytics_pending: true,
  engagement: {
    active_study_minutes: 95,
    books_completed: 0,
    videos_completed: 2,
    videos_total: 7,
    live_classes_attended: 1,
    live_classes_eligible: 3,
    exercises_fully_passed: 0,
    exercises_required: 1,
    assignments_qualifying: 0,
    assignments_required: 1,
    study_squad_meaningful: 0,
  },
  private_notes_exposed: false,
};

test('the support case is the chosen learner’s record from the API', async () => {
  answer(supportCase);
  await renderWithProviders(<TeacherSupportCasePanel learnerId={41} />);

  expect(await screen.findByText('Amina Nakato · Acids and Bases')).toBeTruthy();
  expect(mockFetch.mock.calls[0][0].url).toContain('/api/v1/teacher/learners/41/intelligence/');
  expect(screen.getByText('Not assessed')).toBeTruthy();
  expect(screen.getByText('1h 35m')).toBeTruthy();
  expect(screen.getByText('2/7')).toBeTruthy();
  expect(screen.getByText(/analysis isn’t available right now/i)).toBeTruthy();
  expect(screen.queryByText(/Daniel/)).toBeNull();
});

test('a support case that can’t be read says so rather than showing a sample learner', async () => {
  answer({}, false);
  await renderWithProviders(<TeacherSupportCasePanel learnerId={41} />);

  expect(await screen.findByText(/Couldn’t load this learner’s support case/i)).toBeTruthy();
  expect(screen.queryByText(/Daniel/)).toBeNull();
});

test('the parent’s weekly report is the child’s week from the API', async () => {
  answer({
    child_id: 41,
    weekly_report: {
      title: 'Amina’s Week in Learning',
      academic_class: 'S2',
      achievements: {
        books_completed: 0,
        notes_studied: 2,
        active_learning_minutes: 40,
        videos_completed: 1,
        live_classes_attended: 1,
        live_classes_eligible: 1,
        assignments_passed: 1,
        assignments_awaiting_marking: 0,
        exercises_fully_passed: 0,
        past_papers_passed: 0,
        study_squad_contributions: 0,
        new_skills_mastered: 0,
      },
      academic_improvement: { previous_mastery_pct: 50, current_mastery_pct: 55, delta_pts: 5 },
      parent_message: '',
      suggested_encouragement: '',
      study_squad_summary: 'Nothing confirmed by a teacher yet this week.',
      privacy_notice: 'This summary reflects Maple activity only.',
      analytics_pending: true,
    },
  });
  await renderWithProviders(<ParentWeeklyReportPanel childId={41} />);

  expect(await screen.findByText('Amina’s Week in Learning')).toBeTruthy();
  expect(mockFetch.mock.calls[0][0].url).toContain('/api/v1/parent/children/41/intelligence/');
  expect(screen.getByText(/50% → 55% \(\+5 pts\)/)).toBeTruthy();
  expect(screen.queryByText(/Daniel/)).toBeNull();
});
