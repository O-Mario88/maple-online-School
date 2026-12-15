import { fireEvent, render, screen } from '@testing-library/react-native';

import { LiveIntegrations } from './LiveIntegrations';
import type { ApiIntegrationsPage } from './integrations-data';

const mockSync = jest.fn();
const mockHealth = jest.fn();

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), push: jest.fn(), replace: jest.fn() },
  usePathname: () => '/command/finance/integrations',
}));

jest.mock('@/components/ui', () => {
  const actual = jest.requireActual('@/components/ui');
  return { ...actual, useShell: () => ({ wide: true }) };
});

jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'David Okello', role: 'admin' } }),
}));

jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 1 }),
}));

const PAGE: ApiIntegrationsPage = {
  today: '2026-10-31',
  integrations: [
    { id: 'INT-01', name: 'Stanbic Bank (UG)', type: 'Bank Feed', badge: 'SB', color: '#1E6BFF', status: 'Connected', last_sync: 'Oct 31, 2026, 10:42 AM', today: 3420, secret: '••••••••2201', last_rotated: '2026-09-12' },
    { id: 'INT-02', name: 'MTN MoMo', type: 'Payment Gateway', badge: 'MTN', color: '#F59E0B', status: 'Connected', last_sync: 'Oct 31, 2026, 10:40 AM', today: 14860, secret: '••••••••7784', last_rotated: '2026-06-28' },
  ],
  stats: { synced_ytd: 2_486_320, banks: 4, gateways: 5, exports: 3, webhooks: 12, exceptions: 18 },
  imports: { ok: 34_962, warnings: 698, failed: 354 },
  webhooks: [{ name: 'payment.succeeded', healthy: true, ms: 212, success: 0.9999 }],
  exceptions: [{ id: 'EX-018', at: 'Oct 31, 2026, 09:52 AM', source: 'MTN MoMo', issue: 'Duplicate transaction', status: 'Open', attempts: 1, log: [] }],
  sync_log: [{ at: 'Oct 31, 2026, 10:42 AM', integration: 'Stanbic Bank (UG)', activity: 'Bank transactions imported', records: 3420 }],
  audit_log: [],
  sync_schedule: '15 minutes',
};

jest.mock('./integrations-api', () => ({
  useMapleIntegrations: () => ({ data: PAGE, isError: false, refetch: jest.fn() }),
  useIntegrationActions: () => ({
    createIntegration: jest.fn(),
    syncIntegrations: (...a: unknown[]) => mockSync(...a),
    updateStatus: jest.fn(),
    rotateCredential: jest.fn(),
    actOnException: jest.fn(),
    updateSchedule: jest.fn(),
    healthCheck: (...a: unknown[]) => mockHealth(...a),
  }),
}));

describe('LiveIntegrations', () => {
  beforeEach(() => {
    mockSync.mockReset().mockResolvedValue({ syncedCount: 2, accepted: 3, duplicates: 1 });
    mockHealth.mockReset().mockResolvedValue({ summary: 'Health check: 2/2 connected' });
  });

  it('renders approved IntegrationsDesk on live Go API data and triggers sync and health check', async () => {
    await render(<LiveIntegrations />);
    expect(screen.getAllByText('Financial Integrations').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Stanbic Bank (UG)').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Duplicate transaction')).toBeTruthy();
    await fireEvent.press(screen.getByText('Run Manual Sync'));
    expect(mockSync).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Health Check'));
    expect(mockHealth).toHaveBeenCalledTimes(1);
  });
});
