/** The Outcomes tab as a teacher uses it: from a topic to its outcomes to the learners, then support or a lesson. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { classResults as sample } from '@/mock/class-results';

import { topicHref, type TopicsAt } from '../students-tabs';
import { LiveOutcomesTab } from './OutcomesTab';
import { NO_FILTERS } from './results-data';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true, useLocalSearchParams: () => ({}), usePathname: () => '/teach/learners' }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const quadratics = sample.topics[1];
const at: TopicsAt = { open: 0, filters: NO_FILTERS, onFilters: jest.fn(), onOpen: jest.fn(), onBack: jest.fn() };

const answer = (topics = sample.topics) =>
  mockGet.mockImplementation(async (path: string, { params }: { params: { path?: { topic: number } } }) => {
    if (path.endsWith('/{topic}/')) return { data: topics.find((t) => t.id === params.path?.topic) };
    if (path.endsWith('/outcomes/')) return { data: { topics } };
    return { data: path.includes('study-options') ? sample.study : sample.results };
  });

beforeEach(() => {
  jest.clearAllMocks();
  answer();
});

const draw = (over: Partial<TopicsAt> = {}, wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide }}>
          <LiveOutcomesTab {...at} {...over} />
        </ShellContext.Provider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

test('on a laptop the topic to teach again is open beside the list, and its numbers open the learners', async () => {
  await draw();
  await fireEvent.press(await screen.findByRole('button', { name: /^Solve an equation with the formula\. 12 shown/ }));
  const box = within(screen.getByTestId('drawer-box'));
  expect(box.getAllByText('Needs practice')).toHaveLength(23);
  await fireEvent.press(box.getByRole('button', { name: /^Musa Wafula, Needs practice, from End-of-topic test/ }));
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/learners/progress/1'));
});

test('on a phone the list comes first and a topic opens as a page of its own', async () => {
  await draw({}, false);
  await fireEvent.press(await screen.findByRole('button', { name: 'Quadratic equations, 47%' }));
  expect(at.onOpen).toHaveBeenCalledWith(quadratics.id, true);
  expect(topicHref(quadratics.id, NO_FILTERS)).toBe(`/teach/learners?tab=outcomes&on=${quadratics.id}&listed=1`);
  expect(screen.queryByText('Set support')).toBeNull();
});

test('support opens on the outcome most learners need practice on, for those learners', async () => {
  mockPost.mockResolvedValue({ data: { id: 1, version: 1, recipients: 23, excluded: [] } });
  await draw();
  await fireEvent.press(await screen.findByRole('button', { name: 'Set support' }));
  const box = within(screen.getByTestId('drawer-box'));
  await box.findByText('Using the formula');
  await fireEvent.press(box.getByRole('button', { name: 'Set for 23 learners' }));
  await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(2));
  expect(mockPost.mock.calls[0][1].body).toMatchObject({ skill: 'Quadratic equations', competency_id: quadratics.outcomes[2].id });
  expect(mockPost.mock.calls[0][1].body.learners).toHaveLength(23);
});

test('a revision lesson opens in the calendar with the topic in its title', async () => {
  await draw({ filters: { ...NO_FILTERS, group: 'class:2' } });
  await fireEvent.press(await screen.findByRole('button', { name: 'Plan a revision lesson' }));
  expect(mockPush).toHaveBeenCalledWith('/teach/calendar?modal=schedule&title=Revision%3A%20Quadratic%20equations&class=2');
});

test('topics nobody is assessed on are kept apart and never called low', async () => {
  answer([{ ...quadratics, tried: 0, assessed: 0, average: null, band: 'unknown' }]);
  await draw();
  await screen.findByText(/Nobody is assessed on any of these topics yet/);
  await fireEvent.press(screen.getByRole('button', { name: 'Show 1 topic not assessed yet' }));
  expect(screen.getByText('Not assessed yet')).toBeTruthy();
});

test('a failed read says so, with a way back', async () => {
  mockGet.mockImplementation(async (path: string) => (path.endsWith('/{topic}/') ? { error: { detail: 'That topic isn’t one of the class’s.' } } : { data: path.endsWith('/outcomes/') ? { topics: sample.topics } : sample.results }));
  await draw({ open: 9 }, false);
  await screen.findByText('That topic isn’t one of the class’s.');
  await fireEvent.press(screen.getByRole('button', { name: 'All topics' }));
  expect(at.onBack).toHaveBeenCalled();
});
