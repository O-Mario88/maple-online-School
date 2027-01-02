/**
 * Trust & Safety from the Go API (GET /api/v1/command/trust/) as the design draws it: the six tiles with their change
 * since last month, the applications in the API's order with their photos and Kampala times, the cases on each tab,
 * the tab counts, and what the panel and the menu need about each application and case (when it came in, its
 * documents, who has it and its audit trail). Also the periods the date box offers, and the CSV of the tab shown.
 */
import { monthRanges } from '@/features/command/invoices/invoices-data';
import { type CaseDetail, CLOSED_CASE, type HubDetail, type HubRow, inRange, OPEN_TEACHER, type TrustHubDesign } from '@/features/command/views/TrustHubViews';
import type { HubCase } from '@/mock/command-center/trust';

import type { TrustHubApi } from './trust-hub-sample';

export { inRange };

type ApiApplication = TrustHubApi['applications'][number];
type ApiCase = TrustHubApi['cases'][number];
type Decision = ApiApplication['history'][number];
type Measure = keyof TrustHubApi['figures'];

const KAMPALA = 'Africa/Kampala';
const TEACHERS = 'Teacher Verification';
const TABS = [TEACHERS, 'Subject Quality', 'Copyright & IP', 'Minor Safeguarding', 'Reported Content', 'Appeals'] as const;

const day = (at: Date) => at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: KAMPALA });
const monthDay = (at: Date) => at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: KAMPALA });
const time24 = (at: Date) => at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KAMPALA });
const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: KAMPALA });
const isoDay = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: KAMPALA });

/** Each tile: what it counts, its label, caption, icon and tone, as the design draws them. */
const TILES: readonly [Measure, string, string, HubTile['icon'], HubTile['tone']][] = [
  ['applications', 'Teacher Applications', 'pending review', 'people', 'blue'],
  ['auto_approved', 'Auto-Approved (Low Risk)', 'this month', 'verified', 'green'],
  ['needs_review', 'Needs Human Review', 'AI flagged', 'clock', 'orange'],
  ['high_risk', 'High Risk / Blocked', 'serious concerns', 'alert', 'red'],
  ['quality_flags', 'Subject Quality Flags', 'copyright / quality', 'cap', 'purple'],
  ['safeguarding', 'Minor-Safeguarding Alerts', 'under investigation', 'shield', 'red'],
];
type HubTile = TrustHubDesign['hubStats'][number];

function tiles(api: TrustHubApi): TrustHubDesign['hubStats'] {
  return TILES.map(([measure, label, caption, icon, tone]) => {
    const change = api.changes[measure];
    return { label, value: api.figures[measure].toLocaleString('en-US'), delta: `${Math.abs(change)}%`, down: change < 0 || undefined, caption, icon, tone };
  });
}

function row(a: ApiApplication, n: number, base: string): HubRow {
  const at = new Date(a.applied_at);
  return {
    n,
    id: a.ref,
    appId: a.app_id,
    name: a.name,
    email: a.email,
    country: a.flag,
    flag: a.flag,
    city: a.city,
    qualification: a.qualification,
    subjects: a.subjects,
    risk: a.risk,
    status: a.status,
    date: day(at),
    time: time24(at),
    avatar: a.photo ? `${base}${a.photo}` : undefined,
    safeguarding: 'clear',
    checks: a.checks,
    results: a.results.map((r) => ({ label: r.label, text: r.text, state: r.state, view: r.view })),
    aiSummary: a.summary,
    history: [],
  };
}

function caseRow(c: ApiCase, n: number): HubCase {
  const at = new Date(c.reported_at);
  return {
    n,
    id: c.ref,
    title: c.title,
    owner: c.owner,
    flag: c.flag,
    signal: c.signal,
    risk: c.risk,
    reported: `${monthDay(at)}, ${time24(at)}`,
    status: c.status,
    ai: c.ai,
    ...(c.note ? { note: c.note } : {}),
  };
}

const DID: Readonly<Record<string, string>> = {
  approve: 'Approved',
  reject: 'Rejected',
  block: 'Blocked',
  requestInfo: 'More information requested',
  escalate: 'Escalated',
  note: 'Note',
  remove: 'Removed',
  fix: 'Asked to fix',
  dismiss: 'Dismissed',
  resolve: 'Resolved',
  restrict: 'Account restricted',
  uphold: 'Upheld',
  overturn: 'Overturned',
};

/** One entry of the audit trail as a sentence: "Note by Edwin Omario, Dec 8, 2026 12:00 PM: “…”". */
function trailLine(d: Decision): string {
  const at = new Date(d.at);
  const when = `${day(at)} ${clock(at)}`;
  if (d.action === 'assign') return `Assigned to ${d.by}, ${when}`;
  const what = d.action === 'approve' && d.override ? 'Approved over open checks' : (DID[d.action] ?? d.action);
  return `${what} by ${d.by}, ${when}${d.note ? `: “${d.note}”` : ''}`;
}

function detail(a: ApiApplication): HubDetail {
  return {
    at: a.applied_at,
    maple: a.maple !== null && a.maple !== undefined,
    aiMinutes: a.ai_minutes ?? null,
    documents: a.documents.map((d) => ({ title: d.title, file: d.file, stored: d.stored })),
    assignedTo: a.assigned_to,
    trail: a.history.map(trailLine),
  };
}

const caseDetail = (c: ApiCase): CaseDetail => ({ at: c.reported_at, postId: c.post_id ?? null, waiting: c.post_id != null && c.status === 'Open', trail: c.history.map(trailLine) });

/**
 * The periods the date box offers: the month of the newest application or case, the month before, the quarter before.
 * Where something from an earlier month still waits, the first period runs from that month, so it stays in the lists.
 */
function ranges(api: TrustHubApi): readonly string[] {
  const applications = api.applications.map((a) => ({ day: isoDay(a.applied_at), waits: OPEN_TEACHER.includes(a.status) }));
  const cases = api.cases.map((c) => ({ day: isoDay(c.reported_at), waits: !CLOSED_CASE.includes(c.status) }));
  const all = [...applications, ...cases];
  const newest = all.reduce((a, { day }) => (day > a ? day : a), '') || api.as_of;
  const oldest = all.reduce((a, { day, waits }) => (waits && day < a ? day : a), newest);
  const months = monthRanges(newest);
  if (oldest.slice(0, 7) === newest.slice(0, 7)) return months;
  const [from] = monthRanges(oldest)[0].split(' – ');
  const [, to] = months[0].split(' – ');
  return [`${from} – ${to}`, ...months];
}

export function trustHubDesign(
  api: TrustHubApi,
  base: string,
): { design: TrustHubDesign; details: Readonly<Record<string, HubDetail>>; caseDetails: Readonly<Record<string, CaseDetail>>; ranges: readonly string[] } {
  const hubCases = Object.fromEntries(
    TABS.slice(1).map((tab) => [
      tab,
      api.cases.filter((c) => c.tab === tab).map((c, i) => caseRow(c, i + 1)),
    ]),
  );
  const design: TrustHubDesign = {
    hubStats: tiles(api),
    hubTeachers: api.applications.map((a, i) => row(a, i + 1, base)),
    hubCases,
    hubTabs: [...TABS],
    hubTabCounts: { ...api.tabs },
  };
  return {
    design,
    details: Object.fromEntries(api.applications.map((a) => [a.ref, detail(a)])),
    caseDetails: Object.fromEntries(api.cases.map((c) => [c.ref, caseDetail(c)])),
    ranges: ranges(api),
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const STATUS_WORD: Readonly<Record<HubRow['status'], string>> = {
  ready: 'Pending',
  review: 'Needs Review',
  flagged: 'Flagged',
  info: 'Info Requested',
  escalated: 'Under Investigation',
  approved: 'Approved',
  rejected: 'Rejected',
  blocked: 'Blocked',
};

/** The tab shown, as CSV: the applications on Teacher Verification, the cases on the others. */
export function hubCsv(tab: string, apps: readonly HubRow[], cases: readonly HubCase[], details: Readonly<Record<string, HubDetail>>): string {
  if (tab === TEACHERS) {
    const lines = apps.map((a) =>
      [a.id, a.appId, a.name, a.email, a.flag, a.qualification, a.subjects, a.risk, a.checks.map((c) => c.label).join('; '), `${a.date} ${a.time}`, STATUS_WORD[a.status], details[a.id]?.assignedTo ?? ''].map(cell).join(','),
    );
    return ['Reference,Application ID,Applicant,Email,Country,Qualification,Subjects,AI risk,AI checks,Applied,Status,Assigned to', ...lines].join('\n');
  }
  const lines = cases.map((c) => [c.id, c.title, c.owner, c.flag, c.signal, c.risk, c.reported, c.status, c.note ?? ''].map(cell).join(','));
  return ['Reference,Case,Owner,Country,Signal,AI risk,Reported,Status,Reason', ...lines].join('\n');
}
