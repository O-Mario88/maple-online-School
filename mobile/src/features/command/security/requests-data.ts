/**
 * The Data Requests register in the design's shape from the Go API's answer: the five tiles with their changes, the
 * tabs' counts under the design's names, the requests with their submission in Kampala time as the design writes it
 * and photos at the API's address, what was decided on each (the note, what the law kept, the download window), the
 * tenant filter, the scope items' descriptions, and the CSV the Export button saves.
 */
import { monthRanges } from '@/features/command/invoices/invoices-data';
import type { RequestItem, RequestsDash } from '@/features/command/views/DataRequestViews';
import type { KpiData } from '@/mock/command-center/shared';

import { change, count, eventWhen, kampalaDay, line } from './security-data';
import type { RequestsApi } from './requests-sample';

type ApiRequest = RequestsApi['requests'][number];

const photo = (base: string, path: string | null) => (path ? `${base}${path}` : undefined);

function tiles(api: RequestsApi): readonly KpiData[] {
  const f = api.figures;
  const c = api.changes;
  return [
    { label: 'Total Requests', value: count(f.total), ...change(c.total ?? 0), caption: 'vs. previous month', icon: 'doc', tone: 'blue' },
    { label: 'Pending', value: count(f.pending), ...change(c.pending ?? 0), caption: 'awaiting action', icon: 'clock', tone: 'green' },
    { label: 'Processing', value: count(f.processing), ...change(c.processing ?? 0), caption: 'in progress', icon: 'check', tone: 'purple' },
    { label: 'Completed', value: count(f.completed), ...change(c.completed ?? 0), caption: 'this month', icon: 'check', tone: 'green' },
    { label: 'Rejected', value: count(f.rejected), ...change(c.rejected ?? 0, true), caption: 'policy / invalid', icon: 'close', tone: 'red' },
  ];
}

function tabs(api: RequestsApi): RequestsDash['requestTabs'] {
  const t = api.tabs;
  return [
    { label: 'All Requests', count: api.figures.total },
    { label: 'Export Requests', count: t.export, type: 'Export' },
    { label: 'Deletion Requests', count: t.deletion, type: 'Deletion' },
    { label: 'Access Requests', count: t.access, type: 'Access' },
    { label: 'Correction Requests', count: t.correction, type: 'Correction' },
    { label: 'Other', count: t.other },
  ];
}

function request(r: ApiRequest, base: string): RequestItem {
  return {
    n: r.n,
    id: r.ref,
    name: r.name,
    email: r.email,
    avatar: photo(base, r.photo),
    type: r.kind as RequestItem['type'],
    subject: r.subject,
    reason: r.reason,
    tenant: r.tenant,
    submitted: eventWhen(r.submitted_at),
    due: r.due,
    status: r.status as RequestItem['status'],
    minor: r.minor,
    identityVerified: r.identity_verified,
    guardianVerified: r.guardian_verified,
    scope: r.scope,
    requestedBy: r.requested_by,
    flag: r.flag,
    country: r.country,
    ip: r.ip,
    reference: r.reference,
    notes: r.notes,
    ...(r.note ? { note: r.note } : {}),
    ...(r.decided_at ? { retained: r.retained } : {}),
    ...(r.link_expires ? { linkExpires: r.link_expires } : {}),
  };
}

export function requestsDesign(api: RequestsApi, base: string): { security: RequestsDash; ranges: readonly string[] } {
  const today = kampalaDay(api.as_of);
  return {
    security: {
      NOW: api.as_of,
      TODAY: today,
      requests: api.requests.map((r) => request(r, base)),
      requestStats: tiles(api),
      requestTabs: tabs(api),
      requestTenants: api.tenants,
      scopeInfo: Object.fromEntries(api.scopes.map((s) => [s.item, s.info])),
    },
    ranges: monthRanges(today),
  };
}

const yesNo = (b: boolean) => (b ? 'Yes' : 'No');

/** The requests shown, one line each, with what was kept and when the download window closes. */
export function requestsCsv(rows: readonly RequestItem[]): string {
  const head = ['Request ID', 'Requester', 'Email', 'Type', 'Subject', 'Reason', 'Tenant / School', 'Submitted (UTC+3)', 'Due', 'Status', 'Identity verified', 'Guardian verified', 'Kept by law', 'Link expires'];
  const body = rows.map((r) =>
    line([r.id, r.name, r.email, r.type, r.subject, r.reason, r.tenant, r.submitted, r.due, r.status, yesNo(r.identityVerified), r.minor ? yesNo(r.guardianVerified) : 'Not needed', (r.retained ?? []).join('; '), r.linkExpires ?? '']),
  );
  return [line(head), ...body].join('\n');
}
