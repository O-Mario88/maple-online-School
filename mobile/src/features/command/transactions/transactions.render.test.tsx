/**
 * Maple Command's Payment Transactions Centre in a real build is the design's own page (TransactionsDesk /
 * TransactionsPhone, frame and all) on Maple's payments from the Go API: its tiles, filters, table, chart, provider
 * split and insights; and every control goes to the API: recording money received outside the gateways, refunding,
 * asking a failed payment again, emailing a receipt, and the CSV export, with the API's refusals shown where the
 * design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { TransactionsApi } from './transactions-data';
import { TRANSACTIONS_API } from './transactions-sample';

const mockRefetch = jest.fn();
const mockActions = { record: jest.fn(), refund: jest.fn(), decideRefund: jest.fn(), retry: jest.fn(), receipt: jest.fn() };
let mockQuery: { data?: TransactionsApi; isError: boolean } = { isError: false };
jest.mock('./transactions-api', () => ({
  ...jest.requireActual('./transactions-api'),
  useCommandTransactions: () => ({ ...mockQuery, refetch: mockRefetch }),
  useTransactionActions: () => mockActions,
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
import { LiveTransactions } from './LiveTransactions';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveTransactions title="Payment Transactions Centre" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));
const open = (name: string) => act(async () => fireEvent.press(screen.getAllByText(name)[0]));

describe('Maple Command’s Payment Transactions Centre on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: TRANSACTIONS_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({});
  });

  it('draws the design’s page, frame and all, on Maple’s payments', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    for (const text of ['Payment Transactions Centre', 'UGX 4,862,750,000', '4,723', '96.8%', 'Transactions (4,878)', 'Green Valley School', 'TRX-7A61B9E2', 'Dec 9, 2026, 08:47 AM', 'Manual', 'Nov 9 – Dec 9, 2026', 'Payments by Provider', '96.8% payment success rate', '↑ +1.6 pp', 'MRR from subscriptions: UGX 468,750,000', '↑ +8.4%']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText('Parent – Grace N.')).toBeNull(); // before the window
  });

  it('draws the phone page with the payments as cards', async () => {
    await draw(false);
    expect(screen.getByText('Payment Metrics')).toBeTruthy();
    expect(screen.getAllByText('Hope Primary School').length).toBeGreaterThan(0);
  });

  it('records money received outside the gateways through the API', async () => {
    await draw();
    await press('Record Manual Payment');
    await type('Reference', 'BNK-20261209-118');
    await type('Received from', 'Kololo Secondary School');
    await type('Amount (UGX)', '2500000');
    await press('Record Payment');
    expect(mockActions.record).toHaveBeenCalledWith({ reference: 'BNK-20261209-118', customer: 'Kololo Secondary School', amount: 2_500_000, provider: 'Bank Transfer' });
    expect(mockToast).toHaveBeenCalledWith('UGX 2,500,000 from Kololo Secondary School recorded.');
  });

  it('refunds through the API and shows its refusal in the dialog', async () => {
    mockActions.refund.mockResolvedValueOnce({ error: 'The payment provider didn’t take the refund. Try again shortly.' });
    await draw();
    await open('Amina N.');
    await type('Refund amount (UGX)', '20000');
    await type('Reason', 'Duplicate charge');
    await press('Apply');
    expect(screen.getByText('The payment provider didn’t take the refund. Try again shortly.')).toBeTruthy();
    await press('Apply');
    expect(mockActions.refund).toHaveBeenLastCalledWith(expect.objectContaining({ apiId: 2 }), 20_000, 'Duplicate charge');
    expect(mockToast).toHaveBeenCalledWith('Refund of UGX 20,000 to Amina N. is awaiting a second admin\'s approval.');
  });

  it('shows a refund awaiting a second admin and approves it through the API', async () => {
    const [first, amina, ...rest] = TRANSACTIONS_API.transactions;
    const waiting = { ...amina, pending_refund: { id: 7, amount_ugx: 20_000, reason: 'Duplicate charge', requested_by: 'Sarah K.', requested_at: '2026-12-09T09:00:00Z' } };
    mockQuery = { data: { ...TRANSACTIONS_API, transactions: [first, waiting, ...rest] }, isError: false };
    await draw();
    expect(screen.getAllByText('Awaiting 2nd').length).toBeGreaterThan(0);
    await open('Amina N.');
    expect(screen.getAllByText(/refund of UGX 20,000 asked by Sarah K\. \(Duplicate charge\)/).length).toBeGreaterThan(0);
    await pick('Approve refund');
    await press('Apply');
    expect(mockActions.decideRefund).toHaveBeenLastCalledWith(expect.objectContaining({ apiId: 2, awaiting: { id: 7, amount: 20_000, reason: 'Duplicate charge', by: 'Sarah K.' } }), true);
    expect(mockToast).toHaveBeenCalledWith('UGX 20,000 refunded to Amina N. through Paystack.');
  });

  it('asks a failed payment again and emails a receipt through the API', async () => {
    await draw();
    await open('Amina N.');
    await pick('Retry payment');
    await press('Apply');
    expect(screen.getByText('Only failed payments can be retried.')).toBeTruthy();
    expect(mockActions.retry).not.toHaveBeenCalled();
    await pick('Send receipt');
    await press('Apply');
    expect(mockActions.receipt).toHaveBeenCalledWith(expect.objectContaining({ id: 'TRX-7A61B9E2' }));
    expect(mockToast).toHaveBeenCalledWith('Receipt for TRX-7A61B9E2 emailed to Amina N.');
  });

  it('opens a saved view and exports what is shown', async () => {
    await draw();
    await press('Saved Views');
    await pick('Mobile Money only');
    await press('Open View');
    expect(mockToast).toHaveBeenCalledWith('Mobile Money only opened.');
    expect(screen.queryByText('Green Valley School')).toBeNull();
    await press('Clear filters');
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-transactions-2026-12-09.csv', expect.stringContaining('TRX-9F72D3A1'));
  });

  it('keeps the frame and offers to try again when the payments don’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load Maple’s payments.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
