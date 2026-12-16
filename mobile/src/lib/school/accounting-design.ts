/**
 * The school's books from the Go API in the shapes the Accounting overview design draws: the four headline figures
 * with the change since last term and the budget used, the balance sheet's top level as shares, the year's income and
 * expenses in millions, vendor bills, a bank statement's reconciliation, the report each tile downloads, and recent
 * transactions as money in or out of the school's bank and cash accounts.
 */
import type { IconName } from '@/lib/icons';
import { Maple } from '@/constants/maple';
import type { Tone } from '@/features/portal/tokens';
import type { components, paths } from '@/lib/api/schema';

type Flows = components['schemas']['BooksFlows'];
type ApiBill = components['schemas']['BooksBill'];
type ApiStatement = components['schemas']['BooksStatement'];
type ApiEntry = components['schemas']['BooksEntry'];
type Overview = paths['/api/v1/schools/{school}/books/overview/']['get']['responses'][200]['content']['application/json'];
export type BalanceLine = Overview['balances'][number];
export type Trend = Overview['trend'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MILLION = 1_000_000;
const THOUSAND = 1_000;
const BILLION = 1_000_000_000;
const KAMPALA_OFFSET_MS = 3 * 3_600_000;
/** The trend's headroom above its tallest bar, and the gridlines it is drawn on. */
const HEADROOM = 1.15;
const TREND_TICKS = 6;
/** The design's colour for each share, and others for a sub-category the design doesn't show. */
const SHARE_COLORS: Readonly<Record<string, string>> = {
  'Current Assets': Maple.successText,
  'Fixed Assets': Maple.blue,
  'Current Liabilities': Maple.warning,
  'Long-term Liabilities': Maple.blue,
  Equity: Maple.blue,
};
const OTHER_COLORS: readonly string[] = [Maple.gold, Maple.blueLine, Maple.error, Maple.faint];

export interface Stat {
  value: string;
  short: string;
  label: string;
  sub: string;
  subTone?: Tone;
  icon: IconName;
  tone: Tone;
  progress?: number;
}

const grouped = (n: number): string => Math.round(Math.abs(n)).toLocaleString('en-US');
const sign = (n: number): string => (n < 0 ? '-' : '');

/** "UGX 482.5M", "UGX 950K", "UGX 2.0B". */
export function shortMoney(n: number): string {
  const a = Math.abs(n);
  const body = a >= BILLION ? `${(a / BILLION).toFixed(1)}B` : a >= MILLION ? `${(a / MILLION).toFixed(1)}M` : a >= THOUSAND ? `${Math.round(a / THOUSAND)}K` : `${Math.round(a)}`;
  return `${sign(n)}UGX ${body}`;
}

const fullMoney = (n: number): string => `${sign(n)}UGX ${grouped(n)}`;

/** "↑ 12% from last term" with the tone the design gives it: up is good for income and the surplus, bad for spending. */
function change(now: number, before: number | undefined, upIsGood: boolean): { sub: string; subTone?: Tone } {
  if (before === undefined || before === 0) return { sub: 'No figures for last term' };
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  const up = pct >= 0;
  return { sub: `${up ? '↑' : '↓'} ${Math.abs(pct)}% from last term`, subTone: up === upIsGood ? 'green' : 'red' };
}

/** The four headline figures: income, expenses, the surplus (or deficit) and the share of the budget used. */
export function overviewStats(now: Flows, before: Flows | null, budget: { budget_minor: number; spent_minor: number } | null): Stat[] {
  const surplus = now.income_minor - now.expenses_minor;
  const was = before ? before.income_minor - before.expenses_minor : undefined;
  const used = budget && budget.budget_minor > 0 ? budget.spent_minor / budget.budget_minor : null;
  const usedPct = used === null ? '-' : `${Math.round(used * 100)}%`;
  return [
    { value: fullMoney(now.income_minor), short: shortMoney(now.income_minor), label: 'Total Income', ...change(now.income_minor, before?.income_minor, true), icon: 'plus', tone: 'green' },
    { value: fullMoney(now.expenses_minor), short: shortMoney(now.expenses_minor), label: 'Total Expenses', ...change(now.expenses_minor, before?.expenses_minor, false), icon: 'minus', tone: 'red' },
    { value: fullMoney(surplus), short: shortMoney(surplus), label: 'Surplus / Deficit', ...change(surplus, was, true), icon: 'chart', tone: 'blue' },
    {
      value: usedPct,
      short: usedPct,
      label: 'Budget Utilization',
      sub: used === null ? 'No budget set' : used > 1 ? 'Over budget' : 'On Track',
      subTone: used === null ? undefined : used > 1 ? 'red' : 'green',
      icon: 'timer',
      tone: 'green',
      progress: used === null ? 0 : Math.min(used, 1),
    },
  ];
}

/** Whole percentages that add up to 100, each share rounded the way that keeps the total (largest remainder). */
function wholeShares(values: readonly number[]): number[] {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((x, y) => y[0] - x[0]);
  const missing = 100 - out.reduce((s, v) => s + v, 0);
  for (let k = 0; k < missing; k++) out[order[k % order.length][1]] += 1;
  return out;
}

/** The balance sheet's top level as the donut's shares: each asset and liability sub-category, and equity together. */
export function balanceShares(lines: readonly BalanceLine[]): { label: string; pct: number; color: string }[] {
  const groups: { label: string; value: number }[] = [];
  for (const l of lines) {
    const label = l.kind === 'equity' ? 'Equity' : l.sub;
    const g = groups.find((x) => x.label === label);
    if (g) g.value += l.balance_minor;
    else groups.push({ label, value: l.balance_minor });
  }
  const shown = groups.filter((g) => g.value > 0);
  const pcts = wholeShares(shown.map((g) => g.value));
  let other = 0;
  return shown.map((g, i) => ({ label: g.label, pct: pcts[i], color: SHARE_COLORS[g.label] ?? OTHER_COLORS[other++ % OTHER_COLORS.length] }));
}

const millions = (n: number): number => Math.round((n / MILLION) * 10) / 10;

/** A round top for the chart's axis above its tallest bar, so each of its gridlines falls on 1, 2 or 5 times a power of ten. */
function axisTop(tallest: number): number {
  const raw = Math.max(tallest * HEADROOM, 1) / TREND_TICKS;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((x) => x >= raw) ?? raw;
  return Math.round(step * TREND_TICKS * 10) / 10;
}

/** The year's income and expenses in millions: this year up to this month (in Kampala), a past year in full. */
export function trendBars(trend: Trend, now: Date): { labels: string[]; income: number[]; expenses: number[]; max: number } {
  const here = new Date(now.getTime() + KAMPALA_OFFSET_MS);
  const upTo = trend.year === here.getUTCFullYear() ? here.getUTCMonth() + 1 : 12;
  const months = trend.months.filter((m) => m.month <= upTo).sort((x, y) => x.month - y.month);
  const income = months.map((m) => millions(m.income_minor));
  const expenses = months.map((m) => millions(m.expenses_minor));
  return { labels: months.map((m) => MONTHS[m.month - 1]), income, expenses, max: axisTop(Math.max(0, ...income, ...expenses)) };
}

/** "Dec 20, 2026" from "2026-12-20". */
function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function designBill(b: ApiBill): { id: string; vendor: string; amount: number; due: string; status: string } {
  return { id: b.number, vendor: b.vendor, amount: b.amount_minor, due: dayLabel(b.due), status: b.status === 'part_paid' ? 'Part Paid' : capital(b.status) };
}

/** A statement's figures as the reconciliation card draws them; the share is of its lines matched to the books. */
export function statementView(s: ApiStatement): { month: string; bank: number; book: number; unreconciled: number; pct: number; reconciled: boolean } {
  const [y, m] = s.month.split('-').map(Number);
  const pct = s.lines ? Math.floor((s.matched / s.lines) * 100) : 100;
  return { month: `${MONTHS[m - 1]}, ${y}`, bank: s.bank_minor, book: s.book_minor, unreconciled: s.unreconciled_minor, pct, reconciled: s.unmatched_lines === 0 };
}

const REPORTS: Readonly<Record<string, string>> = {
  'Trial Balance': 'trial-balance',
  'Income & Expenditure': 'income-expenditure',
  'Balance Sheet': 'balance-sheet',
  'General Ledger': 'general-ledger',
  'Cash Flow Statement': 'cash-flow',
  'Budget vs Actual': 'budget-vs-actual',
};

export type ReportKind = 'trial-balance' | 'income-expenditure' | 'balance-sheet' | 'general-ledger' | 'cash-flow' | 'budget-vs-actual';

/** The report a tile downloads, by its title; none for a tile that isn't one report. */
export function reportKind(title: string): ReportKind | null {
  return (REPORTS[title] as ReportKind | undefined) ?? null;
}

export interface Transaction {
  title: string;
  body: string;
  when: string;
  amount: string;
  in: boolean;
  icon: IconName;
}

/**
 * Posted entries as money in or out of the school's bank and cash accounts: the body names the account on the other
 * side, and an entry between two of them is a transfer.
 */
export function recentTransactions(entries: readonly ApiEntry[], cash: ReadonlySet<string>, names: ReadonlyMap<string, string>): Transaction[] {
  return entries
    .filter((e) => e.status === 'posted')
    .map((e) => {
      const moved = e.lines.filter((l) => cash.has(l.account)).reduce((s, l) => s + l.debit_minor - l.credit_minor, 0);
      const other = e.lines.find((l) => !cash.has(l.account));
      const transfer = !other;
      const shown = transfer ? (e.lines.find((l) => l.debit_minor > 0) ?? e.lines[0]) : other;
      const total = e.lines.reduce((s, l) => s + l.debit_minor, 0);
      const amount = transfer || moved === 0 ? total : Math.abs(moved);
      const incoming = transfer || moved >= 0;
      return {
        title: e.description,
        body: names.get(shown?.account ?? '') ?? shown?.account ?? '',
        when: dayLabel(e.date),
        amount: `${incoming ? '+' : '-'} UGX ${grouped(amount)}`,
        in: incoming,
        icon: transfer ? 'swap' : incoming ? 'arrowRight' : 'arrowLeft',
      };
    });
}

/** A journal entry as the overview's Recent Journal Entries row: its totals either side and its day. */
export function journalRow(e: ApiEntry): { id: string; date: string; desc: string; debit: number; credit: number; status: string } {
  const debit = e.lines.reduce((s, l) => s + l.debit_minor, 0);
  const credit = e.lines.reduce((s, l) => s + l.credit_minor, 0);
  return { id: e.number, date: dayLabel(e.date), desc: e.description, debit, credit, status: capital(e.status) };
}
