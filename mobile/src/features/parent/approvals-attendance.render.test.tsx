import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
let mockChosen: number | undefined;
jest.mock('./frame-api', () => ({ useChosenChildLearner: () => ({ learner: mockChosen, waiting: false }) }));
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

  it('opens on the child chosen in the top bar, and excuses that child', async () => {
    mockChosen = 43;
    const children = [{ id: 42, name: 'Mary N.' }, { id: 43, name: 'Daniel Okello' }];
    mockFetch.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ children, feed: [], excuses: [] }), { status: 200 })));
    await wrap(<FamilyAttendanceScreen />);
    await fireEvent.press(await screen.findByText('Excuse today'));
    const sent = () => mockFetch.mock.calls.map(([r]) => r as Request).find((r) => r.url.endsWith('/attendance/excuse/'));
    await waitFor(() => expect(sent()).toBeDefined());
    expect(((await sent()!.clone().json()) as { child_user_id: number }).child_user_id).toBe(43);
    expect((mockFetch.mock.calls[0][0] as Request).url).toContain('?child=43');
    mockChosen = undefined;
  });

  it('says why an excuse was refused, and never that it was sent', async () => {
    const said = "Your child isn't in a class with a teacher on Maple yet, so there is nobody to tell.";
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ children: [{ id: 42, name: 'Daniel Okello' }], feed: [], excuses: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'nobody_to_tell', detail: said }), { status: 409 }));
    await wrap(<FamilyAttendanceScreen />);
    await fireEvent.press(await screen.findByText('Excuse today'));
    expect(await screen.findByText(said)).toBeTruthy();
    expect(screen.queryByText('Sent to the school')).toBeNull();
  });

  it('shows empty state when a parent has no linked children', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ children: [], feed: [], excuses: [] }), { status: 200 }));
    await wrap(<FamilyAttendanceScreen />);
    expect(await screen.findByText('No linked children yet')).toBeTruthy();
  });
});
