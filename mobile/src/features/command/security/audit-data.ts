/**
 * The Audit Logs page in the design's shape from the Go API's answer: the five tiles with their values and changes,
 * the events newest in the chain first with their Kampala times, photos at the API's address and fingerprints, each
 * event's fuller record and browser as the design writes them, the filters' lists and the periods the range box
 * offers; what the integrity check found, in the design's words; and the export, always masked and marked with who
 * made it and why.
 */
import type { Chained } from '@/features/command/logic/security';
import { maskEmail, maskIp } from '@/features/command/logic/security';
import { monthRanges } from '@/features/command/invoices/invoices-data';
import type { AuditDash, AuditRecord, AuditRow } from '@/features/command/views/AuditViews';
import type { KpiData } from '@/mock/command-center/shared';

import type { AuditApi } from './audit-sample';
import { change, count, eventWhen, kampalaDay, line, monthDay } from './security-data';

type ApiEvent = AuditApi['events'][number];
type ApiDetail = NonNullable<ApiEvent['detail']>;

const KAMPALA = 'Africa/Kampala';
/** What the record shows when the browser an event came from wasn't kept. */
const NO_AGENT = 'Not recorded';

const year = (at: string | Date) => kampalaDay(at).slice(0, 4);
const clock = (at: string | Date, seconds: boolean) =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12: false, timeZone: KAMPALA });
/** "Oct 26, 2026, 14:20", and with seconds "Oct 26, 2026, 14:32:18". */
const dated = (at: string | Date, seconds = false) => `${monthDay(at)}, ${year(at)}, ${clock(at, seconds)}`;

function tiles(api: AuditApi): readonly KpiData[] {
  const f = api.figures;
  const c = api.changes;
  return [
    { label: 'Total Events', value: count(f.total), ...change(c.total), caption: 'vs. previous month', icon: 'doc', tone: 'blue' },
    { label: 'Critical Events', value: count(f.critical), ...change(c.critical), caption: 'require review', icon: 'shield', tone: 'red' },
    { label: 'Admin Actions', value: count(f.admin), ...change(c.admin), caption: 'privileged actions', icon: 'people', tone: 'blue' },
    { label: 'Data Access Events', value: count(f.data_access), ...change(c.data_access), caption: 'across all tenants', icon: 'database', tone: 'green' },
    { label: 'Authentication Events', value: count(f.auth), ...change(c.auth), caption: 'logins, 2FA, SSO', icon: 'key', tone: 'purple' },
  ];
}

function row(e: ApiEvent, base: string): Chained<AuditRow> {
  return {
    n: e.n,
    id: e.ref,
    at: e.at,
    when: eventWhen(e.at),
    user: e.actor,
    email: e.email,
    ...(e.photo ? { avatar: `${base}${e.photo}` } : {}),
    role: e.role,
    tenant: e.tenant,
    type: e.kind,
    action: e.action,
    resource: e.resource,
    ip: e.ip,
    severity: e.severity,
    hash: e.hash,
    prevHash: e.prev_hash,
  };
}

function record(d: ApiDetail, agent: string): AuditRecord {
  return {
    time: `${dated(d.at, true)} (UTC+3)`,
    ipPlace: d.ip_place,
    change: { field: d.field, before: d.before, after: d.after },
    reference: d.reference,
    agent,
    details: d.details,
    timeline: d.steps.map((s) => ({ time: clock(s.at, true), text: s.label, by: s.by })),
    related: d.related.map((r) => ({ when: dated(r.at), text: r.label, who: r.who })),
  };
}

export interface AuditPageDesign {
  security: AuditDash;
  ranges: readonly string[];
  events: readonly Chained<AuditRow>[];
  /** Each event's fuller record, where it keeps one, and the browser each came from. */
  records: ReadonlyMap<string, AuditRecord>;
  agents: ReadonlyMap<string, string>;
}

export function auditDesign(api: AuditApi, base: string): AuditPageDesign {
  const events = api.events.map((e) => row(e, base));
  const agents = new Map(api.events.map((e) => [e.ref, e.agent || NO_AGENT]));
  const records = new Map(api.events.flatMap((e) => (e.detail ? [[e.ref, record(e.detail, e.agent || NO_AGENT)] as const] : [])));
  return {
    security: { events, auditStats: tiles(api), auditUsers: api.users, auditTenants: api.tenants },
    ranges: monthRanges(kampalaDay(api.as_of)),
    events,
    records,
    agents,
  };
}

/** What the integrity check found: the banner over the log and the line said with it. */
export function integrityLine(check: { ok: boolean; count: number; last_hash: string; broken_at: string }): { banner: string; toast: string } {
  if (check.ok) return { banner: `Chain verified: ${check.count} records, last hash ${check.last_hash}.`, toast: 'Integrity check passed. No record has been changed or removed.' };
  return { banner: `Chain broken at ${check.broken_at}. Records from there on cannot be trusted.`, toast: `Tampering detected at ${check.broken_at}.` };
}

const masked = (text: string) => (text.includes('@') ? maskEmail(text) : text);

/** The exported events, masked whatever the page shows, under a line naming who exported them, when and why. */
export function auditCsv(rows: readonly Chained<AuditRow>[], mark: { by: string; at: Date; reason: string }): string {
  return [
    line([`Exported by ${mark.by}`, `${monthDay(mark.at)}, ${year(mark.at)} ${clock(mark.at, false)}`, mark.reason, 'Masked']),
    '#,Date & Time,User,Email,Role,Tenant,Event Type,Action,Resource,IP Address,Severity,Record hash',
    ...rows.map((e) => line([e.n, e.when, e.user, masked(e.email), e.role, e.tenant, e.type, e.action, masked(e.resource), maskIp(e.ip), e.severity, e.hash])),
  ].join('\n');
}
