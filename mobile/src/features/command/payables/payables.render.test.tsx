/**
 * Maple Command's Teacher Payables & Liability Register in a real build is the design's own page (PayablesDesk /
 * PayablesPhone, frame and all) on the register from the Go API: its tiles, trend, liability ring, eligibility,
 * batches and teachers; and every control goes to the API: paying a teacher, recording earnings and adjustments,
 * disputes, holds, reserves, paying a batch with a second approver, and the CSV export, with the API's refusals shown
 * where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { PayablesApi } from './payables-data';
import { PAYABLES_API } from './payables-sample';

const mockRefetch = jest.fn();
const mockActions = {
  earning: jest.fn(), adjust: jest.fn(), payout: jest.fn(), dispute: jest.fn(), resolve: jest.fn(), clearHold: jest.fn(), releaseReserve: jest.fn(), payBatch: jest.fn(), decideBatch: jest.fn(),
};
let mockQuery: { data?: PayablesApi; isError: boolean } = { isError: false };
jest.mock('./payables-api', () => ({
  ...jest.requireActual('./payables-api'),
  useTeacherPayables: () => ({ ...mockQuery, refetch: mockRefetch }),
  usePayableActions: () => mockActions,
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
import { LivePayables } from './LivePayables';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LivePayables title="Teacher Payables" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));
const open = (name: string) => act(async () => fireEvent.press(screen.getAllByText(name)[0]));
const JOURNAL = [{ account: '2300 Teacher Payables', debit: 6_000_000, credit: 0 }, { account: '1100 Bank – Payouts', debit: 0, credit: 6_000_000 }];

describe('Maple Command’s Teacher Payables on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: PAYABLES_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({ journal: JOURNAL });
  });

  it('draws the design’s page, frame and all, on the register', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    for (const text of ['UGX 3,486,750,000', 'UGX 2,764,600,000', 'UGX 529,200,000', '18.4%', 'Agnes Nanyonjo', 'TCH-000184', 'Mary Atieno', 'Sarah N.', 'PB-2026-041', 'Dec 14, 2026']) {
      expect(screen.getAllByText(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).length).toBeGreaterThan(0);
    }
  });

  it('draws the phone page', async () => {
    await draw(false);
    expect(screen.getAllByText('Agnes Nanyonjo').length).toBeGreaterThan(0);
  });

  it('pays a teacher out through the API and shows its refusal in the dialog', async () => {
    mockActions.payout.mockResolvedValueOnce({ error: 'Agnes Nanyonjo has no payout method on file.' });
    await draw();
    await open('Agnes Nanyonjo');
    await pick('Pay out now');
    await press('Apply');
    expect(screen.getByText('Agnes Nanyonjo has no payout method on file.')).toBeTruthy();
    await press('Apply');
    expect(mockActions.payout).toHaveBeenLastCalledWith(expect.objectContaining({ apiId: 41 }), 6_000_000);
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('UGX 6,000,000 paid to Agnes Nanyonjo.'));
  });

  it('clears a hold and records an earning through the API', async () => {
    await draw();
    await open('Mary Atieno');
    await pick('Requirement received: clear hold');
    await press('Apply');
    expect(mockActions.clearHold).toHaveBeenCalledWith(expect.objectContaining({ apiId: 45 }));
    await open('Mary Atieno');
    await pick('Record earning');
    await type('Amount (UGX, for payouts, earnings, disputes and reserves)', '1000000');
    await press('Apply');
    expect(mockActions.earning).toHaveBeenCalledWith(expect.objectContaining({ apiId: 45 }), 1_000_000);
  });

  it('posts an adjustment with its reason through the API', async () => {
    await draw();
    await press('Record Adjustment');
    await pick('Agnes Nanyonjo • TCH-000184');
    await type('Amount (UGX, negative to reduce)', '-600000');
    await type('Reason', 'Class refunded to the parent');
    await press('Post Adjustment');
    expect(mockActions.adjust).toHaveBeenCalledWith(expect.objectContaining({ apiId: 41 }), -600_000, 'Class refunded to the parent');
  });

  it('pays the open batch with a second approver through the API', async () => {
    mockActions.payBatch.mockResolvedValue({ paid: 8_100_000, teachers: 2 });
    await draw();
    await press('Process Payouts');
    expect(screen.getAllByText('Process payouts • Batch #PB-2026-041').length).toBeGreaterThan(0);
    await press('Approve & Pay');
    expect(screen.getByText('Choose the second approver for this batch.')).toBeTruthy();
    await pick('Esther Achieng (CEO)');
    await press('Approve & Pay');
    expect(mockActions.payBatch).toHaveBeenCalledWith({ teachers: null, channel: 'Mobile Money (MTN / Airtel)', second: 'Esther Achieng (CEO)', batch: 'PB-2026-041' });
    expect(mockToast).toHaveBeenCalledWith('UGX 8,100,000 sent to 2 teachers by Mobile Money (MTN / Airtel). Journal: Dr 2300 Teacher Payables, Cr 1100 Bank – Payouts.');
  });

  it('leaves a batch above the limit awaiting its second approver, who confirms it through the API', async () => {
    const awaiting = { id: 3, total: 8_100_000, by: 'Grace Admin', second: 'Esther Achieng (CEO)', forMe: false, channel: 'Mobile Money' };
    mockActions.payBatch.mockResolvedValue({ paid: 0, teachers: 0, awaiting });
    await draw();
    await press('Process Payouts');
    await pick('Esther Achieng (CEO)');
    await press('Approve & Pay');
    expect(mockToast).toHaveBeenCalledWith('UGX 8,100,000 batch is awaiting confirmation by Esther Achieng (CEO). Nothing is paid until they confirm it.');

    mockQuery = {
      data: { ...PAYABLES_API, awaiting_batches: [{ id: 3, batch: 'PB-2026-041', teachers: 0, channel: 'Mobile Money', total_ugx: 8_100_000, requested_by: 'Samuel Mugisha', requested_at: '2026-12-12T08:00:00Z', second_approver: 'Grace Admin', for_me: true }] },
      isError: false,
    };
    mockActions.decideBatch.mockResolvedValue({ paid: 8_100_000, teachers: 2 });
    await draw();
    expect(screen.getAllByText('Awaiting 2nd').length).toBeGreaterThan(0);
    await press('Process Payouts');
    expect(screen.getAllByText(/Samuel Mugisha asked to pay UGX 8,100,000 by Mobile Money and named you as second approver/).length).toBeGreaterThan(0);
    await press('Apply');
    expect(mockActions.decideBatch).toHaveBeenCalledWith(expect.objectContaining({ id: 3, forMe: true }), true);
    expect(mockToast).toHaveBeenCalledWith('UGX 8,100,000 sent to 2 teachers by Mobile Money. Journal: Dr 2300 Teacher Payables, Cr 1100 Bank – Payouts.');
  });

  it('exports the register as CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-teacher-payables-2026-12-09.csv', expect.stringContaining('TCH-000338'));
  });

  it('keeps the frame and offers to try again when the register doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the teacher payables register.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
