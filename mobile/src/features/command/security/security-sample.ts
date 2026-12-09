/**
 * The Security dashboard as the Go API answers it for October 2026, for the adapter's and the page's tests: the
 * figures with what was brought forward, two alerts (one contained by an admin), two tenant tables (one leaking), the
 * morning's scheduled audit, one event, request and ticket in each feed, and the day's failed sign-ins.
 */
import type { components } from '@/lib/api/schema';

export type SecurityApi = components['schemas']['SecurityPage'];

export const SECURITY_API: SecurityApi = {
  as_of: '2026-10-26T11:32:00Z',
  from: '2026-10-01',
  to: '2026-10-31',
  figures: { privileged: 1248, open_alerts: 2, erasure: 28, escalated: 21, failed_logins: 412, admins: 100, admins_without_2fa: 6 },
  changes: { privileged: 12, escalated: 31, failed_logins: -9 },
  alerts: [
    {
      ref: 'CTA-118',
      title: 'Query returned rows from another tenant',
      detail: 'messages table: 3 rows from Hope International visible to a Bright Future admin session.',
      tenants: 'Bright Future → Hope International',
      table: 'messages',
      raised_at: '2026-10-26T10:40:00Z',
      status: 'Open',
      severity: 'Critical',
      note: '',
      trail: [],
    },
    {
      ref: 'CTA-116',
      title: 'API token reused from two countries',
      detail: 'Tenant integration token seen from Kenya and Germany within 4 minutes.',
      tenants: "St. Mark's College",
      table: '',
      raised_at: '2026-10-25T19:15:00Z',
      status: 'Contained',
      severity: 'High',
      note: '',
      trail: [{ from: 'Open', to: 'Contained', note: '', by: 'Amina Kato', at: '2026-10-25T19:20:00Z' }],
    },
  ],
  policies: [
    { table: 'students', enforced: true, cross_tenant_rows: 0 },
    { table: 'messages', enforced: true, cross_tenant_rows: 3 },
  ],
  last_run: { at: '2026-10-26T03:00:00Z', scheduled: true, by: '' },
  privileged: [{ ref: 'log_1', at: '2026-10-26T11:32:00Z', actor: 'Mary N.', photo: '/api/v1/site/assets/security/pp-mary.png', action: 'Updated user role', severity: 'Critical' }],
  erasure: [{ ref: 'DRQ-20261026-002', name: 'Daniel Okello', photo: null, kind: 'Deletion', subject: 'User account', due: '2026-11-02', status: 'Processing' }],
  escalated: [{ ref: 'TK-20261026-004', subject: 'Account locked', category: 'Account & Access', photo: null, level: 'L2', assignee: 'Daniel K.', status: 'Escalated' }],
  failed_logins: [21, 22, 14, 8, 11, 17, 17, 10, 9, 16, 24, 22, 15, 13, 18, 21, 17, 9, 10, 18, 24, 20, 15, 17],
};
