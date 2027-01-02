/** The Assessments tab as a teacher uses it: open a piece of work, check a question, and set support, on real answers' shapes. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { classResults as sample } from '@/mock/class-results';

import { filtersIn, type ResultsAt, workHref } from '../students-tabs';
import { LiveAssessmentsTab } from './AssessmentsTab';
import { NO_FILTERS } from './results-data';

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true, useLocalSearchParams: () => ({}), usePathname: () => '/teach/learners' }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

const test1 = sample.works['work-1'];
const at: ResultsAt = { open: '', filters: NO_FILTERS, onFilters: jest.fn(), onOpen: jest.fn(), onBack: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockImplementation(async (path: string) => {
    if (path.endsWith('/{key}/')) return { data: test1 };
    return { data: path.includes('study-options') ? sample.study : sample.results };
  });
});

const draw = (over: Partial<ResultsAt>, wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide }}>
          <LiveAssessmentsTab {...at} {...over} />
        </ShellContext.Provider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

test('the list names each piece of work and opens it', async () => {
  await draw({});
  await fireEvent.press(await screen.findByRole('button', { name: 'End-of-topic test: Quadratic equations, 48 of 50 marked' }));
  expect(at.onOpen).toHaveBeenCalledWith('work-1');
});

test('a level’s streams are asked for together, and the address keeps them', async () => {
  const filters = { ...NO_FILTERS, group: 'level:Senior 3', term: '1' };
  await draw({ filters });
  await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/api/v1/teacher/results/', { params: { query: { classes: '1,2', term: 1 } } }));
  expect(workHref('work-1', filters)).toBe('/teach/learners?tab=assessments&group=level%3ASenior%203&term=1&work=work-1&listed=1');
  expect(filtersIn({ group: 'level:Senior 3', term: '1', tab: 'assessments' })).toEqual(filters);
});

test('a question that may be at fault is said, opened and passed', async () => {
  mockPut.mockResolvedValue({ data: { ...test1, questions: test1.questions.map((q) => ({ ...q, doubt: null, checked: q.key === 'q5' })) } });
  await draw({ open: 'work-1' });
  await screen.findByText('Question 5 may be the problem, not the class.');
  await fireEvent.press(screen.getByRole('button', { name: 'Open question 5' }));
  expect(screen.getByText(/A rectangular garden/)).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('button', { name: 'The question is fine' })[0]);
  await waitFor(() => expect(screen.queryByText('Question 5 may be the problem, not the class.')).toBeNull());
  expect(mockPut).toHaveBeenCalledWith('/api/v1/teacher/results/{key}/questions/{part}/check/', { params: { path: { key: 'work-1', part: 'q5' }, query: {} }, body: { fine: true } });
});

test('support is set once for each thing chosen, and a retry sends the same request', async () => {
  const none = { ...test1, results: test1.results.map((l) => ({ ...l, parts: { ...l.parts, ...(l.percent === null ? {} : { q3: l.id <= 2 ? 20 : 75 }) } })) };
  mockGet.mockImplementation(async (path: string) => ({ data: path.endsWith('/{key}/') ? none : path.includes('study-options') ? sample.study : sample.results }));
  mockPost.mockResolvedValueOnce({ data: { id: 1, version: 1, recipients: 2, excluded: [] } }).mockResolvedValueOnce({ error: { detail: 'Try that again.' } });
  await draw({ open: 'work-1' });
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
  mockGet.mockImplementation(async (path: string) => (path.endsWith('/{key}/') ? { error: { detail: 'That work is not one of yours.' } } : { data: sample.results }));
  await draw({ open: 'work-9' }, false);
  await screen.findByText('That work is not one of yours.');
  await fireEvent.press(screen.getByRole('button', { name: 'All assessments' }));
  expect(at.onBack).toHaveBeenCalled();
});

test('where nobody can be given it, the box says why and lets the teacher choose again', async () => {
  const reason = 'You already set this for this learner.';
  mockPost.mockResolvedValue({ error: { code: 'no_learners', detail: 'None of the chosen learners can receive it.', excluded: [{ learner: 1, name: 'Musa Wafula', workload_minutes: 0, reason }] } });
  await draw({ open: 'work-1' });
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
