/**
 * Maple Command's Financial Integrations in a real build is the design's own page (IntegrationsDesk /
 * IntegrationsPhone, frame and all) on Maple's connections from the Go API, with every control going to the API:
 * syncing, connecting, pausing and rotating, the exceptions and the schedule, and the API's refusals shown where the
 * design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { IntegrationsApi } from './integrations-data';

const API: IntegrationsApi = {
  as_of: '2026-12-14',
  integrations: [
    { id: 'INT-02', name: 'MTN MoMo', kind: 'Payment Gateway', status: 'Connected', credential: 'mtn_demo_••••••••7784', last_rotated: '2026-08-11', last_sync: '2026-12-14T07:40:00Z', today: 14_860 },
    { id: 'INT-06', name: 'QuickBooks Online', kind: 'Accounting Export', status: 'Connected', credential: 'qbo_demo_••••••••1188', last_rotated: '2026-08-28', last_sync: '2026-12-14T07:30:00Z', today: 0 },
  ],
  imports: { ok: 35_316, warnings: 698, failed: 354 },
  webhooks: [{ name: 'momo.collection', healthy: true, ms: 318, success: 0.9997 }],
  exceptions: [{ id: 'EX-018', at: '2026-12-14T06:52:00Z', source: 'MTN MoMo', issue: 'Duplicate transaction (Ref: MM-784532)', status: 'Open', attempts: 1, log: [] }],
  open_exceptions: 1,
  sync_log: [{ at: '2026-12-14T07:40:00Z', integration: 'MTN MoMo', activity: 'Payment transactions imported', records: 14_860 }],
  audit: [],
  schedule: '15 minutes',
  synced_ytd: 2_486_320,
  synced_last_year: 2_096_391,
};

const mockActions = { syncAll: jest.fn(), add: jest.fn(), act: jest.fn(), handle: jest.fn(), schedule: jest.fn() };
jest.mock('./integrations-api', () => ({
  ...jest.requireActual('./integrations-api'),
  useMapleIntegrations: () => ({ data: API, isError: false, refetch: jest.fn() }),
  useIntegrationActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 0 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveIntegrations } from './LiveIntegrations';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveIntegrations title="Financial Integrations" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));

describe('Maple Command’s Financial Integrations on the design’s own page', () => {
  beforeEach(() => {
    mockToast.mockReset();
    for (const f of Object.values(mockActions)) f.mockReset();
  });

  it('draws the design’s page on Maple’s connections', async () => {
    await draw();
    for (const text of ['Financial Integrations', 'MTN MoMo', 'mtn_demo_••••••••7784', 'Rotation due', '2,486,320', '14,860', 'Duplicate transaction (Ref: MM-784532)', '10:40 AM', '318 ms']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });

  it('draws the phone page with the connections as cards', async () => {
    await draw(false);
    expect(screen.getByText('Integrations at a Glance')).toBeTruthy();
    expect(screen.getAllByText(/QuickBooks Online/).length).toBeGreaterThan(0);
  });

  it('syncs every connection through the API', async () => {
    mockActions.syncAll.mockResolvedValue({ records: 3, batches: 1 });
    await draw();
    await press('Run Manual Sync');
    expect(mockActions.syncAll).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Synced 2 integrations: 3 new transactions imported; 1 settlement batch made for Settlements.');
  });

  it('connects Maple’s own feeds only, through the API', async () => {
    mockActions.add.mockResolvedValue(undefined);
    await draw();
    await press('Add Integration');
    await type('Name', 'Centenary Bank (UG)');
    await pick('Bank Feed');
    await pick('A school (institution ledger)');
    await type('API key / client secret', 'cb_live_ABCDEFGH1234');
    await press('Connect');
    expect(screen.getByText(/schools do not connect live feeds/)).toBeTruthy();
    expect(mockActions.add).not.toHaveBeenCalled();
    await pick('Maple corporate');
    await press('Connect');
    expect(mockActions.add).toHaveBeenCalledWith({ name: 'Centenary Bank (UG)', kind: 'Bank Feed', books: 'corporate', secret: 'cb_live_ABCDEFGH1234' });
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Key stored as cb_live_••••••••1234'));
  });

  it('rotates a credential with the provider’s new key', async () => {
    mockActions.act.mockResolvedValue({});
    await draw();
    await act(async () => fireEvent.press(screen.getAllByText('MTN MoMo')[0]));
    await pick('Rotate credential');
    await press('Apply');
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    await type('New API key / client secret', 'mtn_live_NEWKEY998877');
    await press('Rotate');
    expect(mockActions.act).toHaveBeenCalledWith(expect.objectContaining({ id: 'INT-02' }), 'rotate', 'mtn_live_NEWKEY998877');
  });

  it('shows the API’s refusal where the design shows its own', async () => {
    mockActions.handle.mockResolvedValue({ error: 'EX-018 is already resolved.' });
    await draw();
    await press('Review');
    await pick('Retry');
    await press('Apply');
    expect(mockActions.handle).toHaveBeenCalledWith(expect.objectContaining({ id: 'EX-018' }), 'retry', '');
    expect(screen.getByText('EX-018 is already resolved.')).toBeTruthy();
  });
});
