/**
 * The verification queue from the Go API (GET /api/v1/command/trust-queue/) as the design draws it: the tiles with
 * each one's share of the total and the change since last month, the applications in the API's order with their
 * photos and Kampala times, the AI read Maple kept, and what the panel and the menu need about each (when it came in,
 * its documents, who has it and its audit trail). Applications made on Maple are named as the apply form names them.
 */
import type { QueueDetail, QueueRead, QueueRow, TrustQueueDesign } from '@/features/command/views/TrustQueueViews';
import { countryName, labelsOf, LEVELS } from '@/features/public/for-teachers/apply/application';

import type { TrustQueueApi } from './trust-queue-sample';

type ApiApplication = TrustQueueApi['applications'][number];
type Decision = ApiApplication['history'][number];

const KAMPALA = 'Africa/Kampala';

const day = (at: Date) => at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: KAMPALA });
const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: KAMPALA });

const count = (n: number) => n.toLocaleString('en-US');
const share = (n: number, total: number) => `${total ? Math.round((n / total) * 100) : 0}% of total`;

function tiles(api: TrustQueueApi): TrustQueueDesign['queueStats'] {
  const f = api.figures;
  const change = api.changes.total;
  return [
    { label: 'Total Applications', value: count(f.total), delta: `${Math.abs(change)}% from last month`, down: change < 0 || undefined, icon: 'people', tone: 'blue', bars: 'blue' },
    { label: 'Ready for Review', value: count(f.ready), caption: share(f.ready, f.total), icon: 'check', tone: 'green', bars: 'green' },
    { label: 'In Review', value: count(f.review), caption: share(f.review, f.total), icon: 'clock', tone: 'orange', bars: 'orange' },
    { label: 'Flagged', value: count(f.flagged), delta: share(f.flagged, f.total), icon: 'alert', tone: 'red', bars: 'red' },
  ];
}

function row(a: ApiApplication, n: number, base: string): QueueRow {
  const at = new Date(a.submitted_at);
  const maple = a.maple;
  return {
    n,
    id: a.ref,
    name: a.name,
    country: maple ? countryName(maple.country) : a.country,
    flag: a.flag,
    subjects: a.subjects,
    level: maple ? labelsOf(LEVELS, maple.levels) : a.level,
    avatar: a.photo ? `${base}${a.photo}` : undefined,
    checks: a.checks,
    score: a.score,
    safeguarding: a.safeguarding,
    status: a.status,
    submitted: day(at),
    time: clock(at),
    history: [],
  };
}

const DID: Readonly<Record<Exclude<Decision['action'], 'assign'>, string>> = {
  approve: 'Approved',
  reject: 'Rejected',
  block: 'Blocked',
  requestInfo: 'More information requested',
  escalate: 'Escalated to the Safeguarding Team',
  note: 'Note',
};

/** One entry of the audit trail as a sentence: "Note by Edwin Omario, Dec 8, 2026 12:00 PM: “…”". */
function trailLine(d: Decision): string {
  const at = new Date(d.at);
  const when = `${day(at)} ${clock(at)}`;
  if (d.action === 'assign') return `Assigned to ${d.by}, ${when}`;
  const what = d.action === 'approve' && d.override ? 'Approved over open checks' : DID[d.action];
  return `${what} by ${d.by}, ${when}${d.note ? `: “${d.note}”` : ''}`;
}

function detail(a: ApiApplication): QueueDetail {
  return {
    at: a.submitted_at,
    screened: !a.maple,
    read: a.read ?? null,
    documents: a.documents,
    assignedTo: a.assigned_to,
    trail: a.history.map(trailLine),
  };
}

const NO_READ: QueueRead = { confidence: '', rows: [], fit: [] };

export function trustQueueDesign(api: TrustQueueApi, base: string): { design: TrustQueueDesign; details: Readonly<Record<string, QueueDetail>> } {
  const kept = api.applications.find((a) => a.read)?.read ?? NO_READ;
  const design: TrustQueueDesign = {
    queue: api.applications.map((a, i) => row(a, i + 1, base)),
    queueStats: tiles(api),
    summary: { confidence: kept.confidence, rows: [...kept.rows], fit: [...kept.fit], documents: [] },
  };
  return { design, details: Object.fromEntries(api.applications.map((a) => [a.ref, detail(a)])) };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const CHECK_WORD = { ok: '', warn: ' (to check)', fail: ' (failed)' } as const;
const STATUS_WORD: Readonly<Record<QueueRow['status'], string>> = {
  ready: 'Ready',
  review: 'In Review',
  flagged: 'Flagged',
  info: 'Info Requested',
  escalated: 'Under Investigation',
  approved: 'Approved',
  rejected: 'Rejected',
  blocked: 'Blocked',
};

/** The applications shown, as CSV. */
export function queueCsv(rows: readonly QueueRow[], details: Readonly<Record<string, QueueDetail>>): string {
  const lines = rows.map((a) =>
    [
      a.id,
      a.name,
      a.country,
      a.subjects,
      a.level,
      a.checks.map((c) => `${c.label}${CHECK_WORD[c.state]}`).join('; '),
      a.score,
      a.safeguarding === 'clear' ? 'Clear' : 'Alert',
      STATUS_WORD[a.status],
      `${a.submitted} ${a.time}`,
      details[a.id]?.assignedTo ?? '',
    ]
      .map(cell)
      .join(','),
  );
  return ['Reference,Applicant,Country,Subjects,Level,AI checks,Quality score,Safeguarding,Status,Submitted,Assigned to', ...lines].join('\n');
}
