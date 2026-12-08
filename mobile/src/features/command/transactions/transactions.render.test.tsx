/**
 * Maple Command's Payment Transactions Centre on real fee payments: the headline figures, each payment with its
 * school, method, state and receipt, and the loading, failed and empty states, on a desk and a phone. The design's
 * refunds, chargebacks, settlements and reconciliation are not drawn.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { TransactionsApi } from './transactions-data';

const mockRefetch = jest.fn();
let mockQuery: { data?: TransactionsApi; isError: boolean } = { isError: false };
jest.mock('./transactions-api', () => ({ useCommandTransactions: () => ({ ...mockQuery, refetch: mockRefetch }) }));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LiveTransactions } from './TransactionsScreen';

const API: TransactionsApi = {
  currency: 'UGX',
  totals: { collected_minor: 300_000, successful: 1, pending: 0, failed: 1, reversed: 0 },
  transactions: [
    { id: 7, school: 'Kampala Hill School', invoice: 'INV-000007', method: 'cash', provider: '', amount_minor: 300_000, currency: 'UGX', status: 'successful', receipt: 'RCT-000007', failure_reason: '', created_at: '2026-12-01T06:24:00Z', completed_at: '2026-12-01T06:24:00Z' },
    { id: 9, school: 'Gulu Parents School', invoice: 'INV-000009', method: 'airtel_money', provider: 'sandbox', amount_minor: 90_000, currency: 'UGX', status: 'failed', receipt: null, failure_reason: 'The payer declined.', created_at: '2026-12-03T08:00:00Z', completed_at: null },
  ],
};
const EMPTY: TransactionsApi = { currency: 'UGX', totals: { collected_minor: 0, successful: 0, pending: 0, failed: 0, reversed: 0 }, transactions: [] };

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide: boolean) => render(wrap(<LiveTransactions title="Payment Transactions Centre" />, wide));

describe('Maple Command’s Payment Transactions Centre', () => {
  beforeEach(() => {
    mockQuery = { data: API, isError: false };
    mockRefetch.mockReset();
  });

  it.each([true, false])('shows the figures and each payment with its school, method, state and receipt (desk %s)', async (wide) => {
    await draw(wide);
    expect(screen.getByText('Payment Transactions Centre')).toBeTruthy();
    expect(screen.getAllByText('UGX 300,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Kampala Hill School').length).toBeGreaterThan(0);
    expect(screen.getByText(/RCT-000007/)).toBeTruthy();
    expect(screen.getAllByText(/Airtel Money/).length).toBeGreaterThan(0);
    expect(screen.getByText(/The payer declined\./)).toBeTruthy();
    expect(screen.queryByText(/Chargeback|Refund|Reconciliation|Settlement/)).toBeNull();
  });

  it('says when no school has taken a payment yet', async () => {
    mockQuery = { data: EMPTY, isError: false };
    await draw(true);
    expect(screen.getByText('No fee payments yet')).toBeTruthy();
  });

  it('waits while loading, and offers to try again when the payments don’t load', async () => {
    mockQuery = { isError: false };
    await draw(true);
    expect(screen.getByLabelText('Loading payment transactions')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load payment transactions.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
    expect(mockRefetch).toHaveBeenCalled();
  });
});
