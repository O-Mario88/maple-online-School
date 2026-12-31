/**
 * The Roster Manager (school admin › Rosters) on the Go API: the page's answer (GET /api/v1/schools/{school}/roster-imports/)
 * mapped onto the shape the approved design draws, and the files it saves (a template, the rows still to fix).
 */
import type { components } from '@/lib/api/schema';
import { csv } from '@/lib/files/csv';
import type { RosterRow, RosterStatus } from '@/mock/school-admin';

type Page = components['schemas']['RosterPage'];
type Template = Page['templates'][number];
type Recent = Page['recent'][number];
type ApiStatus = components['schemas']['RosterImport']['rows'][number]['status'];

/** The import as the design's Roster Manager reads it. */
export interface RosterDesign {
  file: { name: string; size: string; rows: number };
  steps: readonly { title: string; body: string }[];
  fields: readonly string[];
  mapping: readonly (readonly string[])[];
  summary: { total: number; ready: number; review: number; duplicates: number; missing: number };
  templates: readonly string[];
  rows: readonly RosterRow[];
  recent: readonly { name: string; when: string; status: string; detail: string }[];
}

export type Audience = 'Students' | 'Teachers' | 'Parents';

/** The import's four steps, as the design numbers them. */
export const ROSTER_STEPS = [
  { title: 'Upload File', body: 'CSV or Excel' },
  { title: 'Map Columns', body: 'Match your columns' },
  { title: 'Review & Fix', body: 'Check for errors' },
  { title: 'Import', body: 'Add to your school' },
];

const STATUS: Readonly<Record<ApiStatus, RosterStatus>> = { ready: 'Ready', missing_email: 'Missing email', check: 'Needs fixing', duplicate: 'Duplicate' };
const AUDIENCE: Readonly<Record<Page['templates'][number]['audience'], Audience>> = { students: 'Students', teachers: 'Teachers', parents: 'Parents' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EMPTY_SUMMARY = { total: 0, ready: 0, review: 0, duplicates: 0, missing: 0 };

/** 12748800 as "12,450 KB". */
function kilobytes(bytes: number): string {
  const kb = Math.ceil(bytes / 1024);
  return `${String(kb).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} KB`;
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "Today, 10:24 AM" for today; "Oct 25, 2026" otherwise. */
function when(iso: string, now: Date): string {
  const d = new Date(iso);
  if (d.toDateString() === now.toDateString()) {
    const h = d.getHours();
    return `Today, ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** The page as the design draws it, the open import's id (or null) and whom it lists. */
export function rosterDesign(page: Page, now: Date): { roster: RosterDesign; importId: number | null; audience: Audience } {
  const open = page.open;
  const roster: RosterDesign = {
    file: open ? { name: open.file_name, size: kilobytes(open.file_bytes), rows: open.summary.total } : { name: '', size: kilobytes(0), rows: 0 },
    steps: ROSTER_STEPS,
    fields: page.fields,
    mapping: open ? open.mapping.map((m) => [m.column, m.field]) : [],
    summary: open ? open.summary : EMPTY_SUMMARY,
    templates: page.templates.map((t) => t.name),
    rows: (open?.rows ?? []).map((r) => ({ n: r.n, first: r.first, last: r.last, cls: r.class, dob: r.birth, gender: r.gender, phone: r.phone, email: r.email, status: STATUS[r.status], problems: r.problems })),
    recent: page.recent.map((r) => ({
      name: r.file_name,
      when: when(r.completed_at, now),
      status: r.errors > 0 ? 'Completed (with errors)' : 'Completed',
      detail: r.errors > 0 ? counted(r.errors, 'error') : counted(r.imported, 'record'),
    })),
  };
  return { roster, importId: open?.id ?? null, audience: AUDIENCE[open?.audience ?? 'students'] };
}

const SHORT: Readonly<Record<string, string>> = { 'Date of Birth': 'birth date', 'Class / Grade': 'class', 'Parent Email': 'email' };

/** A row's status as its cell shows it: what to check when more than the email is wrong ("Check birth date, class"). */
export function statusLabel(r: Pick<RosterRow, 'status' | 'problems'>): string {
  if (r.status !== 'Needs fixing' || !r.problems?.length) return r.status;
  return `Check ${r.problems.map((p) => SHORT[p.field] ?? p.field.toLowerCase()).join(', ')}`;
}

/** Whether a row waits for the school to put something right. */
export const needsReview = (r: Pick<RosterRow, 'status'>): boolean => r.status === 'Missing email' || r.status === 'Needs fixing';

/** "Students" as the API's "students". */
export const audienceKey = (a: string) => a.toLowerCase() as Template['audience'];

/** A blank roster: the headings Maple reads. */
export function templateCsv(t: Template): string {
  return csv([t.columns]);
}

/** The rows that still need fixing (something wrong, or already at the school), with why. */
export function errorsCsv(rows: readonly RosterRow[]): string {
  const head = ['Row', 'First Name', 'Last Name', 'Class', 'Date of Birth', 'Gender', 'Parent Phone', 'Parent Email', 'Status'];
  const bad = rows.filter((r) => r.status !== 'Ready');
  return csv([head, ...bad.map((r) => [r.n, r.first, r.last, r.cls, r.dob, r.gender, r.phone, r.email, r.problems?.length && r.status !== 'Duplicate' ? r.problems.map((p) => p.why).join(' ') : r.status])]);
}

/** The school's finished imports in a line. */
export function importHistory(recent: readonly Recent[]): string {
  if (recent.length === 0) return 'No finished imports in the last 120 days.';
  const added = recent.reduce((t, r) => t + r.imported, 0);
  const errors = recent.reduce((t, r) => t + r.errors, 0);
  return `${counted(recent.length, 'import')} in the last 120 days: ${counted(added, 'record')} added, ${errors ? counted(errors, 'error') : 'no errors'}.`;
}
