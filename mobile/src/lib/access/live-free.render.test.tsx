/**
 * Fault A58: once a real learner's free month ended, every paid page sent them to Plans, though the bar and the Plans
 * page promise 5 lessons and 10 past papers a month, 2 live classes a week and every library book.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AccessProvider, useAccess, useCountOpened } from './access-context';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('expo-router', () => ({ useGlobalSearchParams: () => ({}), usePathname: () => '/learn/lesson' }));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ guest: false, joinedFromGuest: false }), useMe: () => ({ data: { memberships: [] }, isPending: false }) }));
jest.mock('@/lib/format/dates', () => ({ ...jest.requireActual('@/lib/format/dates'), schoolDay: () => '2026-12-31' }));
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));

const opens = (over: object = {}) => ({ month: '2026-12', lesson: ['1', '2', '3', '4'], paper: [], set_papers: ['70'], ...over });
const standing = (over: object = {}) => ({ data: { payer: 'learner', phase: 'locked', trial_start: '2026-10-01', trial_ends: '2026-11-01', days_left: 0, plans: [], free_use: opens(), ...over } });

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AccessProvider>{children}</AccessProvider>
    </QueryClientProvider>
  );
  const hook = await renderHook(() => useAccess(), { wrapper });
  await waitFor(() => expect(hook.result.current.access).not.toBeNull());
  return hook;
}

beforeEach(() => jest.clearAllMocks());

test('after the free month the Free plan opens what the page promises', async () => {
  mockGet.mockResolvedValue(standing());
  const { result } = await open();
  expect(result.current.lockFor('/learn/library/abc', 'abc')).toBeNull();
  expect(result.current.lockFor('/learn/lesson', '9')).toBeNull();
  expect(result.current.lockFor('/learn/paper', '12')).toBeNull();
  // The server counts live classes as they are joined, and says so there.
  expect(result.current.lockFor('/learn/live-room')).toBeNull();
  // A course is the catalogue, and a school's class: its page opens, its lessons count.
  expect(result.current.lockFor('/learn/course', '3')).toBeNull();
  expect(result.current.lockFor('/learn/shorts')).toEqual({ reason: 'pay', needs: undefined });
});

test('the fifth lesson is counted by the server once, and the sixth asks for a plan', async () => {
  mockGet.mockResolvedValue(standing());
  mockPost.mockResolvedValue({ data: opens({ lesson: ['1', '2', '3', '4', '9'] }) });
  const { result } = await open();
  await act(async () => result.current.recordFreeOpen('/learn/lesson', '9'));
  await act(async () => result.current.recordFreeOpen('/learn/lesson', '9'));
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith('/api/v1/access/free-opens/', { body: { kind: 'lesson', item: '9' } });
  expect(result.current.lockFor('/learn/lesson', '9')).toBeNull();
  await waitFor(() => expect(result.current.lockFor('/learn/lesson', '10')).toMatchObject({ reason: 'pay' }));
});

test('a paper a teacher set opens and is never counted, nor a page that names nothing', async () => {
  mockGet.mockResolvedValue(standing({ free_use: opens({ paper: Array.from({ length: 10 }, (_, i) => String(i + 1)) }) }));
  const { result } = await open();
  expect(result.current.lockFor('/learn/paper', '70')).toBeNull();
  expect(result.current.lockFor('/learn/paper', '71')).toMatchObject({ reason: 'pay' });
  await act(async () => result.current.recordFreeOpen('/learn/paper', '70'));
  await act(async () => result.current.recordFreeOpen('/learn/lesson'));
  await act(async () => result.current.recordFreeOpen('/learn/live-room'));
  expect(mockPost).not.toHaveBeenCalled();
});

test('when another device used the last one, the page asks for a plan', async () => {
  mockGet.mockResolvedValueOnce(standing()).mockResolvedValue(standing({ free_use: opens({ lesson: ['1', '2', '3', '4', '5'] }) }));
  mockPost.mockResolvedValue({ error: { code: 'used_up', detail: 'You’ve opened your 5 free lessons this month.' } });
  const { result } = await open();
  await act(async () => result.current.recordFreeOpen('/learn/lesson', '9'));
  await waitFor(() => expect(result.current.lockFor('/learn/lesson', '9')).toMatchObject({ reason: 'pay' }));
});

test('a lesson is counted once it has opened, and one that isn’t there uses nothing', async () => {
  mockGet.mockResolvedValue(standing());
  mockPost.mockResolvedValue({ data: opens({ lesson: ['1', '2', '3', '4', '9'] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AccessProvider>{children}</AccessProvider>
    </QueryClientProvider>
  );
  const hook = await renderHook(
    ({ id }: { id: number | null }) => {
      useCountOpened('/learn/lesson', id);
      return useAccess();
    },
    { wrapper, initialProps: { id: null as number | null } },
  );
  await waitFor(() => expect(hook.result.current.access).not.toBeNull());
  expect(mockPost).not.toHaveBeenCalled();
  await hook.rerender({ id: 9 });
  await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/api/v1/access/free-opens/', { body: { kind: 'lesson', item: '9' } }));
});
