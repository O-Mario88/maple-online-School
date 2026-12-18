/**
 * The Financial Integrations answer from the Go API in the design's shape: each connection with the design's badge
 * and colour, its masked key kept as it is, times in East Africa Time as the design writes them, the tiles counted
 * from the records, and the audit trail as the design's lines.
 */
import { maskSecret } from '@/features/command/logic/integrations';

import { integrationsOps, type IntegrationsApi } from './integrations-data';

const API: IntegrationsApi = {
  as_of: '2026-12-14',
  integrations: [
    { id: 'INT-02', name: 'MTN MoMo', kind: 'Payment Gateway', status: 'Connected', credential: 'mtn_demo_••••••••7784', last_rotated: '2026-08-11', last_sync: '2026-12-14T07:40:00Z', today: 14_860 },
    { id: 'INT-07', name: 'Centenary Bank', kind: 'Bank Feed', status: 'Paused', credential: 'cb_live_••••••••1234', last_rotated: '2026-12-14', last_sync: null, today: 0 },
  ],
  imports: { ok: 35_316, warnings: 698, failed: 354 },
  webhooks: [{ name: 'momo.collection', healthy: true, ms: 318, success: 0.9997 }],
  exceptions: [{ id: 'EX-018', at: '2026-12-14T06:52:00Z', source: 'MTN MoMo', issue: 'Duplicate transaction', status: 'Open', attempts: 1, log: [] }],
  open_exceptions: 5,
  sync_log: [{ at: '2026-12-14T07:30:00Z', integration: 'QuickBooks Online', activity: 'GL export (daily) completed', records: null }],
  audit: [{ at: '2026-12-14T09:05:00Z', by: 'Grace Admin', line: 'paused Centenary Bank' }],
  schedule: '15 minutes',
  synced_ytd: 2_486_320,
  synced_last_year: 2_096_391,
};

test('maps the page onto the design’s integrations', () => {
  const v = integrationsOps(API);
  const [mtn, centenary] = v.ops.integrations;
  expect(mtn).toMatchObject({ id: 'INT-02', type: 'Payment Gateway', badge: 'MTN', status: 'Connected', lastSync: 'Dec 14, 2026, 10:40 AM', today: 14_860, lastRotated: '2026-08-11' });
  expect(maskSecret(mtn.secret)).toBe('mtn_demo_••••••••7784');
  expect(centenary).toMatchObject({ badge: 'CE', lastSync: 'Never', status: 'Paused' });
  expect(v.ops.intStats).toEqual({ syncedYtd: 2_486_320, syncedLastYear: 2_096_391, banks: 1, gateways: 1, exports: 0, webhooks: 1, exceptions: 5 });
  expect(v.ops.exceptions[0]).toMatchObject({ id: 'EX-018', at: 'Dec 14, 2026, 09:52 AM', status: 'Open' });
  expect(v.ops.syncLog[0]).toEqual({ at: 'Dec 14, 2026, 10:30 AM', integration: 'QuickBooks Online', activity: 'GL export (daily) completed', records: null });
  expect(v.today).toBe('2026-12-14');
  expect(v.dayPrefix).toBe('Dec 14, 2026, ');
  expect(v.audit).toEqual(['Dec 14, 2026, 12:05 PM • Grace Admin • paused Centenary Bank']);
});
