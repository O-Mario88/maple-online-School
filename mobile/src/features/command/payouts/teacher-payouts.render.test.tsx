/**
 * Maple Command's Teacher Payouts on real earnings: the headline figures, who Maple owes, each withdrawal,
 * and the loading, failed and empty states, on a desk and a phone. The design's approval queue is not drawn.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { PayoutsApi } from './teacher-payouts-data';

const mockRefetch = jest.fn();
let mockQuery: { data?: PayoutsApi; isError: boolean } = { isError: false };
jest.mock('./teacher-payouts-api', () => ({ useTeacherPayouts: () => ({ ...mockQuery, refetch: mockRefetch }) }));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LiveTeacherPayouts } from './TeacherPayoutsScreen';

const API: PayoutsApi = {
  currency: 'UGX',
  totals: { owed_minor: 1_080_000, escrow_minor: 1_020_000, paid_out_minor: 250_000, teachers_owed: 1 },
  teachers: [{ teacher: 4, name: 'Grace Namuli', earned_minor: 1_330_000, escrow_minor: 1_020_000, paid_out_minor: 250_000, owed_minor: 1_080_000 }],
  payouts: [{ id: 31, teacher: 4, name: 'Grace Namuli', provider: 'mtn', destination: '•••• 3456', amount_minor: 250_000, status: 'completed', reference: 'PO-20261201-31', created_at: '2026-12-01T06:24:00Z' }],
};
const EMPTY: PayoutsApi = { currency: 'UGX', totals: { owed_minor: 0, escrow_minor: 0, paid_out_minor: 0, teachers_owed: 0 }, teachers: [], payouts: [] };

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide: boolean, title?: string) => render(wrap(<LiveTeacherPayouts title={title} />, wide));

describe('Maple Command’s Teacher Payouts', () => {
  beforeEach(() => {
    mockQuery = { data: API, isError: false };
    mockRefetch.mockReset();
  });

  it.each([true, false])('shows the figures, who is owed and each withdrawal (desk %s)', async (wide) => {
    await draw(wide);
    expect(screen.getByText('Teacher Payouts')).toBeTruthy();
    expect(screen.getAllByText('UGX 1,080,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Grace Namuli').length).toBeGreaterThan(0);
    expect(screen.getByText(/PO-20261201-31/)).toBeTruthy();
    expect(screen.getByText(/•••• 3456/)).toBeTruthy();
    expect(screen.queryByText(/Approval Queue|Dispute|Retry/)).toBeNull();
  });

  it('takes its title from the route it opened from', async () => {
    await draw(true, 'Teacher Payables');
    expect(screen.getByText('Teacher Payables')).toBeTruthy();
  });

  it('says when no teacher has earnings or has withdrawn', async () => {
    mockQuery = { data: EMPTY, isError: false };
    await draw(true);
    expect(screen.getByText('No teacher has earnings yet')).toBeTruthy();
    expect(screen.getByText('No teacher has withdrawn yet')).toBeTruthy();
  });

  it('waits while loading, and offers to try again when the payouts don’t load', async () => {
    mockQuery = { isError: false };
    await draw(true);
    expect(screen.getByLabelText('Loading teacher payouts')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load teacher payouts.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
    expect(mockRefetch).toHaveBeenCalled();
  });
});
