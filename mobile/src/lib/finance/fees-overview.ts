import type { components } from '@/lib/api/schema';
import { MONTH_SHORT, schoolDay } from '@/lib/format/dates';

import type { FeeItem, Invoice, Payment } from './fees';

export type { FeeItem, Invoice, Payment };
export type Installment = components['schemas']['Installment'];
export { arrearsAgeingCsv, arrearsCsv, cashBookCsv, collectionsByGradeCsv, feeStatementsCsv, mobileMoneyCsv, paymentsCsv } from './fees-reports';

/**
 * The school fees page, worked out from the school's fee items, invoices, payments and installment
 * plan. Cancelled (void) invoices and payments that didn't go through count for nothing, payments and
 * bursaries both settle what is owed, and every "today" and "this month" is Kampala's.
 */

export type ArrearsLevel = 'High' | 'Medium' | 'Low';
export type GradeGroup = 'Primary' | 'Secondary';

export interface ArrearsRow {
  student: number;
  name: string;
  cls: string | null;
  /** What the learner still owes in all. */
  amount: number;
  /** Days since the first share they haven't paid fell due. */
  days: number;
  level: ArrearsLevel;
}

export interface PaymentRow {
  id: number;
  name: string;
  cls: string | null;
  amount: number;
  method: string;
  receipt: string | null;
  at: string;
}

export interface ScheduleRow {
  id: number;
  title: string;
  due: string;
  percent: number;
  past: boolean;
}

/** Names the API gives separately, so rows can say "Senior 1" or "Term 3, 2026" instead of an id. */
export interface FeeNames {
  levels?: readonly { id: number; name: string }[];
  terms?: readonly { id: number; name: string }[];
  classes?: readonly { id: number; title: string; class_level_name?: string }[];
}

/** What the page's pickers narrow it to: one term, and primary or secondary classes. */
export interface FeesFilter {
  term?: number | null;
  group?: GradeGroup | null;
}

export interface FeesOverview {
  currency: string;
  billed: number;
  collected: number;
  /** What bursaries and scholarships have waived. */
  waived: number;
  outstanding: number;
  /** Collected as a share of billed, 0–1. */
  collectedShare: number;
  learners: number;
  status: { full: number; partial: number; arrears: number };
  arrears: ArrearsRow[];
  /** grade: "Primary 4", "Secondary" or "All Grades"; to: who pays it ("All Students", "Boarding Students"). */
  structures: { id: number; name: string; amount: number; grade: string; term: string; to: string }[];
  payments: PaymentRow[];
  /** The installment plan of the term on show. */
  schedule: ScheduleRow[];
  trend: { label: string; collected: number; outstanding: number }[];
  /** The invoices the filter keeps, for the reports. */
  invoices: Invoice[];
}

/** A bursar chases debts more than a month old first, then those past two weeks. */
const HIGH_AFTER_DAYS = 30;
const MEDIUM_AFTER_DAYS = 14;
const TREND_MONTHS = 6;
const WHOLE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

const METHOD: Readonly<Record<string, string>> = { cash: 'Cash', bank: 'Bank', mtn_momo: 'MTN Mobile Money', airtel_money: 'Airtel Money', card: 'Card' };

export function paymentMethodLabel(method: string): string {
  return METHOD[method] ?? method;
}

/** What the school brought forward for a term (GET /finance/brought-forward/), by measure. */
export type FeesForward = Readonly<Record<string, number>>;

const PAYERS: Readonly<Record<string, string>> = { all: 'All Students', boarding: 'Boarding Students', day: 'Day Scholars' };
export const ALL_GRADES = 'All Grades';

/** A class level as the page names it: "P4" and "Senior 1" read "Primary 4" and "Secondary 1". */
export function gradeName(level: string): string {
  const m = /^(p|primary|s|senior|secondary)\s*(\d+)$/i.exec(level.trim());
  if (!m) return level;
  return `${/^p/i.test(m[1]) ? 'Primary' : 'Secondary'} ${m[2]}`;
}

/** Primary or secondary, from a class level's name ("Primary 5", "P5", "Senior 2", "S2"). */
export function gradeGroup(levelName: string | undefined): GradeGroup | null {
  if (!levelName) return null;
  if (/^(p\d|primary|nursery|baby|middle|top)/i.test(levelName)) return 'Primary';
  if (/^(s\d|senior|secondary|form)/i.test(levelName)) return 'Secondary';
  return null;
}

function arrearsLevel(days: number): ArrearsLevel {
  if (days > HIGH_AFTER_DAYS) return 'High';
  if (days > MEDIUM_AFTER_DAYS) return 'Medium';
  return 'Low';
}

/** Whole days from a YYYY-MM-DD day to the school's today; positive once it has passed. */
function daysPast(day: string, today: string): number {
  return Math.round((Date.parse(today) - Date.parse(day.slice(0, 10))) / DAY_MS);
}

const sum = (values: readonly number[]): number => values.reduce((total, v) => total + v, 0);
const settled = (inv: Invoice) => inv.paid_minor + (inv.credited_minor ?? 0);

/** The share of an invoice due by today and the first day an unpaid share fell due (null: nothing late). */
function lateSince(inv: Invoice, plan: readonly Installment[], today: string): string | null {
  const steps = plan.filter((s) => s.term === inv.term).sort((a, b) => a.position - b.position);
  if (steps.length === 0) return inv.due_date !== null && inv.due_date.slice(0, 10) < today && inv.balance_minor > 0 ? inv.due_date.slice(0, 10) : null;
  let share = 0;
  for (const s of steps) {
    share += s.percent;
    if (s.due_date >= today) return null;
    if (inv.total_minor * share > WHOLE * settled(inv)) return s.due_date;
  }
  return null;
}

function arrearsFor(invoices: readonly Invoice[], plan: readonly Installment[], today: string, classOf: (inv: Invoice) => string | null): ArrearsRow[] {
  const byStudent = new Map<number, { invs: Invoice[]; since: string[] }>();
  for (const inv of invoices) {
    const since = lateSince(inv, plan, today);
    if (since === null) continue;
    const entry = byStudent.get(inv.student) ?? { invs: [], since: [] };
    byStudent.set(inv.student, { invs: [...entry.invs, inv], since: [...entry.since, since] });
  }
  return [...byStudent.entries()]
    .map(([student, { invs, since }]) => {
      const owed = sum(invoices.filter((i) => i.student === student).map((i) => i.balance_minor));
      const days = Math.max(...since.map((d) => daysPast(d, today)));
      return { student, name: invs[0].student_name, cls: classOf(invs[0]), amount: owed, days, level: arrearsLevel(days) };
    })
    .sort((a, b) => b.days - a.days || b.amount - a.amount);
}

function statusFor(invoices: readonly Invoice[], arrears: readonly ArrearsRow[]): FeesOverview['status'] {
  const owing = new Set(invoices.filter((inv) => inv.balance_minor > 0).map((inv) => inv.student));
  const late = new Set(arrears.map((a) => a.student));
  const students = new Set(invoices.map((inv) => inv.student));
  return { full: students.size - owing.size, partial: [...owing].filter((s) => !late.has(s)).length, arrears: late.size };
}

/** The six months up to and including the last one charted (this one, or the month the term ended), as YYYY-MM keys with short names. */
function months(now: Date, end?: string | null): { key: string; label: string }[] {
  const today = schoolDay(now);
  const last = end && end.slice(0, 10) < today ? end.slice(0, 10) : today;
  const [year, month] = last.split('-').map(Number);
  return Array.from({ length: TREND_MONTHS }, (_, i) => {
    const first = new Date(Date.UTC(year, month - 1 - (TREND_MONTHS - 1 - i), 1));
    return { key: first.toISOString().slice(0, 7), label: MONTH_SHORT[first.getUTCMonth()] };
  });
}

/** Each month's collections, and what was still owed at its end (bursaries count from the invoice's day). */
function trendFor(invoices: readonly Invoice[], payments: readonly PaymentRow[], now: Date, end: string | null | undefined, forward: FeesForward): FeesOverview['trend'] {
  const month = (at: string) => schoolDay(at).slice(0, 7);
  return months(now, end).map(({ key, label }) => {
    const billed = sum(invoices.filter((i) => month(i.created_at) <= key).map((i) => i.total_minor - (i.credited_minor ?? 0)));
    const paid = sum(payments.filter((p) => month(p.at) <= key).map((p) => p.amount));
    const brought = (series: string) => forward[`trend:${series}:${label.toLowerCase()}`] ?? 0;
    return {
      label,
      collected: sum(payments.filter((p) => month(p.at) === key).map((p) => p.amount)) + brought('collected'),
      outstanding: Math.max(0, billed - paid) + brought('outstanding'),
    };
  });
}

function lookup<T extends { id: number }>(rows: readonly T[] | undefined, label: (row: T) => string): (id: number | null | undefined) => string | null {
  const names = new Map((rows ?? []).map((r) => [r.id, label(r)]));
  return (id) => (id == null ? null : (names.get(id) ?? null));
}

/** The term whose plan the schedule shows: the one picked, else the one most invoices are for. */
function scheduleTerm(invoices: readonly Invoice[], plan: readonly Installment[], picked: number | null | undefined): number | null {
  if (picked != null) return picked;
  const counts = new Map<number, number>();
  for (const inv of invoices) if (inv.term != null) counts.set(inv.term, (counts.get(inv.term) ?? 0) + 1);
  const busiest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return busiest ?? plan[0]?.term ?? null;
}

interface OverviewInput {
  items: readonly FeeItem[];
  invoices: readonly Invoice[];
  payments: readonly Payment[];
  installments?: readonly Installment[];
  names?: FeeNames;
  filter?: FeesFilter;
  now?: Date;
  /** The term's figures from before the records; added unless the page is narrowed to primary or secondary. */
  forward?: FeesForward;
  /** The last day of the term on show: a finished term's chart ends with its last month. */
  trendEnd?: string | null;
}

export function feesOverview(input: OverviewInput): FeesOverview {
  const now = input.now ?? new Date();
  const today = schoolDay(now);
  const plan = input.installments ?? [];
  const f = input.filter ?? {};
  const classes = new Map((input.names?.classes ?? []).map((c) => [c.id, c]));
  const level = lookup(input.names?.levels, (l) => l.name);
  const termName = lookup(input.names?.terms, (t) => t.name);
  const groupOf = (inv: Invoice) => gradeGroup(inv.class != null ? classes.get(inv.class)?.class_level_name : undefined);
  const invoices = input.invoices.filter((inv) => inv.status !== 'void' && (f.term == null || inv.term === f.term) && (f.group == null || groupOf(inv) === f.group));
  const kept = new Map(invoices.map((inv) => [inv.id, inv]));
  const filtered = f.term != null || f.group != null;
  const classOf = (inv: Invoice | undefined) => (inv?.class != null ? (classes.get(inv.class)?.title ?? null) : null);
  const payments: PaymentRow[] = input.payments
    .filter((p) => p.status === 'successful' && (p.invoice !== null ? kept.has(p.invoice) : !filtered))
    .map((p) => ({ id: p.id, name: p.student_name, cls: classOf(p.invoice !== null ? kept.get(p.invoice) : undefined), amount: p.amount_minor, method: paymentMethodLabel(p.method), receipt: p.receipt_number, at: p.completed_at ?? p.created_at }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const forward: FeesForward = f.group == null ? (input.forward ?? {}) : {};
  const brought = (measure: string) => forward[measure] ?? 0;
  const billed = sum(invoices.map((inv) => inv.total_minor)) + brought('billed');
  const collected = sum(invoices.map((inv) => inv.paid_minor)) + brought('collected');
  const arrears = arrearsFor(invoices, plan, today, classOf);
  const term = scheduleTerm(invoices, plan, f.term);
  const status = statusFor(invoices, arrears);
  return {
    currency: invoices[0]?.currency ?? input.items[0]?.currency ?? 'UGX',
    billed,
    collected,
    waived: sum(invoices.map((inv) => inv.credited_minor ?? 0)),
    outstanding: sum(invoices.map((inv) => inv.balance_minor)) + brought('outstanding'),
    collectedShare: billed === 0 ? 0 : collected / billed,
    learners: new Set(invoices.map((inv) => inv.student)).size + brought('students'),
    status: { full: status.full + brought('status:full'), partial: status.partial + brought('status:partial'), arrears: status.arrears + brought('status:arrears') },
    arrears,
    structures: input.items
      .filter((item) => f.term == null || item.term === null || item.term === f.term)
      .map((item) => {
        const levelName = level(item.class_level);
        return {
          id: item.id,
          name: item.name,
          amount: item.amount_minor,
          grade: levelName ? gradeName(levelName) : (item.grade_group ?? ALL_GRADES),
          term: item.term === null ? 'Every term' : (termName(item.term) ?? 'One term'),
          to: PAYERS[item.applies_to] ?? PAYERS.all,
        };
      }),
    payments,
    schedule: plan
      .filter((s) => s.term === term)
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ id: s.id, title: s.title, due: s.due_date, percent: s.percent, past: s.due_date < today })),
    trend: trendFor(invoices, payments, now, input.trendEnd, forward),
    invoices,
  };
}

/** The top of a chart's axis: the tallest value rounded up to 1, 2 or 5 times a power of ten. */
export function chartCeiling(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((s) => s * power >= max) ?? 10;
  return step * power;
}
