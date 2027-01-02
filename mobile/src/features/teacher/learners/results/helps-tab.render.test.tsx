/** The What helps tab as a teacher reads it: marks before and after each kind of study, said with care. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { classResults as sample } from '@/mock/class-results';

import type { HelpsAt } from '../students-tabs';
import { changeWords } from './helps-data';
import { LiveHelpsTab } from './HelpsTab';
import { NO_FILTERS } from './results-data';

const mockGet = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('expo-router', () => ({ router: {}, useIsFocused: () => true, useLocalSearchParams: () => ({}), usePathname: () => '/teach/learners' }));

const answer = (kinds = sample.helps) =>
  mockGet.mockImplementation(async (path: string) => ({ data: path.endsWith('/what-helps/') ? { kinds } : path.endsWith('/outcomes/') ? { topics: sample.topics } : sample.results }));
const asked = () => mockGet.mock.calls.filter(([p]) => String(p).endsWith('/what-helps/'));

const draw = (over: Partial<HelpsAt> = {}, wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide }}>
          <LiveHelpsTab filters={NO_FILTERS} onFilters={jest.fn()} {...over} />
        </ShellContext.Provider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  answer();
});

test.each([true, false])('each kind has its marks before and after, and too few learners have none (wide: %s)', async (wide) => {
  await draw({}, wide);
  expect(await screen.findByLabelText('Video lessons, 18 learners checked, 42% before and 76% after, up 34')).toBeTruthy();
  expect(screen.getByLabelText('Recorded lessons, 3 learners checked. Too few to compare')).toBeTruthy();
  expect(screen.getByText(/doesn’t prove the resource caused them/)).toBeTruthy();
});

test('a topic is asked for by its number, and one the classes don’t have asks for nothing', async () => {
  const topic = sample.topics[1];
  await draw({ filters: { ...NO_FILTERS, topic: topic.name } });
  await waitFor(() => expect(asked()).toHaveLength(1));
  expect(asked()[0][1].params.query).toEqual({ topic: topic.id });
  mockGet.mockClear();
  await draw({ filters: { ...NO_FILTERS, topic: 'Photosynthesis' } });
  expect(await screen.findByText('Nothing to compare with these filters')).toBeTruthy();
  expect(asked()).toHaveLength(0);
});

test('nothing finished and marked again yet says so', async () => {
  answer([]);
  await draw();
  expect(await screen.findByText('Nothing to compare yet')).toBeTruthy();
});

test('a change is said with its sign', () => {
  expect([changeWords(22), changeWords(-5), changeWords(0)]).toEqual(['+22', '−5', 'No change']);
});
