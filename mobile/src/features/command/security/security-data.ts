/**
 * The Security dashboard in the design's shape from the Go API's answer: the six tiles as the design lays them out with
 * their values and changes worked out from the figures, the alerts and feeds with their times in Kampala, photos at the
 * API's address, the day of the latest event as the page's today, the periods the range box offers, when the tenant
 * audit last ran in the design's words, and the report the Export button saves.
 */
import { monthRanges } from '@/features/command/invoices/invoices-data';
import type { FeedEvent, FeedRequest, FeedTicket, SecurityDash } from '@/features/command/views/SecurityViews';
import type { CrossTenantAlert } from '@/mock/command-center/security';
import type { KpiData } from '@/mock/command-center/shared';

import type { SecurityApi } from './security-sample';

const KAMPALA = 'Africa/Kampala';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** An admin's run within this long is "just now". */
const JUST_NOW_MS = 2 * 60_000;
/** The failed sign-ins chart is labelled every four hours, the last slot left blank. */
const HOUR_LABELS = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', ''];

export const kampalaDay = (at: string | Date) => new Date(at).toLocaleDateString('en-CA', { timeZone: KAMPALA });
export const monthDay = (at: string | Date) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: KAMPALA });
export const time24 = (at: string | Date) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KAMPALA });
/** "Oct 26, 13:40". */
const moment = (at: string) => `${monthDay(at)}, ${time24(at)}`;
/** "Oct 26, 2026 14:32", as the design writes an event's time. */
export const eventWhen = (at: string) => `${monthDay(at)}, ${kampalaDay(at).slice(0, 4)} ${time24(at)}`;
export const count = (n: number) => n.toLocaleString('en-US');

type Change = Pick<KpiData, 'delta' | 'down' | 'good'>;
/** A change as the design writes it ("12%", down when it fell); fewer failed sign-ins is good. */
export function change(pct: number, fallIsGood = false): Change {
  return { delta: `${Math.abs(pct)}%`, ...(pct < 0 ? { down: true } : {}), ...(pct < 0 && fallIsGood ? { good: true } : {}) };
}

function tiles(api: SecurityApi): readonly KpiData[] {
  const f = api.figures;
  const c = api.changes;
  const covered = f.admins > 0 ? Math.round((100 * (f.admins - f.admins_without_2fa)) / f.admins) : 0;
  return [
    { label: 'Privileged Admin Actions', value: count(f.privileged), ...change(c.privileged), caption: 'last 30 days', icon: 'key', tone: 'blue' },
    { label: 'Cross-Tenant Alerts', value: count(f.open_alerts), caption: 'open now', icon: 'alert', tone: 'red' },
    { label: 'Erasure Requests', value: count(f.erasure), caption: 'GDPR / deletion pending', icon: 'trash', tone: 'orange' },
    { label: 'Escalated Copilot Tickets', value: count(f.escalated), ...change(c.escalated), caption: 'to L2 / L3', icon: 'sparkle', tone: 'purple' },
    { label: 'Failed Logins (24h)', value: count(f.failed_logins), ...change(c.failed_logins, true), caption: 'blocked by rate limits', icon: 'lock', tone: 'blue' },
    { label: 'Admin 2FA Coverage', value: `${covered}%`, caption: `${f.admins_without_2fa} admins without 2FA`, icon: 'verified', tone: 'green', progress: covered / 100 },
  ];
}

const photo = (base: string, path: string | null) => (path ? `${base}${path}` : undefined);

export function securityDesign(api: SecurityApi, base: string): { security: SecurityDash; ranges: readonly string[] } {
  const alerts: CrossTenantAlert[] = api.alerts.map((a) => ({
    id: a.ref,
    title: a.title,
    detail: a.detail,
    tenants: a.tenants,
    when: moment(a.raised_at),
    status: a.status,
    severity: a.severity,
    ...(a.note ? { note: a.note } : {}),
  }));
  const events: FeedEvent[] = api.privileged.map((e) => ({ id: e.ref, avatar: photo(base, e.photo), user: e.actor, action: e.action, when: eventWhen(e.at), severity: e.severity }));
  const requests: FeedRequest[] = api.erasure.map((r) => ({ id: r.ref, avatar: photo(base, r.photo), name: r.name, type: r.kind, subject: r.subject, status: r.status, due: r.due }));
  const tickets: FeedTicket[] = api.escalated.map((t) => ({
    id: t.ref,
    avatar: photo(base, t.photo),
    subject: t.subject,
    category: t.category,
    ...(t.level ? { level: t.level } : {}),
    assignee: t.assignee,
    status: t.status,
  }));
  const today = kampalaDay(api.as_of);
  return {
    security: {
      TODAY: today,
      dashStats: tiles(api),
      alerts,
      policies: api.policies.map((p) => ({ table: p.table, enforced: p.enforced, crossTenantRows: p.cross_tenant_rows })),
      events,
      requests,
      tickets,
      failedLogins: { labels: HOUR_LABELS, values: api.failed_logins },
    },
    ranges: monthRanges(today),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A range's first and last days ("Oct 1, 2026 – Oct 31, 2026" → 2026-10-01, 2026-10-31). */
export function rangeDays(range: string): { from: string; to: string } | null {
  const days = range.split(' – ').map((label) => {
    const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(label.trim());
    return m && MONTHS.includes(m[1]) ? `${m[3]}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(Number(m[2]))}` : null;
  });
  return days.length === 2 && days[0] && days[1] ? { from: days[0], to: days[1] } : null;
}

/** When the tenant audit last ran, as the design writes it ("Today, 06:00 (scheduled)"); the page's today is the latest event's day. */
export function ranAtLabel(run: SecurityApi['last_run'], asOf: string, now: Date): string {
  if (!run) return 'Never';
  const kind = run.scheduled ? 'scheduled' : 'manual run';
  if (!run.scheduled && now.getTime() - new Date(run.at).getTime() < JUST_NOW_MS) return 'Just now (manual run)';
  const day = kampalaDay(run.at);
  const when = day === kampalaDay(asOf) || day === kampalaDay(now) ? 'Today' : monthDay(run.at);
  return `${when}, ${time24(run.at)} (${kind})`;
}

/** What the page says after an audit run: the failing tables and the alerts it opened. */
export function auditLine(run: { failed: readonly { table: string; why?: string }[]; opened: readonly string[] }): string {
  const n = run.failed.length;
  if (n === 0) return 'All tenant tables passed.';
  const failed = `${n} table${n === 1 ? '' : 's'} failed: ${run.failed.map((f) => f.table).join(', ')}.`;
  const opened = run.opened.length;
  if (opened > 0) return `${failed} Alert${opened === 1 ? '' : 's'} ${run.opened.join(', ')} ${opened === 1 ? 'was' : 'were'} opened.`;
  return `${failed} ${n === 1 ? 'Its alert is' : 'Their alerts are'} already open.`;
}

export const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const line = (cells: readonly (string | number)[]) => cells.map(cell).join(',');

/** The security report: the tiles, the alerts, the tenant audit and the three feeds, one row each. */
export function securityCsv(s: SecurityDash, ranAt: string): string {
  const audit = s.policies.map((p) => {
    const fails = !p.enforced || p.crossTenantRows > 0;
    return line(['Tenant audit', p.table, p.enforced ? 'Enforced' : 'Off', `${p.crossTenantRows} leaked rows`, ranAt, fails ? 'Fail' : 'Pass']);
  });
  return [
    'Section,Reference,What,Where,When,Status',
    ...s.dashStats.map((k) => line(['Figure', k.label, k.value, k.caption ?? '', '', ''])),
    ...s.alerts.map((a) => line(['Alert', a.id, a.title, a.tenants, a.when, a.status])),
    ...audit,
    ...s.events.map((e) => line(['Privileged action', e.id, `${e.action} by ${e.user}`, '', e.when, e.severity])),
    ...s.requests.map((r) => line(['Data request', r.id, `${r.type}: ${r.subject} for ${r.name}`, '', `due ${r.due}`, r.status])),
    ...s.tickets.map((t) => line(['Escalation', t.id, `${t.subject} (${t.category})`, t.level ?? t.assignee ?? '', '', t.status])),
  ].join('\n');
}
