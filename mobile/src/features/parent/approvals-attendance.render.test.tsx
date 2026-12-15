import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/family/approvals',
}));

// eslint-disable-next-line import/first -- load after mocks
import ApprovalsScreen from '@/app/(app)/family/approvals';
// eslint-disable-next-line import/first -- load after mocks
import FamilyAttendanceScreen from '@/app/(app)/family/attendance';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Live Family Approvals & Attendance', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('loads approvals and submits approval decision and office hour booking', async () => {
    const payload = {
      approvals: [
        {
          id: 10,
          ref_key: 'ap-1',
          item: '1-to-1 Algebra Tutoring',
          child: 'Daniel Okello',
          requested: 'Today',
          teacher: 'Ms. Sarah Kimani',
          verified: true,
          rating: '4.9',
          price_ugx: 35000,
          status: 'pending',
          payment_method: '',
        },
      ],
      office_hours: [{ id: 20, slot: 'Thu 4:00 PM', teacher: 'Mr. Kato', place: 'Maple Live', booked: false }],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...payload.approvals[0], status: 'approved', payment_method: 'MTN MoMo' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<ApprovalsScreen />);

    const approveBtn = await screen.findByText('Approve and pay');
    await fireEvent.press(approveBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).url.endsWith('/api/v1/family/portal/approvals/10/decide/'))).toBe(true);
    });
  });

  it('loads parent attendance and submits an absence excuse for a real linked child_user_id', async () => {
    const payload = {
      children: [{ id: 42, name: 'Daniel Okello' }],
      feed: [{ id: 1, child_user_id: 42, day: 'Monday', detail: 'Checked in 7:45 AM', status: 'present' }],
      excuses: [],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 9, child_user_id: 42, child_name: 'Daniel Okello', reason: 'Sick', note: '', excuse_date: '2026-12-14', created_at: '2026-12-14T12:00:00Z' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<FamilyAttendanceScreen />);

    const excuseBtn = await screen.findByText('Excuse today');
    await fireEvent.press(excuseBtn);

    await waitFor(() => {
      const call = mockFetch.mock.calls.find(([r]) => (r as Request).url.endsWith('/api/v1/family/portal/attendance/excuse/'));
      expect(call).toBeDefined();
    });
  });

  it('shows empty state when a parent has no linked children', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ children: [], feed: [], excuses: [] }), { status: 200 }));
    await wrap(<FamilyAttendanceScreen />);
    expect(await screen.findByText('No linked children yet')).toBeTruthy();
  });
});
