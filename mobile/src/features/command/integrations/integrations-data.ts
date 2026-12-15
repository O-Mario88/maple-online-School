/**
 * Maps Maple Command › Finance › Financial Integrations Go API payloads
 * (`GET /api/v1/command/integrations/`) onto the shape expected by `IntegrationsDesk` / `IntegrationsPhone`.
 */
import { Maple } from '@/constants/maple';
import type { IntegrationsOpsData } from '@/features/command/finance/IntegrationsViews';
import type { Integration, IntegrationType, IntException } from '@/mock/command-center/pf-ops';

export interface ApiIntegrationItem {
  id: string;
  name: string;
  type: string;
  badge: string;
  color: string;
  status: string;
  last_sync: string;
  today: number;
  secret: string;
  last_rotated: string;
}

export interface ApiIntegrationException {
  id: string;
  at: string;
  source: string;
  issue: string;
  status: string;
  attempts: number;
  log: string[];
}

export interface ApiIntegrationsPage {
  today: string;
  integrations: ApiIntegrationItem[];
  stats: {
    synced_ytd: number;
    banks: number;
    gateways: number;
    exports: number;
    webhooks: number;
    exceptions: number;
  };
  imports: {
    ok: number;
    warnings: number;
    failed: number;
  };
  webhooks: { name: string; healthy: boolean; ms: number; success: number }[];
  exceptions: ApiIntegrationException[];
  sync_log: { at: string; integration: string; activity: string; records: number | null }[];
  audit_log: string[];
  sync_schedule: string;
}

const VALID_TYPES = new Set<IntegrationType>(['Bank Feed', 'Payment Gateway', 'Accounting Export', 'Webhook']);
const VALID_STATUSES = new Set<Integration['status']>(['Connected', 'Paused', 'Error']);
const VALID_EX_STATUSES = new Set<IntException['status']>(['Open', 'In Progress', 'Retrying', 'Resolved']);

export function integrationsFromApi(api: ApiIntegrationsPage): {
  ops: IntegrationsOpsData;
  today: string;
  auditLog: readonly string[];
  syncSchedule: string;
} {
  const integrations: Integration[] = (api.integrations ?? []).map((i) => ({
    id: i.id,
    name: i.name,
    type: VALID_TYPES.has(i.type as IntegrationType) ? (i.type as IntegrationType) : 'Bank Feed',
    badge: i.badge,
    color: i.color || Maple.blue,
    status: VALID_STATUSES.has(i.status as Integration['status']) ? (i.status as Integration['status']) : 'Connected',
    lastSync: i.last_sync,
    today: i.today,
    secret: i.secret,
    lastRotated: i.last_rotated,
  }));

  const exceptions: IntException[] = (api.exceptions ?? []).map((e) => ({
    id: e.id,
    at: e.at,
    source: e.source,
    issue: e.issue,
    status: VALID_EX_STATUSES.has(e.status as IntException['status']) ? (e.status as IntException['status']) : 'Open',
    attempts: e.attempts,
    log: e.log ?? [],
  }));

  return {
    ops: {
      integrations,
      intStats: {
        syncedYtd: api.stats?.synced_ytd ?? 0,
        banks: api.stats?.banks ?? 0,
        gateways: api.stats?.gateways ?? 0,
        exports: api.stats?.exports ?? 0,
        webhooks: api.stats?.webhooks ?? 0,
        exceptions: api.stats?.exceptions ?? 0,
      },
      imports: api.imports ?? { ok: 0, warnings: 0, failed: 0 },
      webhooks: api.webhooks ?? [],
      exceptions,
      syncLog: api.sync_log ?? [],
    },
    today: api.today || '2026-10-31',
    auditLog: api.audit_log ?? [],
    syncSchedule: api.sync_schedule || '15 minutes',
  };
}
