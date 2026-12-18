/**
 * Maple's Financial Integrations page from the Go API (GET /api/v1/command/integrations/) in the shape the design's
 * page draws: each connection with the design's badge and colour, times in East Africa Time as the design writes
 * them ("Oct 31, 2026, 10:42 AM"), the tiles counted from the records, and the audit trail as the design's lines.
 */
import { Maple } from '@/constants/maple';
import type { IntegrationsOps } from '@/features/command/finance/IntegrationsViews';
import type { components } from '@/lib/api/schema';
import type { Integration, IntegrationType, IntException } from '@/mock/command-center/pf-ops';

export type IntegrationsApi = components['schemas']['MapleIntegrations'];
type ApiIntegration = IntegrationsApi['integrations'][number];
type ApiException = components['schemas']['MapleIntegrationException'];

const EAT_MS = 3 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** The design's badge and colour for the connections it shows; any other takes its first two letters on blue. */
const BADGES: Readonly<Record<string, { badge: string; color: string }>> = {
  'Stanbic Bank (UG)': { badge: 'SB', color: Maple.blueHover },
  'MTN MoMo': { badge: 'MTN', color: Maple.warning },
  'Airtel Money': { badge: 'AT', color: Maple.error },
  'M-Pesa': { badge: 'MP', color: Maple.success },
  'Stripe (Cards)': { badge: 'S', color: Maple.blue },
  'QuickBooks Online': { badge: 'qb', color: Maple.successText },
};

const pad = (n: number) => String(n).padStart(2, '0');

/** The day in East Africa Time as the design writes it, with the comma the time follows. */
function dayLabel(d: Date): string {
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}, `;
}

/** An API time as the design writes it, in East Africa Time. */
export function eatTime(iso: string): string {
  const d = new Date(Date.parse(iso) + EAT_MS);
  const h = d.getUTCHours();
  return `${dayLabel(d)}${pad(h % 12 || 12)}:${pad(d.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

function integrationOf(i: ApiIntegration): Integration {
  const look = BADGES[i.name] ?? { badge: i.name.trim().slice(0, 2).toUpperCase(), color: Maple.blue };
  return {
    id: i.id,
    name: i.name,
    type: i.kind,
    ...look,
    status: i.status,
    lastSync: i.last_sync ? eatTime(i.last_sync) : 'Never',
    today: i.today,
    // Only the masked key ever leaves the API; masking it again leaves it as it is.
    secret: i.credential,
    lastRotated: i.last_rotated,
  };
}

export function exceptionOf(e: ApiException): IntException {
  return { id: e.id, at: eatTime(e.at), source: e.source, issue: e.issue, status: e.status, attempts: e.attempts, log: e.log };
}

export interface IntegrationsView {
  ops: IntegrationsOps;
  /** Today in East Africa Time (YYYY-MM-DD), for credential rotation. */
  today: string;
  /** Today as the design writes it before a time, so today's times show without their date. */
  dayPrefix: string;
  audit: readonly string[];
  schedule: string;
}

export function integrationsOps(a: IntegrationsApi): IntegrationsView {
  const integrations = a.integrations.map(integrationOf);
  const count = (t: IntegrationType) => integrations.filter((i) => i.type === t).length;
  return {
    ops: {
      integrations,
      intStats: { syncedYtd: a.synced_ytd, syncedLastYear: a.synced_last_year, banks: count('Bank Feed'), gateways: count('Payment Gateway'), exports: count('Accounting Export'), webhooks: a.webhooks.length, exceptions: a.open_exceptions },
      imports: a.imports,
      webhooks: a.webhooks,
      exceptions: a.exceptions.map(exceptionOf),
      syncLog: a.sync_log.map((s) => ({ at: eatTime(s.at), integration: s.integration, activity: s.activity, records: s.records ?? null })),
    },
    today: a.as_of,
    dayPrefix: dayLabel(new Date(`${a.as_of}T00:00:00Z`)),
    audit: a.audit.map((l) => `${eatTime(l.at)} • ${l.by} • ${l.line}`),
    schedule: a.schedule,
  };
}
