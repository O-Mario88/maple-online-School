/** Marking opened with no work named opens on the work with most waiting, and stays on it as its last mark is sent. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LiveTeacherGradingScreen } from './TeacherGradingScreen';
import { TEACHER_GRADING_KEY } from './grading-api';

const mockGet = jest.fn();
jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), api: { GET: (...a: unknown[]) => mockGet(...a), POST: jest.fn(async () => ({ data: {} })) } }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const work = (id: number, title: string) => ({ id, title, instructions: '', max_score: 20, due_at: null, total_submissions: 1, graded_count: 0, paper: null, peer_review: false });
const PAPER = work(1, 'The set paper');
const OTHER = work(2, 'Other work');
/** The server's answer: the work asked for, or the one with most waiting. */
let mostWaiting = 1;
const answer = (asked?: number) => {
  const active = (asked ?? mostWaiting) === 1 ? PAPER : OTHER;
  return { data: { assignments: [PAPER, OTHER], active_assignment: active, counts: { to_grade: 0, graded: 1, total: 1, waiting: 0 }, submissions: [], assistant: false } };
};

it('stays on the work it opened with once nothing there waits any more', async () => {
  mockGet.mockImplementation(async (path: string, o?: { params?: { query?: { assignment?: number } } }) =>
    path === '/api/v1/teacher/grading/' ? answer(o?.params?.query?.assignment) : { data: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <LiveTeacherGradingScreen embedded />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText(/^The set paper · /)).toBeTruthy();
  const asked = () => mockGet.mock.calls.filter(([path]) => path === '/api/v1/teacher/grading/').length;
  expect(asked()).toBe(1);

  mostWaiting = 2;
  await act(async () => {
    await client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY });
    await new Promise((redrawn) => setTimeout(redrawn, 50));
  });
  expect(asked()).toBeGreaterThan(1);
  expect(screen.getByText(/^The set paper · /)).toBeTruthy();
  expect(screen.queryByText(/^Other work · /)).toBeNull();
  await screen.unmount();
});
