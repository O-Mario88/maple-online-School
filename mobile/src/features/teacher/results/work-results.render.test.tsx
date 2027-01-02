/** A piece of work's results as a teacher uses them: check a question, set support and see it followed up, on real answers' shapes. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';

import { classResults as sample } from '../../../../test/class-results';
import { WorkResults } from './WorkResults';

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true, useLocalSearchParams: () => ({}), usePathname: () => '/teach/assignments' }));
const mockPicks: Record<string, (key: string) => void> = {};
jest.mock('@/features/command/users-growth/PickMenu', () => ({
  PickMenu: ({ label, onPick, children }: { label: string; onPick: (key: string) => void; children: React.ReactNode }) => {
    mockPicks[label.split(':')[0]] = onPick;
    return children;
  },
}));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

const test1 = sample.works['work-1'];
const onBack = jest.fn();
const onQuadratics = { ...sample.support[1], topic_id: test1.questions[2].topic_id, outcome_id: test1.questions[2].outcome_id };
const answers = (one: unknown = { data: test1 }) => async (path: string) =>
  path.endsWith('/{key}/') ? one : { data: path.includes('study-options') ? sample.study : { support: [onQuadratics, sample.support[3]] } };

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockImplementation(answers());
});

const draw = (wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide }}>
          <WorkResults work="work-1" back="Back to marking" onBack={onBack} />
        </ShellContext.Provider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

test('one of its classes is read alone, with what was set since on its topics', async () => {
  await draw();
  expect(await screen.findByText('What you set since')).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Quadratic formula, 23 learners, Waiting for the check/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Ratios/ })).toBeNull();
  await act(async () => mockPicks.Class('2'));
  await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/api/v1/teacher/results/{key}/', { params: { path: { key: 'work-1' }, query: { classes: '2' } } }));
});

test('a question that may be at fault is said, opened and passed', async () => {
  mockPut.mockResolvedValue({ data: { ...test1, questions: test1.questions.map((q) => ({ ...q, doubt: null, checked: q.key === 'q5' })) } });
  await draw();
  await screen.findByText('Question 5 may be the problem, not the class.');
  await fireEvent.press(screen.getByRole('button', { name: 'Open question 5' }));
  expect(screen.getByText(/A rectangular garden/)).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('button', { name: 'The question is fine' })[0]);
  await waitFor(() => expect(screen.queryByText('Question 5 may be the problem, not the class.')).toBeNull());
  expect(mockPut).toHaveBeenCalledWith('/api/v1/teacher/results/{key}/questions/{part}/check/', { params: { path: { key: 'work-1', part: 'q5' }, query: {} }, body: { fine: true } });
});

const OWN_RULES = /^These suggestions follow Maple’s own rules, not NCDC or UNEB rules/;
test('the page says whose rules the suggestions follow, once there are any', async () => {
  await draw();
  expect(await screen.findByText(OWN_RULES)).toBeTruthy();
});

test('nobody marked yet is nothing suggested', async () => {
  mockGet.mockImplementation(answers({ data: { ...test1, summary: { ...test1.summary, marked: 0, support: 0, ready: 0 }, results: [] } }));
  await draw();
  await screen.findByText('Nobody is marked on this yet.');
  expect(screen.queryByText(OWN_RULES)).toBeNull();
});

test('support is set once for each thing chosen, and a retry sends the same request', async () => {
  const none = { ...test1, results: test1.results.map((l) => ({ ...l, parts: { ...l.parts, ...(l.percent === null ? {} : { q3: l.id <= 2 ? 20 : 75 }) } })) };
  mockGet.mockImplementation(answers({ data: none }));
  mockPost.mockResolvedValueOnce({ data: { id: 1, version: 1, recipients: 2, excluded: [] } }).mockResolvedValueOnce({ error: { detail: 'Try that again.' } });
  await draw();
  await fireEvent.press(await screen.findByRole('button', { name: 'Set support' }));
  const box = within(screen.getByTestId('drawer-box'));
  await box.findByText('Using the formula');
  await fireEvent.press(box.getByRole('button', { name: 'Set for 2 learners' }));
  await box.findByText('Try that again.');
  mockPost.mockResolvedValueOnce({ data: { id: 1, version: 1, recipients: 2, excluded: [] } }).mockResolvedValueOnce({ data: { id: 2, version: 1, recipients: 1, excluded: [{ learner: 1, name: 'Musa Wafula', reason: 'Already shown' }] } });
  await fireEvent.press(box.getByRole('button', { name: 'Set for 2 learners' }));
  await screen.findByText('1 learner was left out');
  expect(screen.getByText(/Already shown.*Using the formula/)).toBeTruthy();
  const sent = mockPost.mock.calls.map(([, r]) => ({ key: r.params.header['Idempotency-Key'], resource: r.body.resource.kind, learners: r.body.learners, outcome: r.body.competency_id, parents: r.body.tell_parents, skill: r.body.skill }));
  expect(sent.map((s) => s.resource)).toEqual(['video', 'exercise', 'video', 'exercise']);
  expect([sent[2].key, sent[3].key]).toEqual([sent[0].key, sent[1].key]);
  expect(sent[0]).toMatchObject({ learners: [1, 2], outcome: test1.questions[2].outcome_id, parents: true, skill: 'Quadratic formula' });
});

test('a failed read says so, with a way back', async () => {
  mockGet.mockImplementation(answers({ error: { detail: 'That work is not one of yours.' } }));
  await draw(false);
  await screen.findByText('That work is not one of yours.');
  await fireEvent.press(screen.getByRole('button', { name: 'Back to marking' }));
  expect(onBack).toHaveBeenCalled();
});

test('where nobody can be given it, the box says why and lets the teacher choose again', async () => {
  const reason = 'You already set this for this learner.';
  mockPost.mockResolvedValue({ error: { code: 'no_learners', detail: 'None of the chosen learners can receive it.', excluded: [{ learner: 1, name: 'Musa Wafula', workload_minutes: 0, reason }] } });
  await draw();
  await fireEvent.press(await screen.findByRole('button', { name: 'Set support' }));
  const box = within(screen.getByTestId('drawer-box'));
  await box.findByText('Using the formula');
  await fireEvent.press(box.getByRole('button', { name: /^Set for/ }));
  await screen.findByText('Nothing was set.');
  expect(screen.getByText(`Musa Wafula: ${reason}`)).toBeTruthy();
  expect(mockPost).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByRole('button', { name: 'Choose again' }));
  expect(screen.getByText('What to study')).toBeTruthy();
});
