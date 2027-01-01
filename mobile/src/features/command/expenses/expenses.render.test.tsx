/**
 * Maple Command's Corporate Expenses in a real build is the design's own page (ExpensesDesk / ExpensesPhone, frame
 * and all) on Maple's bills from the Go API: its tiles, trend, categories, approvals, recurring bills, payables and
 * table; and every control goes to the API: recording a bill, approving, paying and rejecting one, and the export,
 * with the API's refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { billOf, type ExpensesApi } from './expenses-data';
import { EXPENSES_API } from './expenses-sample';

const mockRefetch = jest.fn();
const mockActions = { record: jest.fn(), approve: jest.fn(), pay: jest.fn(), reject: jest.fn() };
let mockQuery: { data?: ExpensesApi; isError: boolean } = { isError: false };
jest.mock('./expenses-api', () => ({
  ...jest.requireActual('./expenses-api'),
  useMapleExpenses: () => ({ ...mockQuery, refetch: mockRefetch }),
  useExpenseActions: () => mockActions,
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

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveExpenses } from './LiveExpenses';

const [PAID, PENDING, APPROVED] = EXPENSES_API.expenses;
const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveExpenses title="Corporate Expenses" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));

describe('Maple Command’s Corporate Expenses on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: EXPENSES_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset();
  });

  // On 1 January the page said "NaN%" of the year's spending was paid and "Infinity%" was still owed.
  it('names no share of the year’s spending before the year’s first expense', async () => {
    mockQuery = { data: { ...EXPENSES_API, year: { ...EXPENSES_API.year, spent: 0, paid: 0, count: 0 } }, isError: false };
    await draw(false);
    expect(screen.getAllByText('Paid Expenses').length).toBeGreaterThan(0);
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
  });

  it('draws the design’s page, frame and all, on Maple’s figures', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    expect(screen.getByText('GA', { includeHiddenElements: true })).toBeTruthy();
    for (const text of ['Corporate Expenses & Accounts Payable', 'UGX 2,846,320,000', 'UGX 534,280,000', 'UGX 3,200,000,000', '88.9%', 'Expense Trend', 'Expenses by Category (YTD)', 'Cloud & Infrastructure', 'AWS Cloud Hosting', 'Accounts Payable Summary', 'Recent Expenses (1,842)']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText('Live Classes – LiveKit (Oct)').length).toBeGreaterThan(0);
  });

  it('draws the phone page with the bills as cards', async () => {
    await draw(false);
    expect(screen.getByText('Expenses at a Glance')).toBeTruthy();
    expect(screen.getAllByText('Software Subscriptions (Figma)').length).toBeGreaterThan(0);
  });

  it('records a bill through the API and shows its reference', async () => {
    mockActions.record.mockResolvedValue({ expense: { ...billOf(PENDING), id: 'EXP-2026-1843' } });
    await draw();
    await press('Record Expense');
    await type('Description', 'Team offsite – venue');
    await type('Vendor', 'Speke Resort');
    await type('Amount (UGX)', '9600000');
    await type('Due date (YYYY-MM-DD)', '2026-12-30');
    await pick('Yes – receipt photo attached');
    await press('Record Expense');
    expect(mockActions.record).toHaveBeenCalledWith({ description: 'Team offsite – venue', category: 'Cloud & Infra', vendor: 'Speke Resort', costCentre: 'Technology', amount: 9_600_000, due: '2026-12-30', receipt: true });
    expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/^EXP-2026-1843 added to accounts payable\./));
  });

  it('keeps the design’s own checks before going to the API', async () => {
    await draw();
    await press('Record Expense');
    await type('Vendor', 'Speke Resort');
    await type('Amount (UGX)', '9600000');
    await press('Record Expense');
    expect(screen.getByText(/Attach the receipt or invoice/)).toBeTruthy();
    expect(mockActions.record).not.toHaveBeenCalled();
  });

  it('approves a bill through the API, as the signed-in admin', async () => {
    mockActions.approve.mockResolvedValue({ expense: { ...billOf(PENDING), status: 'Pending' } });
    await draw();
    await press('Review');
    expect(screen.getAllByRole('radio', { name: 'Grace Admin' })).toHaveLength(1);
    await press('Apply');
    expect(mockActions.approve).toHaveBeenCalledWith(PENDING.ref);
    expect(mockToast).toHaveBeenCalledWith(`${PENDING.ref}: first approval by Grace Admin. A second approver is needed above UGX 10,000,000.`);
  });

  it('shows the API’s refusal where the design shows its own', async () => {
    mockActions.approve.mockResolvedValue({ error: 'The person who recorded a bill cannot approve it.' });
    await draw();
    await press('Review');
    await press('Apply');
    expect(screen.getByText('The person who recorded a bill cannot approve it.')).toBeTruthy();
  });

  it('pays an approved bill through the API', async () => {
    mockActions.pay.mockResolvedValue({ expense: { ...billOf(APPROVED), status: 'Paid' } });
    await draw();
    await press('Make Payment');
    await press('Pay Bill');
    expect(mockActions.pay).toHaveBeenCalledWith(APPROVED.ref, 'Bank Transfer');
    expect(mockToast).toHaveBeenCalledWith(expect.stringMatching(/^Figma Inc\. paid UGX 9,600,000 by Bank Transfer\./));
  });

  it('rejects a bill through the API with its reason', async () => {
    mockActions.reject.mockResolvedValue({ expense: { ...billOf(PENDING), status: 'Rejected' } });
    await draw();
    await press('Review');
    await pick('Reject');
    await type('Reason (for rejections)', 'Duplicate of INV-4410');
    await press('Apply');
    expect(mockActions.reject).toHaveBeenCalledWith(PENDING.ref, 'Duplicate of INV-4410');
  });

  it('exports the bills shown as a CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-expenses-2026-12-08.csv', expect.stringContaining(PAID.description));
  });

  it('keeps the frame while the bills load, and offers to try again when they don’t', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s expenses')).toBeTruthy();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    mockQuery = { isError: true };
    await draw();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
