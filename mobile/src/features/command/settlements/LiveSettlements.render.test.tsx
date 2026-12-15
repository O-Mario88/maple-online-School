import { fireEvent, render, screen } from '@testing-library/react-native';

import { LiveSettlements } from './LiveSettlements';
import type { ApiSettlementsPage } from './settlements-data';

const mockSync = jest.fn();
const mockMatch = jest.fn();
const mockResolve = jest.fn();
const mockEscalate = jest.fn();

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), push: jest.fn(), replace: jest.fn() },
  usePathname: () => '/command/finance/settlements',
}));

jest.mock('@/components/ui', () => {
  const actual = jest.requireActual('@/components/ui');
  return { ...actual, useShell: () => ({ wide: true }) };
});

jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'David Okello', role: 'admin' } }),
}));

jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 2 }),
}));

const PAGE: ApiSettlementsPage = {
  batches: [
    { id: 'ST-20261031-001', provider: 'Stripe', period: 'Oct 25 – Oct 31', transactions: 1247, gross: 1_200_000_000, fees: 23_400_000, refunds: 4_500_000, deposit: 1_172_100_000, resolved: false, escalated: false },
    { id: 'AM-20261031-006', provider: 'Airtel Money', period: 'Oct 28 – Oct 31', transactions: 41, gross: 9_450_000, fees: 150_000, refunds: 50_000, deposit: null, resolved: false, escalated: false },
  ],
  totals: {
    expected: 4_862_750_000,
    deposits: 4_844_300_000,
    reconciled: 4_826_800_000,
    unreconciled: 18_450_000,
    provider_fees: 94_120_000,
    refunds: 27_950_000,
    batches: 24,
    exceptions: 18,
    auto_matched: 4723,
    matched_pct: 97.1,
  },
  flow: { labels: ['Oct 1', 'Oct 31'], expected: [170, 480], deposit: [165, 470], reconciled: [200, 500] },
  recon_parts: [{ label: 'Reconciled', value: 4_826_800_000, color: '#15803D' }],
  top_differences: [{ label: 'Bank Deposit Shortage', amount: -4_600_000, icon: 'building' }],
  breakdown: [{ label: 'Stripe', pct: 24.1, color: '#1E6BFF' }],
  provider_counts: [{ label: 'Stripe', count: 6 }],
  provider_colors: { Stripe: '#1E6BFF', 'Airtel Money': '#DC2626' },
  bank_accounts: ['Stanbic – Main (UGX)'],
  activity_log: [],
  synced: false,
  ranges: ['Oct 1 – Oct 31, 2026'],
};

jest.mock('./settlements-api', () => ({
  useMapleSettlements: () => ({ data: PAGE, isError: false, refetch: jest.fn() }),
  useSettlementActions: () => ({
    matchDeposit: (...a: unknown[]) => mockMatch(...a),
    resolveDifference: (...a: unknown[]) => mockResolve(...a),
    escalateBatch: (...a: unknown[]) => mockEscalate(...a),
    syncProviders: (...a: unknown[]) => mockSync(...a),
  }),
}));

describe('LiveSettlements', () => {
  beforeEach(() => {
    mockSync.mockReset().mockResolvedValue({ providers: 6, batches: 24 });
  });

  it('renders approved SettlementsDesk on live Go API data and triggers provider sync', async () => {
    await render(<LiveSettlements />);
    expect(screen.getByText('Settlement Reconciliation')).toBeTruthy();
    expect(screen.getByText('ST-20261031-001')).toBeTruthy();
    expect(screen.getByText('AM-20261031-006')).toBeTruthy();
    await fireEvent.press(screen.getByText('Sync Provider Data'));
    expect(mockSync).toHaveBeenCalledTimes(1);
  });
});
