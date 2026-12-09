/**
 * Maple Command's Teacher Payout Approvals, Disbursals & Dispute Center in a real build is the design's own page
 * (PayoutsDesk / PayoutsPhone, frame and all) on the payouts from the Go API: its tiles, tabs, queue, summary,
 * transfers, retries and disputes; and every control goes to the API: approving one payout or several, holding and
 * rejecting, scheduling the evening run, retrying a transfer, moving a dispute on, and the CSV export, with the API's
 * refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { PayoutsApi } from './payouts-data';
import { PAYOUTS_API } from './payouts-sample';

const mockRefetch = jest.fn();
const mockActions = { approve: jest.fn(), decide: jest.fn(), approveMany: jest.fn(), disburse: jest.fn(), retry: jest.fn(), advanceDispute: jest.fn() };
let mockQuery: { data?: PayoutsApi; isError: boolean } = { isError: false };
jest.mock('./payouts-api', () => ({
  ...jest.requireActual('./payouts-api'),
  usePayoutsPage: () => ({ ...mockQuery, refetch: mockRefetch }),
  usePayoutActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LivePayouts } from './LivePayouts';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LivePayouts title="Teacher Payouts" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const tab = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('tab', { name }).at(-1)!));
const review = (row: number) => act(async () => fireEvent.press(screen.getAllByRole('button', { name: 'Review' })[row]));

describe('Maple Command’s Teacher Payouts on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: PAYOUTS_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    Object.values(mockActions).forEach((f) => f.mockReset());
  });

  it('draws the API’s figures, queue, summary, transfers, retries and disputes in the design', async () => {
    await draw();
    expect(screen.getByText('Teacher Payout Approvals, Disbursals & Dispute Center')).toBeTruthy();
    expect(screen.getAllByText('12,480').length).toBeGreaterThan(0);
    expect(screen.getAllByText('UGX 1.84B').length).toBeGreaterThan(0);
    expect(screen.getByText('UGX 213M')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Disbursement Tracking, 11872' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Retry Queue, 187' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Approval Queue 3' })).toBeTruthy();
    expect(screen.getByText('Sarah Namubiru')).toBeTruthy();
    expect(screen.getByText('PAY-20261208-001')).toBeTruthy();
    expect(screen.getByText('Dec 9, 10:00 AM · Retry')).toBeTruthy();
    expect(screen.getByText('Manual review')).toBeTruthy();
    expect(screen.getByText('DS-20261209-001')).toBeTruthy();
    expect(screen.getByText('Dec 1, 2026 – Dec 31, 2026')).toBeTruthy();
  });

  it('shows the refunds from the API in the Refunds tab', async () => {
    await draw();
    await tab(/^Refunds/);
    expect(screen.getByText('42 refunds this month: 31 completed, 8 processing, 3 waiting on the bank.')).toBeTruthy();
  });

  it('opens the refunds when asked to process one', async () => {
    await draw();
    await press('Process Refund');
    expect(screen.getByText('42 refunds this month: 31 completed, 8 processing, 3 waiting on the bank.')).toBeTruthy();
    expect(mockToast).toHaveBeenCalledWith('Refunds come out of teacher escrow first; pick a dispute or transaction to refund.');
  });

  it('approves a payout as the signed-in admin through the API, and says when a second admin is needed', async () => {
    mockActions.approve.mockResolvedValue({ status: 'Awaiting 2nd' });
    await draw();
    await review(0);
    await press('Approve');
    expect(mockActions.approve).toHaveBeenCalledWith(expect.objectContaining({ id: 'PO-1001' }), 'Grace Admin');
    expect(mockToast).toHaveBeenCalledWith('Sarah Namubiru: first approval recorded. A second admin must approve (≥ UGX 2,000,000 or high risk).');
  });

  it('shows the API’s refusal', async () => {
    mockActions.approve.mockResolvedValue({ error: 'You approve as yourself. Mary N. has to sign in to approve.' });
    await draw();
    await review(0);
    await press('Approve');
    expect(mockToast).toHaveBeenLastCalledWith('You approve as yourself. Mary N. has to sign in to approve.');
  });

  it('holds and rejects a payout through the API', async () => {
    mockActions.decide.mockResolvedValue({ status: 'Held' });
    await draw();
    await review(1);
    await press('Hold');
    expect(mockActions.decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'PO-1004' }), 'Held');
    expect(mockToast).toHaveBeenCalledWith("Peter Atim's payout is on hold; the teacher is told it is under review.");
    await review(1);
    await press('Reject');
    expect(mockActions.decide).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'PO-1004' }), 'Rejected');
  });

  it('approves the ticked payouts at once', async () => {
    mockActions.approveMany.mockResolvedValue({ approved: 1, waiting: 1, skipped: 0 });
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Select row 1' })));
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Select row 2' })));
    await press('Approve Selected (2)');
    expect(mockActions.approveMany).toHaveBeenCalledWith(['PO-1001', 'PO-1004'], 'Grace Admin');
    expect(mockToast).toHaveBeenCalledWith('1 approved, 1 waiting for a second admin.');
  });

  it('schedules the evening run, retries a transfer and moves a dispute on through the API', async () => {
    mockActions.disburse.mockResolvedValue({ scheduled: 4 });
    mockActions.retry.mockResolvedValue({ attempts: 3, status: 'Scheduled', waitMinutes: 30 });
    mockActions.advanceDispute.mockResolvedValue({ status: 'Under Review' });
    await draw();
    await press('Schedule Disbursement');
    expect(mockToast).toHaveBeenCalledWith('4 approved payouts scheduled for the 6:00 PM MoMo and bank runs.');
    await press('Dec 9, 10:00 AM · Retry TXN-784532 now');
    expect(mockActions.retry).toHaveBeenCalledWith('TXN-784532');
    expect(mockToast).toHaveBeenCalledWith('TXN-784532 retry 3/3 scheduled in 30 minutes.');
    await press('DS-20261209-001: Open. Move to next step');
    expect(mockActions.advanceDispute).toHaveBeenCalledWith('DS-20261209-001');
    expect(mockToast).toHaveBeenCalledWith('DS-20261209-001: Under Review.');
  });

  it('says when nothing is approved for the run', async () => {
    mockActions.disburse.mockResolvedValue({ error: 'Nothing approved yet to disburse.' });
    await draw();
    await press('Schedule Disbursement');
    expect(mockToast).toHaveBeenCalledWith('Nothing approved yet to disburse.');
  });

  it('exports the queue as CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-payouts-2026-12-09.csv', expect.stringContaining('PO-1001,Sarah Namubiru'));
    expect(mockToast).toHaveBeenCalledWith('Payouts exported: 3 payouts (CSV).');
  });

  it('approves from a phone card', async () => {
    mockActions.approve.mockResolvedValue({ status: 'Approved' });
    await draw(false);
    expect(screen.getByText('Teacher Payouts')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getAllByRole('button', { name: 'Approve' })[1]));
    expect(mockActions.approve).toHaveBeenCalledWith(expect.objectContaining({ id: 'PO-1004' }), 'Grace Admin');
    expect(mockToast).toHaveBeenCalledWith('Peter Atim: UGX 950,000 approved and queued for disbursement.');
  });

  it('keeps the frame and offers to try again when the page doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the payouts.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
