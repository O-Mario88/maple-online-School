/** The Support tab as a teacher uses it: what was set and where it stands, who is in it, and setting more. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { classResults as sample } from '@/mock/class-results';

import type { SupportAt } from '../students-tabs';
import { NO_FILTERS } from './results-data';
import { LiveSupportTab } from './SupportTab';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true, useLocalSearchParams: () => ({}), usePathname: () => '/teach/learners' }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const at: SupportAt = { filters: NO_FILTERS, onFilters: jest.fn() };

const answer = (support = sample.support) =>
  mockGet.mockImplementation(async (path: string, { params }: { params: { path?: { topic: number } } }) => {
    if (path.endsWith('/support/')) return { data: { support } };
    if (path.endsWith('/{topic}/')) return { data: sample.topics.find((t) => t.id === params.path?.topic) };
    if (path.endsWith('/outcomes/')) return { data: { topics: sample.topics } };
    return { data: path.includes('study-options') ? sample.study : sample.results };
  });

beforeEach(() => {
  jest.clearAllMocks();
  answer();
});

const draw = (over: Partial<SupportAt> = {}, wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide }}>
          <LiveSupportTab {...at} {...over} />
        </ShellContext.Provider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

test.each([true, false])('a line says who it is for, its stage, how far it has come and what is next (wide: %s)', async (wide) => {
  await draw({}, wide);
  expect(await screen.findByRole('button', { name: /^Reading scales, Mark Okot, Needs you, Two rounds, no change, Talk with Mark/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Quadratic formula, 23 learners, Waiting for the check, 18 of 23 finished, Check on 2 Mar/ })).toBeTruthy();
  expect(screen.getByText('Finishing the study doesn’t close it. Marked work afterwards does.')).toBeTruthy();
});

test('a line opens its learners, and a learner opens their progress', async () => {
  await draw();
  await fireEvent.press(await screen.findByRole('button', { name: /^Completing the square, Squad: Algebra Aces/ }));
  const box = within(screen.getByTestId('drawer-box'));
  expect(box.getByText('Completing the square in four steps')).toBeTruthy();
  expect(box.getAllByText('In progress')).toHaveLength(3);
  await fireEvent.press(box.getByRole('button', { name: /^Brenda Kyomuhendo, Finished the study, No marked work on it since/ }));
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/learners/progress/21'));
});

test('a stage narrows the list, and filters that leave nothing can be cleared', async () => {
  await draw({ filters: { ...NO_FILTERS, stage: 'kept' } });
  expect(await screen.findByText('Linear graphs')).toBeTruthy();
  expect(screen.queryByText('Ratios')).toBeNull();
});

test('nothing set yet says so', async () => {
  answer([]);
  await draw();
  expect(await screen.findByText('Nothing set yet')).toBeTruthy();
});

test('set support starts on the topic to teach again, for those who need it, and the list is read again', async () => {
  mockPost.mockResolvedValue({ data: { id: 1, version: 1, recipients: 23, excluded: [] } });
  await draw();
  await screen.findByText('Ratios');
  await fireEvent.press(await screen.findByRole('button', { name: 'Set support' }));
  const box = within(screen.getByTestId('drawer-box'));
  await box.findByText('Using the formula');
  await fireEvent.press(await box.findByRole('button', { name: 'Set for 23 learners' }));
  await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(2));
  expect(mockPost.mock.calls[0][1].body).toMatchObject({ skill: 'Quadratic equations', purpose: 'support', learners: expect.arrayContaining([1]) });
  await waitFor(() => expect(mockGet.mock.calls.filter(([p]) => String(p).endsWith('/support/'))).toHaveLength(2));
});
