/**
 * Maple Command's Subscriptions on real plans and payers: the counts, each plan and who pays for it, each
 * payer's standing, and the loading, failed and empty states, on a desk and a phone. The design's actions
 * (creating subscriptions, changing plans, retrying failed payments) have nothing behind them and are not drawn.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { SubscriptionsApi } from './subscriptions-data';

const mockRefetch = jest.fn();
let mockQuery: { data?: SubscriptionsApi; isError: boolean } = { isError: false };
jest.mock('./subscriptions-api', () => ({ useCommandSubscriptions: () => ({ ...mockQuery, refetch: mockRefetch }) }));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LiveSubscriptions } from './SubscriptionsScreen';

const API: SubscriptionsApi = {
  today: '2026-12-08',
  counts: { trial: 12, paid: 3, locked: 2 },
  subscriptions: [
    { id: 1, payer: 'learner', name: 'Daniel Okello', plan: 'Pro Study Pass', phase: 'paid', trial_ends: '2026-10-01', paid_until: '2026-12-28' },
    { id: 2, payer: 'school', name: 'Kampala Hill School', plan: '', phase: 'trial', trial_ends: '2027-01-05', paid_until: '' },
  ],
  plans: [{ id: 'learner-pro', payer: 'learner', name: 'Pro Study Pass', tier: 'pro', monthly_minor: 90_000, currency: 'UGX', active: true, paying: 3 }],
};
const EMPTY: SubscriptionsApi = { today: '2026-12-08', counts: { trial: 0, paid: 0, locked: 0 }, subscriptions: [], plans: [] };

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide: boolean) => render(wrap(<LiveSubscriptions title="Subscription Management" />, wide));

describe('Maple Command’s Subscriptions', () => {
  beforeEach(() => {
    mockQuery = { data: API, isError: false };
    mockRefetch.mockReset();
  });

  it.each([true, false])('shows the counts, the plans and each payer’s standing (desk %s)', async (wide) => {
    await draw(wide);
    expect(screen.getByText('Subscription Management')).toBeTruthy();
    expect(screen.getAllByText('Pro Study Pass').length).toBeGreaterThan(0);
    expect(screen.getByText(/UGX 90,000 a month/)).toBeTruthy();
    expect(screen.getAllByText('Daniel Okello').length).toBeGreaterThan(0);
    expect(screen.getByText('Paid until 28 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Free month ends 5 Jan 2027')).toBeTruthy();
    expect(screen.queryByText(/Create Subscription|Failed Payments|Recurring Revenue/)).toBeNull();
  });

  it('says when there are no plans or payers yet', async () => {
    mockQuery = { data: EMPTY, isError: false };
    await draw(true);
    expect(screen.getByText('No plans yet')).toBeTruthy();
    expect(screen.getByText('No subscriptions yet')).toBeTruthy();
  });

  it('waits while loading, and offers to try again when the subscriptions don’t load', async () => {
    mockQuery = { isError: false };
    await draw(true);
    expect(screen.getByLabelText('Loading subscriptions')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load subscriptions.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
    expect(mockRefetch).toHaveBeenCalled();
  });
});
