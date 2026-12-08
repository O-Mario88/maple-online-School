/**
 * Maple Command's Corporate Expenses on Maple's real bills: the figures, the bills waiting for approval and every
 * bill, on a desk and a phone; approving, rejecting, paying and recording a bill through the API, with its refusals
 * shown in the dialog; and the loading, failed and empty states. The design's budget, recurring bills and export
 * aren't drawn: nothing stores them.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { ExpensesApi } from './expenses-data';
import { EXPENSES_API } from './expenses-sample';

const mockRefetch = jest.fn();
const mockActions = { record: jest.fn(), approve: jest.fn(), pay: jest.fn(), reject: jest.fn() };
let mockQuery: { data?: ExpensesApi; isError: boolean } = { isError: false };
jest.mock('./expenses-api', () => ({
  useMapleExpenses: () => ({ ...mockQuery, refetch: mockRefetch }),
  useExpenseActions: () => mockActions,
}));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LiveExpenses } from './ExpensesScreen';

const EMPTY: ExpensesApi = { ...EXPENSES_API, expenses: [], payable: { total: 0, overdue: 0, due_week: 0, due_month: 0 }, year: { count: 0, spent: 0, paid: 0 }, by_category: [], by_month: [] };

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide = true) => render(wrap(<LiveExpenses title="Corporate Expenses" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

describe('Maple Command’s Corporate Expenses', () => {
  beforeEach(() => {
    mockQuery = { data: EXPENSES_API, isError: false };
    mockRefetch.mockReset();
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue(undefined);
  });

  it.each([true, false])('shows the figures, what waits for approval and every bill (desk %s)', async (wide) => {
    await draw(wide);
    // The phone's figure tiles shorten long money ("UGX 98.9M").
    expect(screen.getAllByText(wide ? 'UGX 98,900,000' : 'UGX 98.9M').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amazon Web Services').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Office & Admin Expenses/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rejected').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Review EXP-2026-1843' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay EXP-2026-1842' })).toBeTruthy();
    expect(screen.queryByText(/Budget|Recurring|Export|Register Invoice/)).toBeNull();
  });

  it('names each receipt mark as an image, so the label is allowed on it', async () => {
    await draw();
    expect(screen.getAllByRole('image', { name: 'Receipt attached' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('image', { name: 'No receipt' }).length).toBeGreaterThan(0);
  });

  it('approves a bill as the signed-in admin and shows the API’s refusal', async () => {
    mockActions.approve.mockResolvedValueOnce('The person who recorded a bill cannot approve it.');
    await draw();
    await press('Review EXP-2026-1843');
    expect(screen.getByText(/Dec 7, 2026 – Approved by Denis Okello/)).toBeTruthy();
    await press('Apply');
    expect(mockActions.approve).toHaveBeenCalledWith('EXP-2026-1843');
    expect(screen.getByText('The person who recorded a bill cannot approve it.')).toBeTruthy();
  });

  it('rejects a bill only with a reason', async () => {
    await draw();
    await press('Review EXP-2026-1843');
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Reject' })));
    await press('Apply');
    expect(screen.getByText('Give the reason for rejecting it.')).toBeTruthy();
    expect(mockActions.reject).not.toHaveBeenCalled();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason (for rejections)'), 'Duplicate of INV-4410'));
    await press('Apply');
    expect(mockActions.reject).toHaveBeenCalledWith('EXP-2026-1843', 'Duplicate of INV-4410');
  });

  it('pays an approved bill', async () => {
    await draw(false);
    await press('Pay EXP-2026-1842');
    await press('Apply');
    expect(mockActions.pay).toHaveBeenCalledWith('EXP-2026-1842');
  });

  it('records a bill with its category, cost centre, amount, due date and receipt', async () => {
    await draw();
    await press('Record Expense');
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Description'), 'Team offsite – venue');
      fireEvent.changeText(screen.getByLabelText('Vendor'), 'Speke Resort');
      fireEvent.changeText(screen.getByLabelText('Amount (UGX)'), '9,600,000');
      fireEvent.changeText(screen.getByLabelText('Due date (YYYY-MM-DD)'), '2026-12-31');
      fireEvent.press(screen.getByRole('radio', { name: 'People & Culture' }));
      fireEvent.press(screen.getByRole('radio', { name: 'Yes – receipt or invoice attached' }));
    });
    await press('Record Expense');
    expect(mockActions.record).toHaveBeenCalledWith({
      description: 'Team offsite – venue', vendor: 'Speke Resort', category: 'Cloud & Infra', cost_centre: 'People & Culture',
      amount_ugx: 9_600_000, due_on: '2026-12-31', receipt: true,
    });
  });

  it('says when Maple has recorded no bills yet', async () => {
    mockQuery = { data: EMPTY, isError: false };
    await draw();
    expect(screen.getByText('No bills recorded yet')).toBeTruthy();
  });

  it('waits while loading, and offers to try again when the bills don’t load', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s expenses')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load Maple’s expenses.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
