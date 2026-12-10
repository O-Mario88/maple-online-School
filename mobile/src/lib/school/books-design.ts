/**
 * The school's books from the Go API in the shapes the Chart of Accounts and Journal Entries designs draw: accounts as
 * the design's BookAccount, each account's activity, the Academic Year and Term pickers from the school's terms (a
 * closed term shows its balances at its close), the balance trend in millions of shillings, the change in the number
 * of accounts since a year before, and the chart as a spreadsheet out and in.
 */
import type { AccountType } from '@/features/school/accounting/books';
import type { components } from '@/lib/api/schema';
import type { BookAccount, BookEntry } from '@/mock/school-books';

type ApiAccount = components['schemas']['BooksAccount'];
type Activity = components['schemas']['BooksChart']['activity'][number];
type Term = components['schemas']['Term'];
type ApiType = components['schemas']['BooksAccountType'];
type ApiEntry = components['schemas']['BooksEntry'];
type EntryInput = components['schemas']['BooksEntryInput'];

export type ImportRow = {
  code: string;
  name: string;
  type: ApiType;
  sub: string;
  parent?: string;
  description?: string;
  opening_minor?: number;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
/** Kampala keeps UTC+3 all year. */
const KAMPALA_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;
const MILLION = 1_000_000;
const TYPES: readonly AccountType[] = ['Asset', 'Liability', 'Equity', 'Income', 'Expense'];

const kampala = (iso: string): Date => new Date(Date.parse(iso) + KAMPALA_OFFSET_MS);
const pad = (n: number): string => String(n).padStart(2, '0');

/** "Dec 10, 2026" in Kampala. */
function dayLabel(iso: string): string {
  const t = kampala(iso);
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}, ${t.getUTCFullYear()}`;
}

/** "Dec 10, 2026, 10:24" in Kampala, as the design stamps an account. */
export function stampLabel(iso: string): string {
  const t = kampala(iso);
  return `${dayLabel(iso)}, ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** Kampala's day for a moment, "2026-12-10". */
export function kampalaDay(at: Date): string {
  return new Date(at.getTime() + KAMPALA_OFFSET_MS).toISOString().slice(0, 10);
}

/** "Dec 5, 2026, 09:45 AM" in Kampala, as the design stamps an entry. */
function clockLabel(iso: string): string {
  const t = kampala(iso);
  const h = t.getUTCHours();
  return `${dayLabel(iso)}, ${pad(h % 12 || 12)}:${pad(t.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

/** A journal entry as the design's BookEntry: one that reverses another shows as Reversing. */
export function bookEntry(e: ApiEntry): BookEntry {
  const posted = e.status === 'posted';
  return {
    id: e.number,
    date: e.date,
    description: e.description,
    lines: e.lines.map((l) => ({ account: l.account, debit: l.debit_minor, credit: l.credit_minor })),
    status: e.reverses ? 'Reversing' : posted ? 'Posted' : 'Draft',
    reverses: e.reverses ?? undefined,
    reversedBy: e.reversed_by ?? undefined,
    recurring: e.recurring,
    createdBy: e.created_by,
    createdAt: clockLabel(e.created_at),
    postedBy: posted ? e.posted_by : undefined,
    postedAt: posted && e.posted_at ? clockLabel(e.posted_at) : undefined,
    source: e.recurring ? 'Recurring Entry' : 'Manual Entry',
    notes: e.notes || e.description,
    attachments: e.attachments.map((f) => f.name),
  };
}

const typeName = (t: ApiType): AccountType => (t.charAt(0).toUpperCase() + t.slice(1)) as AccountType;

export function bookAccount(a: ApiAccount): BookAccount {
  return {
    code: a.code,
    name: a.name,
    type: typeName(a.type),
    sub: a.sub,
    status: a.status === 'active' ? 'Active' : 'Inactive',
    parent: a.parent ?? undefined,
    description: a.description || undefined,
    opening: a.opening_minor,
    created: stampLabel(a.created_at),
    updated: stampLabel(a.updated_at),
  };
}

/** An account's own changes, newest first: "Dec 10, 2026 • Sarah Namutebi: edited 4101". */
export function accountActivity(activity: readonly Activity[], code: string): readonly string[] {
  return activity.filter((l) => l.account === code).map((l) => `${dayLabel(l.at)} • ${l.actor || 'Maple'}: ${l.line}`);
}

export interface BookTerm {
  id: number;
  /** "Term 3": the year is the Academic Year picker's. */
  label: string;
  start: string;
  end: string;
}

export interface BookPeriods {
  years: readonly string[];
  /** The year and term the page opens on: the term under way, else the active one, else the latest. */
  year: string;
  term: BookTerm | null;
  terms: (year: string) => readonly BookTerm[];
  /** The day a term's balances stand at: its close once it has closed; null (today) while it runs. */
  asOf: (term: BookTerm) => string | null;
}

const yearOf = (t: Term): string => t.start_date.slice(0, 4);
const termLabel = (t: Term): string => t.name.replace(new RegExp(`[ ,]+${yearOf(t)}$`), '').trim() || t.name;

export function bookPeriods(terms: readonly Term[], now: Date): BookPeriods {
  const today = kampalaDay(now);
  const sorted = [...terms].sort((p, q) => p.start_date.localeCompare(q.start_date));
  const years = [...new Set(sorted.map(yearOf))].sort((p, q) => q.localeCompare(p));
  const open = sorted.find((t) => t.start_date <= today && today <= t.end_date) ?? sorted.find((t) => t.is_active) ?? sorted[sorted.length - 1];
  const asBook = (t: Term): BookTerm => ({ id: t.id, label: termLabel(t), start: t.start_date, end: t.end_date });
  return {
    years,
    year: open ? yearOf(open) : '',
    term: open ? asBook(open) : null,
    terms: (year) => sorted.filter((t) => yearOf(t) === year).map(asBook),
    asOf: (t) => (t.end < today ? t.end : null),
  };
}

/** The year's month-end balances in millions of shillings, with a scale rounded up to a tidy step. */
export function trendSeries(t: { year: number; labels: readonly string[]; values: readonly number[] }): { labels: readonly string[]; values: readonly number[]; max: number } {
  const values = t.values.map((v) => Math.round((v / MILLION) * 10) / 10);
  const top = Math.max(0, ...values);
  const step = top <= 10 ? 10 : 10 ** Math.floor(Math.log10(top));
  return { labels: t.labels, values, max: Math.max(10, Math.ceil(top / step) * step) };
}

/** The change in the number of accounts since a year before, "25%"; null when none stood then. */
export function accountsDelta(accounts: readonly Pick<ApiAccount, 'created_at'>[], now: Date): string | null {
  const yearAgo = now.getTime() - 365 * DAY_MS;
  const then = accounts.filter((a) => Date.parse(a.created_at) <= yearAgo).length;
  if (then === 0) return null;
  return `${Math.round(((accounts.length - then) / then) * 100)}%`;
}

/** A spreadsheet cell: quoted when it holds a comma, quote or line break. */
function cell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HEADER = ['Code', 'Account Name', 'Type', 'Sub-Category', 'Parent', 'Balance (UGX)', 'Status', 'Description'];

export function chartCsv(accounts: readonly BookAccount[], balance: (a: BookAccount) => number): string {
  const rows = accounts.map((a) => [a.code, a.name, a.type, a.sub, a.parent ?? '', balance(a), a.status, a.description ?? '']);
  return [HEADER, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

/** Splits CSV text into rows of cells, honouring quotes. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(value);
      value = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, value]);
      row = [];
      value = '';
    } else value += c;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

const COLUMN_NAMES: Readonly<Record<string, keyof ImportRow>> = {
  code: 'code',
  'account name': 'name',
  name: 'name',
  type: 'type',
  'sub-category': 'sub',
  sub: 'sub',
  parent: 'parent',
  description: 'description',
  'balance (ugx)': 'opening_minor',
  opening: 'opening_minor',
};

/** The accounts in a spreadsheet, read by its headings (the chart's own export imports again). */
export function accountsFromCsv(text: string): { accounts: ImportRow[] } | { error: string } {
  const [head, ...body] = csvRows(text);
  const keys = (head ?? []).map((h) => COLUMN_NAMES[h.trim().toLowerCase()]);
  if (!(['code', 'name', 'type', 'sub'] as const).every((k) => keys.includes(k))) return { error: 'The spreadsheet needs Code, Account Name, Type and Sub-Category columns.' };
  if (body.length === 0) return { error: 'The spreadsheet has no accounts.' };
  const accounts: ImportRow[] = [];
  for (const [n, cells] of body.entries()) {
    const read = (k: keyof ImportRow): string => (cells[keys.indexOf(k)] ?? '').trim();
    const type = TYPES.find((t) => t.toLowerCase() === read('type').toLowerCase());
    if (!type) return { error: `Row ${n + 2}: ${read('type') || 'a blank'} is not a type (Asset, Liability, Equity, Income or Expense).` };
    const row: ImportRow = { code: read('code'), name: read('name'), type: type.toLowerCase() as ApiType, sub: read('sub') };
    if (read('parent')) row.parent = read('parent');
    if (read('description')) row.description = read('description');
    const opening = read('opening_minor').replace(/[^\d-]/g, '');
    if (keys.includes('opening_minor') && opening) row.opening_minor = Number(opening);
    accounts.push(row);
  }
  return { accounts };
}

/** What the API said was wrong with an import: its detail, then each wrong row. */
export function importProblem(error: { detail?: string; rows?: readonly { row: number; code: string; problem: string }[] } | undefined, fallback = 'The accounts could not be imported.'): string {
  if (!error?.detail) return fallback;
  const rows = (error.rows ?? []).map((r) => `Row ${r.row} (${r.code}): ${r.problem}.`);
  return [error.detail, ...rows].join(' ');
}

/** A KPI's change against the term before, as the design writes it; none when that term had none to compare. */
export function termChange(now: number, before: number | undefined): { delta: string; down: boolean } | null {
  if (!before) return null;
  const change = Math.round(((now - before) / before) * 100);
  return { delta: `${Math.abs(change)}%`, down: change < 0 };
}

type ActivityIcon = 'undo' | 'cart' | 'arrowUp' | 'edit';
export type JournalEvent = { who: string; what: string; when: string; icon: ActivityIcon };

/** Recent Activity from the entries themselves: who created, posted and reversed each, newest first. */
export function journalActivity(entries: readonly ApiEntry[]): JournalEvent[] {
  const events: { at: number; rank: number; e: JournalEvent }[] = [];
  for (const x of entries) {
    const posted = x.status === 'posted' && x.posted_at ? x.posted_at : null;
    if (x.reverses) {
      events.push({ at: Date.parse(posted ?? x.created_at), rank: 1, e: { who: x.posted_by || x.created_by, what: `reversed ${x.reverses} with ${x.number}`, when: clockLabel(posted ?? x.created_at), icon: 'undo' } });
      continue;
    }
    const draft = x.status === 'draft';
    events.push({ at: Date.parse(x.created_at), rank: 0, e: { who: x.created_by, what: `created ${x.number}${draft ? ' (Draft)' : ''}`, when: clockLabel(x.created_at), icon: draft ? 'cart' : 'edit' } });
    if (posted) events.push({ at: Date.parse(posted), rank: 1, e: { who: x.posted_by, what: `posted ${x.number}`, when: clockLabel(posted), icon: 'arrowUp' } });
  }
  return events.sort((p, q) => q.at - p.at || q.rank - p.rank).map((x) => x.e);
}

const JOURNAL_HEADER = ['Reference', 'Date', 'Description', 'Account', 'Account Name', 'Debit (UGX)', 'Credit (UGX)', 'Status'];

/** The entries as a spreadsheet, one row per line, in the columns an import reads. */
export function journalCsv(entries: readonly ApiEntry[], name: (code: string) => string): string {
  const rows = entries.flatMap((e) => {
    const status = bookEntry(e).status;
    return e.lines.map((l) => [e.number, e.date, e.description, l.account, name(l.account), l.debit_minor, l.credit_minor, status]);
  });
  return [JOURNAL_HEADER, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

type EntryColumn = 'reference' | 'date' | 'description' | 'account' | 'debit' | 'credit' | 'notes';
const ENTRY_COLUMNS: Readonly<Record<string, EntryColumn>> = {
  reference: 'reference',
  'reference no.': 'reference',
  date: 'date',
  description: 'description',
  account: 'account',
  'account code': 'account',
  debit: 'debit',
  'debit (ugx)': 'debit',
  credit: 'credit',
  'credit (ugx)': 'credit',
  notes: 'notes',
};

/** Shillings in a cell, "1,800,000" or blank for none; null when the cell isn't an amount. */
function shillings(v: string): number | null {
  const s = v.replace(/[,\s]/g, '');
  if (!s) return 0;
  return /^\d+$/.test(s) ? Number(s) : null;
}

/**
 * The entries in a spreadsheet, one row per line, read by its headings: lines with one Reference make one entry (or,
 * without a Reference column, lines with one date and description). The page's own export imports again.
 */
export function entriesFromCsv(text: string): { entries: EntryInput[] } | { error: string } {
  const [head, ...body] = csvRows(text);
  const keys = (head ?? []).map((h) => ENTRY_COLUMNS[h.trim().toLowerCase()]);
  if (!(['date', 'description', 'account', 'debit', 'credit'] as const).every((k) => keys.includes(k))) return { error: 'The spreadsheet needs Date, Description, Account, Debit and Credit columns.' };
  if (body.length === 0) return { error: 'The spreadsheet has no entries.' };
  const byKey = new Map<string, EntryInput>();
  for (const [n, cells] of body.entries()) {
    const read = (k: EntryColumn): string => (cells[keys.indexOf(k)] ?? '').trim();
    const debit = shillings(read('debit'));
    const credit = shillings(read('credit'));
    const bad = debit === null ? read('debit') : credit === null ? read('credit') : null;
    if (bad !== null) return { error: `Row ${n + 2}: ${bad} is not an amount in shillings.` };
    const key = keys.includes('reference') && read('reference') ? read('reference') : `${read('date')}|${read('description')}`;
    const line = { account: read('account'), debit_minor: debit ?? 0, credit_minor: credit ?? 0 };
    const found = byKey.get(key);
    if (found) {
      byKey.set(key, { ...found, lines: [...found.lines, line] });
      continue;
    }
    const e: EntryInput = { date: read('date'), description: read('description'), lines: [line] };
    byKey.set(key, read('notes') ? { ...e, notes: read('notes') } : e);
  }
  return { entries: [...byKey.values()] };
}
