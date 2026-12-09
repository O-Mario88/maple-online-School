/**
 * The QR Scanner (school admin › Scan) on the Go API: each scan's answer, the scanner's day
 * (GET /api/v1/schools/{school}/scanner/) and the scans saved offline, mapped onto the shapes the approved design's
 * scanner draws. Printing badges turns the school's badge roll into a page of QR badges.
 */
import type { ScanLog } from '@/features/school/admin/scanState';
import type { components } from '@/lib/api/schema';
import { coverSource } from '@/lib/library/library';
import { kampalaClock } from '@/lib/school/attendance-design';
import { qrSvg } from '@/lib/school/claim-cards';
import type { ScanMode, ScanPerson } from '@/mock/school-admin';
import { Maple } from '@/constants/maple';

type Outcome = components['schemas']['ScanOutcome'];
type Day = components['schemas']['ScannerDay'];
type ApiMode = Outcome['mode'];
type BadgeRow = components['schemas']['ScanPersonRef'] & { code: string };

const MODE_KEY: Readonly<Record<ScanMode, ApiMode>> = { 'Gate Entry': 'entry', 'Gate Exit': 'exit', 'Lesson Check': 'lesson' };
const MODE_NAME: Readonly<Record<ApiMode, ScanMode>> = { entry: 'Gate Entry', exit: 'Gate Exit', lesson: 'Lesson Check' };
const OFFLINE_NOTE = 'Saved offline • Checked when it syncs';

export const modeKey = (m: ScanMode): ApiMode => MODE_KEY[m];

const nobody = (name: string, detail: string): ScanPerson => ({ id: name, name, detail, kind: 'Student', avatar: null, result: 'denied', message: '' });

/** One scan's answer as the scanner's result card and log show it. A scan counted already shows amber, as in the design. */
export function outcomeLog(o: Outcome, key: string, apiBase: string): ScanLog {
  const result = o.duplicate && o.result !== 'denied' ? 'late' : o.result;
  const person: ScanPerson = o.person
    ? {
        id: String(o.person.id),
        name: o.person.name,
        detail: o.person.detail,
        kind: o.person.role === 'teacher' ? 'Teacher' : 'Student',
        avatar: coverSource(o.person.photo, apiBase),
        result: o.result,
        message: o.message,
      }
    : nobody('Unknown badge', 'Not on this school’s roll');
  return { key, person, mode: MODE_NAME[o.mode], result, message: o.message, time: kampalaClock(o.scanned_at), synced: true, duplicate: o.duplicate };
}

/** Today's earlier scans by this scanner, from the API. */
export function recentLog(recent: Day['recent']): ScanLog[] {
  return recent.map((r) => ({
    key: `scan-${r.id}`,
    person: { ...nobody(r.name, ''), id: `person-${r.id}` },
    mode: MODE_NAME[r.mode],
    result: r.result,
    message: '',
    time: kampalaClock(r.scanned_at),
    synced: true,
    duplicate: false,
  }));
}

/** A scan waiting to be sent: a badge's code, or a person checked in by hand with the reason. */
export interface QueuedScan {
  client_key: string;
  mode: ApiMode;
  scanned_at: string;
  code?: string;
  person?: number;
  reason?: string;
  /** Who it is, when the scanner knows (a manual check-in). */
  name?: string;
}

export const emptyQueue: readonly QueuedScan[] = [];

/** Adds a scan to the offline queue; the same scan (same key) is kept once. */
export function enqueue(queue: readonly QueuedScan[], scan: QueuedScan): readonly QueuedScan[] {
  return queue.some((s) => s.client_key === scan.client_key) ? queue : [...queue, scan];
}

/** The queue without the scans the API has now answered. */
export function settle(queue: readonly QueuedScan[], sent: readonly string[]): readonly QueuedScan[] {
  return queue.filter((s) => !sent.includes(s.client_key));
}

/** The scans saved offline, newest first, as the log shows them until they sync. */
export function queuedLog(queue: readonly QueuedScan[]): ScanLog[] {
  return [...queue].reverse().map((s) => ({
    key: s.client_key,
    person: nobody(s.name ?? 'Badge scanned offline', ''),
    mode: MODE_NAME[s.mode],
    result: 'pending',
    message: OFFLINE_NOTE,
    time: kampalaClock(s.scanned_at),
    synced: false,
    duplicate: false,
  }));
}

/** The lesson a Lesson Check is for, as the design's strip writes it. */
export function lessonLine(l: Day['lesson']): string {
  if (!l) return 'No lesson on the timetable now';
  return [`${l.class} ${l.subject}`.trim(), l.teacher, l.room, `due ${kampalaClock(l.due)}`].filter(Boolean).join(' • ');
}

/** A key for a new scan, unique to this scanner. */
export function newClientKey(now: number = Date.now()): string {
  return `scan-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = `body{font-family:Arial,Helvetica,sans-serif;color:${Maple.navy};margin:24px}
h1{font-size:18px;margin:0 0 4px}p.lead{font-size:12px;color:${Maple.muted};margin:0 0 16px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.card{border:1px dashed ${Maple.borderStrong};border-radius:10px;padding:14px;display:flex;flex-direction:column;align-items:center;gap:6px;break-inside:avoid;text-align:center}
.card svg{width:150px;height:150px}.name{font-weight:700;font-size:15px}.meta{font-size:12px;color:${Maple.muted}}
@media print{body{margin:8mm}}`;

/**
 * The school's QR badges as a page to print: each badge's QR code (signed, so it can't be copied to someone else),
 * the person's name and class or subject, and the school. The code itself isn't printed as text.
 */
export function badgesHtml(badges: readonly BadgeRow[], school: string): string {
  const cards = badges
    .map((b) => `<div class="card">${qrSvg(b.code)}<div class="name">${escape(b.name)}</div><div class="meta">${escape(b.detail)}</div><div class="meta">${escape(school)}</div></div>`)
    .join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>QR badges · ${escape(school)}</title><style>${STYLE}</style></head><body><h1>QR badges</h1><p class="lead">${escape(school)}: cut along the dashed lines. Give each person their own badge.</p><div class="cards">${cards}</div></body></html>`;
}
