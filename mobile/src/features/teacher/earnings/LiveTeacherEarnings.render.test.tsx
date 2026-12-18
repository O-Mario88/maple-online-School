/**
 * The real Earnings page shows the teacher's own commitment, standing and leaderboard from the API, and saves the
 * payout preferences and the term goal they set (Edwin, 17 Dec 2026).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

import type { TeacherEarningsApiResponse } from './earnings-data';
import { LiveTeacherEarningsScreen } from './TeacherEarningsScreen';

const mockSave = jest.fn();
const mockDashboard: TeacherEarningsApiResponse = {
  range: 'month',
  summary: {
    currency: 'UGX',
    period_label: 'December 2026',
    total_minor: 2_000_000,
    growth_pct: 0,
    byos_minor: 2_000_000,
    marketplace_minor: 0,
    resources_minor: 0,
    escrow_minor: 0,
    escrow_count: 0,
    unlocked_minor: 2_000_000,
    lifetime_minor: 2_000_000,
    withdrawn_minor: 0,
    resources_sold: 0,
  },
  monthly_bars: [],
  transactions: [],
  payout_methods: [],
  payouts: [],
  impact: {
    commitment_pct: 64,
    live_held: 3,
    live_scheduled: 4,
    live_pct: 75,
    engagement_pct: 67,
    graded: 2,
    graded_on_time: 1,
    on_time_pct: 50,
    classes_taught: 3,
    rank: 2,
    peers: 2,
    achievements: [
      { id: 'consistent', title: 'Consistent Teacher', detail: '3 of 4 live classes held in the last 6 weeks.', icon: 'crown', earned: false },
    ],
    leaderboard: [
      { rank: 1, name: 'Peter Okot', subject: 'S2 Physics', commitment_pct: 100, classes_count: 1, is_me: false },
      { rank: 2, name: 'Sarah N.', subject: 'S3 Mathematics', commitment_pct: 64, classes_count: 1, is_me: true },
    ],
  },
  settings: { term_target_minor: null, auto_withdraw: false, payout_alerts: true, escrow_alerts: true },
};

jest.mock('./earnings-api', () => {
  const idle = { mutateAsync: jest.fn(), isPending: false };
  return {
    useTeacherEarningsApi: () => ({ data: mockDashboard, isPending: false, isError: false }),
    useWithdrawTeacherEarnings: () => idle,
    useAddTeacherPayoutMethod: () => idle,
    useDeleteTeacherPayoutMethod: () => idle,
    useSaveEarningsSettings: () => ({ mutateAsync: (...args: unknown[]) => mockSave(...args), isPending: false }),
    downloadTaxStatement: jest.fn(),
  };
});
jest.mock('@/features/teacher/class-spaces/class-spaces-api', () => ({
  useTeacherClassSpacesApi: () => ({ data: { spaces: [] } }),
}));

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveTeacherEarningsScreen />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockSave.mockReset();
  mockSave.mockResolvedValue({});
});

it("shows the teacher's own commitment and standing, not the design's sample", async () => {
  await draw();
  expect(screen.getByText('Fair')).toBeTruthy();
  expect(screen.getByText("You're ranked 2 of 2 teachers at your school over the last 6 weeks.")).toBeTruthy();
  expect(screen.queryByText('Excellent!')).toBeNull();
  expect(screen.queryByText(/top 10%/)).toBeNull();
  expect(screen.getByText('No goal yet')).toBeTruthy();
});

it('saves a payout preference when its switch is turned', async () => {
  await draw();
  await fireEvent.press(screen.getAllByRole('tab', { name: 'Settings' })[0]);
  await fireEvent(await screen.findByLabelText('Auto-withdraw every Friday'), 'valueChange', true);
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ auto_withdraw: true }));
});

it('saves the term goal the teacher sets', async () => {
  await draw();
  await fireEvent.press(screen.getByLabelText('Set a goal'));
  await fireEvent.changeText(await screen.findByPlaceholderText('e.g. 8,000,000'), '8000000');
  await fireEvent.press(screen.getByText('Save Goal'));
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ term_target_minor: 8_000_000 }));
});
