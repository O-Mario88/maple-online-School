/**
 * Maple Command's Data Requests in a real build is the design's own register (DataRequestsDesk / DataRequestsPhone,
 * frame and all) on the Go API: the tiles, tabs and requests come from the API; verifying, approving, rejecting and
 * asking for more information go to the API and say only what it recorded (no email, no file); Columns opens a real
 * dialog; Export saves the requests shown; refresh reloads; and the range asks for its days.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { REQUESTS_API, type RequestsApi } from './requests-sample';

const mockRefetch = jest.fn();
const mockActions = { approve: jest.fn(), reject: jest.fn(), info: jest.fn(), verify: jest.fn() };
const mockRanges: ({ from: string; to: string } | null)[] = [];
let mockQuery: { data?: RequestsApi; isError: boolean } = { isError: false };
jest.mock('./requests-api', () => ({
  ...jest.requireActual('./requests-api'),
  useRequestsPage: (days: { from: string; to: string } | null) => {
    mockRanges.push(days);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useRequestActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Amina Kato', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockSave = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSave(name, csv) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveDataRequests } from './LiveDataRequests';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveDataRequests title="Data Requests" />, wide));
const press = (name: string | RegExp, which: 'first' | 'last' = 'first') =>
  act(async () => {
    const all = screen.getAllByRole('button', { name });
    fireEvent.press(which === 'first' ? all[0] : all[all.length - 1]);
  });
const write = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getByLabelText(label), text));
const settle = () => act(async () => undefined);
const FIRST = 'DRQ-20261026-001';
const answer = (status: string, extra: object = {}) =>
  Promise.resolve({ ref: FIRST, status, identity_verified: true, guardian_verified: true, note: '', retained: [], link_expires: null, audit: 'log_9', ...extra });

describe('Maple Command’s Data Requests on the design’s own register', () => {
  beforeEach(() => {
    mockQuery = { data: REQUESTS_API, isError: false };
    mockRanges.length = 0;
    mockRefetch.mockReset().mockResolvedValue({ isError: false });
    Object.values(mockActions).forEach((f) => f.mockReset());
    mockSave.mockReset().mockResolvedValue(undefined);
    mockToast.mockReset();
  });

  it('draws the API’s tiles, tabs, requests and the first request’s details in the Command frame', async () => {
    await draw();
    expect(screen.getAllByText('Data Requests').length).toBeGreaterThan(0);
    expect(screen.getAllByText('128').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: /Export Requests/ })).toBeTruthy();
    expect(screen.getByText('Oct 26, 2026 14:32 (UTC+3)')).toBeTruthy();
    expect(screen.getByText('Needs verification of parent identity and relationship to student.')).toBeTruthy();
    expect(screen.getByText('Amina Kato')).toBeTruthy();
  });

  it('verifies the guardian through the API', async () => {
    mockActions.verify.mockReturnValue(answer('Pending'));
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Verification' })));
    await press('Verify guardian');
    await settle();
    expect(mockActions.verify).toHaveBeenCalledWith(FIRST, 'guardian');
    expect(mockToast).toHaveBeenCalledWith('Sarah Nankya is marked verified as parent or guardian by you.');
  });

  it('approves through the API and says no email was sent', async () => {
    mockActions.approve.mockReturnValue(answer('Completed', { link_expires: '2026-10-29T12:12:00Z' }));
    await draw();
    await press('Approve & Process Export');
    await settle();
    expect(mockActions.approve).toHaveBeenCalledWith(FIRST);
    expect(mockToast).toHaveBeenLastCalledWith(`${FIRST} approved. Its download window closes 29 Oct 2026 12:12 UTC. No email was sent.`);
  });

  it('rejects with a reason and asks for more information through the API, claiming no message', async () => {
    mockActions.reject.mockReturnValue(answer('Rejected'));
    mockActions.info.mockReturnValue(answer('Under Review'));
    await draw();
    await press('Request More Info');
    await write('Reason', 'Send the birth certificate.');
    await press('Send Request', 'last');
    await settle();
    expect(mockActions.info).toHaveBeenCalledWith(FIRST, 'Send the birth certificate.');
    await press('Reject Request');
    await write('Reason', 'Could not confirm the guardian.');
    await press('Reject Request', 'last');
    await settle();
    expect(mockActions.reject).toHaveBeenCalledWith(FIRST, 'Could not confirm the guardian.');
    expect(mockToast).toHaveBeenLastCalledWith(`${FIRST} rejected. Your reason is kept with the request and in the audit log.`);
    expect(mockToast.mock.calls.flat().join(' ')).not.toMatch(/sent to|has been told|link sent/i);
  });

  it('shows the columns chosen in the Columns dialog', async () => {
    await draw();
    expect(screen.queryByText('Retention holds')).toBeNull();
    await press('Columns');
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Retention holds' })));
    await press('Apply Columns');
    expect(screen.getByText('Retention holds')).toBeTruthy();
    expect(screen.getAllByText('Payment History').length).toBeGreaterThan(0);
  });

  it('saves the requests shown, refreshes, and asks for a chosen range’s days', async () => {
    await draw();
    await press('Export');
    await settle();
    expect(mockSave).toHaveBeenCalledWith(expect.stringMatching(/^data-requests-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('DRQ-20261024-011'));
    await press('Refresh');
    await settle();
    expect(mockRefetch).toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Requests refreshed.');
    await press(/^Period: Oct 1, 2026/);
    expect(mockRanges.at(-1)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('reads phone cards by the words they show', async () => {
    await draw(false);
    expect(screen.getAllByRole('button', { name: /^Sarah Nankya/ }).length).toBeGreaterThan(0);
  });

  it('keeps the frame and offers to try again when the register doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the data requests.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
