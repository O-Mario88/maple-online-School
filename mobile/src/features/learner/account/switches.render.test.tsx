import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockPut = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { PUT: (...args: unknown[]) => mockPut(...args) } }));

// eslint-disable-next-line import/first -- load after mocks
import { useSaveSwitches } from './account-api';

const off = { low_data: false, wifi_only_downloads: true, study_reminders: false, squad_leaderboard: true, sms_from_teachers: false };
const account = { full_name: 'Daniel Okello', school: null, learner_id: null, guardian: null, phone: null, daily_goal_minutes: 30, study_time: 'after_school', settings: off };

async function setUp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(['learner', 'account'], account);
  const failed = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => useSaveSwitches(failed), { wrapper });
  return { client, failed, result };
}

describe('saving the account switches', () => {
  beforeEach(() => mockPut.mockReset());

  it('moves the switch at once and keeps what the API saved', async () => {
    const on = { ...off, study_reminders: true };
    let answer: (v: unknown) => void = () => undefined;
    mockPut.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { client, result } = await setUp();
    await act(async () => result.current.mutate(on));
    await waitFor(() => expect(client.getQueryData<typeof account>(['learner', 'account'])?.settings).toEqual(on));
    expect(mockPut).toHaveBeenCalledWith('/api/v1/learner/account/settings/', { body: on });
    await act(async () => answer({ data: { ...account, settings: on } }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryData<typeof account>(['learner', 'account'])?.settings).toEqual(on);
  });

  it('moves the switch back and says why when the save fails', async () => {
    mockPut.mockResolvedValue({ error: { detail: 'Only learners have these switches.' } });
    const { client, failed, result } = await setUp();
    await act(async () => result.current.mutate({ ...off, sms_from_teachers: true }));
    await waitFor(() => expect(failed).toHaveBeenCalledWith('Only learners have these switches.'));
    expect(client.getQueryData<typeof account>(['learner', 'account'])?.settings).toEqual(off);
  });
});
