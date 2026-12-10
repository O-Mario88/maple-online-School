import type { components } from '@/lib/api/schema';

import { accountActivity, accountsDelta, accountsFromCsv, bookAccount, bookEntry, bookPeriods, chartCsv, importProblem, trendSeries } from './books-design';

type ApiAccount = components['schemas']['BooksAccount'];
type Term = components['schemas']['Term'];

const account = (over: Partial<ApiAccount> = {}): ApiAccount => ({
  id: 1,
  code: '4101',
  name: 'Tuition Fees - Primary',
  type: 'income',
  sub: 'School Fees',
  status: 'active',
  parent: '4100',
  description: 'Fees for Primary section students',
  is_bank: false,
  role: 'fee_income',
  opening_minor: 1_500_000,
  balance_minor: 98_450_000,
  used: true,
  created_at: '2025-06-01T07:30:00Z',
  updated_at: '2026-12-10T07:24:00Z',
  created_by: 'Sarah Namutebi',
  ...over,
});

const term = (id: number, name: string, start: string, end: string, active = false): Term => ({ id, institution: 9, name, start_date: start, end_date: end, is_active: active });

describe('the Chart of Accounts on the API', () => {
  test('an account reads as the design writes it, in Kampala time', () => {
    const a = bookAccount(account());
    expect(a).toEqual({
      code: '4101',
      name: 'Tuition Fees - Primary',
      type: 'Income',
      sub: 'School Fees',
      status: 'Active',
      parent: '4100',
      description: 'Fees for Primary section students',
      opening: 1_500_000,
      created: 'Jun 1, 2025, 10:30',
      updated: 'Dec 10, 2026, 10:24',
    });
    expect(bookAccount(account({ parent: null, description: '', status: 'inactive' }))).toMatchObject({ parent: undefined, description: undefined, status: 'Inactive' });
  });

  test("an account's activity is its own changes, newest first, as the design writes them", () => {
    const lines = accountActivity(
      [
        { line: 'edited 4101', actor: 'Sarah Namutebi', at: '2026-12-10T07:24:00Z', account: '4101' },
        { line: 'added 5205 Rent', actor: 'Sarah Namutebi', at: '2026-12-09T07:00:00Z', account: '5205' },
        { line: 'added 4101 Tuition', actor: 'Mary N.', at: '2026-12-01T07:00:00Z', account: '4101' },
      ],
      '4101',
    );
    expect(lines).toEqual(['Dec 10, 2026 • Sarah Namutebi: edited 4101', 'Dec 1, 2026 • Mary N.: added 4101 Tuition']);
  });

  test('the year and term pickers come from the school’s terms, opening on the term under way', () => {
    const p = bookPeriods(
      [term(8, 'Term 1 2026', '2026-02-02', '2026-05-01'), term(7, 'Term 2 2026', '2026-05-25', '2026-08-21'), term(1, 'Term 3 2026', '2026-10-11', '2027-01-09', true), term(4, 'Term 3 2025', '2025-09-15', '2025-12-05')],
      new Date('2026-12-10T09:00:00Z'),
    );
    expect(p.years).toEqual(['2026', '2025']);
    expect(p.year).toBe('2026');
    expect(p.terms('2026').map((t) => t.label)).toEqual(['Term 1', 'Term 2', 'Term 3']);
    expect(p.term).toMatchObject({ id: 1, label: 'Term 3' });
    expect(p.terms('2025').map((t) => t.id)).toEqual([4]);
  });

  test('a term that has closed shows its balances at its close; one under way shows today’s', () => {
    const today = new Date('2026-12-10T09:00:00Z');
    const p = bookPeriods([term(7, 'Term 2 2026', '2026-05-25', '2026-08-21'), term(1, 'Term 3 2026', '2026-10-11', '2027-01-09', true)], today);
    expect(p.asOf(p.terms('2026')[0])).toBe('2026-08-21');
    expect(p.asOf(p.terms('2026')[1])).toBeNull();
    expect(bookPeriods([], today)).toMatchObject({ years: [], term: null, year: '' });
  });

  test('the trend is in millions of shillings, with a scale that fits it', () => {
    const t = trendSeries({ year: 2026, labels: ['Jan', 'Feb'], values: [61_000_000, 283_400_000] });
    expect(t.values).toEqual([61, 283.4]);
    expect(t.max).toBe(300);
    expect(trendSeries({ year: 2026, labels: ['Jan'], values: [0] }).max).toBe(10);
  });

  test('the change in accounts counts those that stood a year before', () => {
    const now = new Date('2026-12-10T09:00:00Z');
    const old = account({ created_at: '2025-11-01T00:00:00Z' });
    const fresh = account({ created_at: '2026-11-01T00:00:00Z' });
    expect(accountsDelta([old, old, old, old, fresh], now)).toBe('25%');
    expect(accountsDelta([fresh], now)).toBeNull();
  });

  test('the export lists each account with its balance', () => {
    const csv = chartCsv([bookAccount(account({ name: 'Fees, "Primary"' }))], () => 98_450_000);
    expect(csv.split('\n')).toEqual(['Code,Account Name,Type,Sub-Category,Parent,Balance (UGX),Status,Description', '4101,"Fees, ""Primary""",Income,School Fees,4100,98450000,Active,Fees for Primary section students']);
  });

  test('an import the API refuses names each wrong row', () => {
    expect(importProblem({ detail: 'Nothing was imported.', rows: [{ row: 3, code: '9999', problem: 'no type has that code' }] })).toBe('Nothing was imported. Row 3 (9999): no type has that code.');
    expect(importProblem(undefined)).toBe('The accounts could not be imported.');
  });

  test('a spreadsheet of accounts reads by its headings, so the export imports again', () => {
    const exported = chartCsv([bookAccount(account({ name: 'Fees, "Primary"' }))], () => 98_450_000);
    expect(accountsFromCsv(exported)).toEqual({
      accounts: [{ code: '4101', name: 'Fees, "Primary"', type: 'income', sub: 'School Fees', parent: '4100', description: 'Fees for Primary section students', opening_minor: 98_450_000 }],
    });
    expect(accountsFromCsv('code,name,type,sub\r\n5205,Rent,Expense,Premises\r\n')).toEqual({ accounts: [{ code: '5205', name: 'Rent', type: 'expense', sub: 'Premises' }] });
    expect(accountsFromCsv('code,name\n5205,Rent')).toEqual({ error: 'The spreadsheet needs Code, Account Name, Type and Sub-Category columns.' });
    expect(accountsFromCsv('Code,Account Name,Type,Sub-Category\n')).toEqual({ error: 'The spreadsheet has no accounts.' });
    expect(accountsFromCsv('Code,Account Name,Type,Sub-Category\n5205,Rent,Costs,Premises')).toEqual({ error: 'Row 2: Costs is not a type (Asset, Liability, Equity, Income or Expense).' });
  });

  test('a journal entry reads as the design writes it; one that reverses another is Reversing', () => {
    const e = bookEntry({
      id: 7, number: 'JE-1024', date: '2026-12-05', description: 'Student Refund', notes: '', status: 'posted', recurring: false,
      reverses: 'JE-1018', reversed_by: null, created_by: 'Mary N.', created_at: '2026-12-05T06:45:00Z', posted_by: 'Mary N.', posted_at: '2026-12-05T07:00:00Z',
      lines: [{ account: '4101', debit_minor: 300_000, credit_minor: 0 }, { account: '1001', debit_minor: 0, credit_minor: 300_000 }],
    });
    expect(e).toEqual({
      id: 'JE-1024', date: '2026-12-05', description: 'Student Refund', status: 'Reversing', reverses: 'JE-1018', reversedBy: undefined, recurring: false,
      lines: [{ account: '4101', debit: 300_000, credit: 0 }, { account: '1001', debit: 0, credit: 300_000 }],
      createdBy: 'Mary N.', createdAt: 'Dec 5, 2026, 09:45 AM', postedBy: 'Mary N.', postedAt: 'Dec 5, 2026, 10:00 AM',
      source: 'Manual Entry', notes: 'Student Refund', attachments: [],
    });
    expect(bookEntry({ ...{ id: 8, number: 'JE-1031', date: '2026-12-10', description: 'Laptops', notes: 'For the lab', status: 'draft', recurring: true, reverses: null, reversed_by: null, created_by: 'James O.', created_at: '2026-12-10T13:12:00Z', posted_by: '', posted_at: null, lines: [] } })).toMatchObject({
      status: 'Draft', postedBy: undefined, postedAt: undefined, source: 'Recurring Entry', notes: 'For the lab', createdAt: 'Dec 10, 2026, 04:12 PM',
    });
  });
});
