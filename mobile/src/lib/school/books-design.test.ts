import type { components } from '@/lib/api/schema';

import { accountActivity, accountsDelta, accountsFromCsv, bookAccount, bookEntry, bookPeriods, chartCsv, entriesFromCsv, importProblem, journalActivity, journalCsv, termChange, trendSeries } from './books-design';

type ApiAccount = components['schemas']['BooksAccount'];
type Term = components['schemas']['Term'];
type ApiEntry = components['schemas']['BooksEntry'];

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
      attachments: [{ id: 3, name: 'Refund_Form.pdf', size: 2048 }],
      approval: { needed: false, approved_by: '', approved_at: null, rejected_by: '', rejection: '' },
    });
    expect(e).toEqual({
      id: 'JE-1024', date: '2026-12-05', description: 'Student Refund', status: 'Reversing', reverses: 'JE-1018', reversedBy: undefined, recurring: false,
      lines: [{ account: '4101', debit: 300_000, credit: 0 }, { account: '1001', debit: 0, credit: 300_000 }],
      createdBy: 'Mary N.', createdAt: 'Dec 5, 2026, 09:45 AM', postedBy: 'Mary N.', postedAt: 'Dec 5, 2026, 10:00 AM',
      source: 'Manual Entry', notes: 'Student Refund', attachments: ['Refund_Form.pdf'],
    });
    expect(bookEntry({ ...{ id: 8, number: 'JE-1031', date: '2026-12-10', description: 'Laptops', notes: 'For the lab', status: 'draft', recurring: true, reverses: null, reversed_by: null, created_by: 'James O.', created_at: '2026-12-10T13:12:00Z', posted_by: '', posted_at: null, lines: [], attachments: [], approval: { needed: false, approved_by: '', approved_at: null, rejected_by: '', rejection: '' } } })).toMatchObject({
      status: 'Draft', postedBy: undefined, postedAt: undefined, source: 'Recurring Entry', notes: 'For the lab', createdAt: 'Dec 10, 2026, 04:12 PM',
    });
  });
});

const entry = (over: Partial<ApiEntry> = {}): ApiEntry => ({
  id: 1,
  number: 'JE-1024',
  date: '2026-12-05',
  description: 'Rent Payment (December)',
  notes: '',
  status: 'posted',
  recurring: false,
  reverses: null,
  reversed_by: null,
  created_by: 'Grace A.',
  created_at: '2026-12-05T06:45:00Z',
  posted_by: 'Sarah Namutebi',
  posted_at: '2026-12-05T07:00:00Z',
  attachments: [],
  approval: { needed: false, approved_by: '', approved_at: null, rejected_by: '', rejection: '' },
  lines: [
    { account: '5205', debit_minor: 1_800_000, credit_minor: 0 },
    { account: '1001', debit_minor: 0, credit_minor: 1_800_000 },
  ],
  ...over,
});

describe('the Journal Entries page on the API', () => {
  test('a reversing entry keeps the reason it was reversed for as its notes', () => {
    expect(bookEntry(entry({ number: 'JE-1025', reverses: 'JE-1024', notes: 'Paid twice' }))).toMatchObject({ status: 'Reversing', source: 'Manual Entry', reverses: 'JE-1024', notes: 'Paid twice' });
  });

  test("each KPI's change is against the term before, and none when that term had none", () => {
    expect(termChange(120, 100)).toEqual({ delta: '20%', down: false });
    expect(termChange(80, 100)).toEqual({ delta: '20%', down: true });
    expect(termChange(5, 5)).toEqual({ delta: '0%', down: false });
    expect(termChange(5, 0)).toBeNull();
    expect(termChange(5, undefined)).toBeNull();
  });

  test('recent activity is who created, posted and reversed entries, newest first', () => {
    const list = [
      entry({ number: 'JE-1025', reverses: 'JE-1024', created_by: 'Mary N.', posted_by: 'Mary N.', created_at: '2026-12-09T08:00:00Z', posted_at: '2026-12-09T08:00:00Z' }),
      entry({ number: 'JE-1026', status: 'draft', created_by: 'James O.', created_at: '2026-12-08T10:00:00Z', posted_by: '', posted_at: null }),
      entry(),
    ];
    expect(journalActivity(list)).toEqual([
      { who: 'Mary N.', what: 'reversed JE-1024 with JE-1025', when: 'Dec 9, 2026, 11:00 AM', icon: 'undo' },
      { who: 'James O.', what: 'created JE-1026 (Draft)', when: 'Dec 8, 2026, 01:00 PM', icon: 'cart' },
      { who: 'Sarah Namutebi', what: 'posted JE-1024', when: 'Dec 5, 2026, 10:00 AM', icon: 'arrowUp' },
      { who: 'Grace A.', what: 'created JE-1024', when: 'Dec 5, 2026, 09:45 AM', icon: 'edit' },
    ]);
  });

  test('the export lists each line of each entry, so it imports again as drafts', () => {
    const text = journalCsv([entry({ description: 'Rent, December' })], (code) => (code === '5205' ? 'Rent' : 'Cash at Bank'));
    expect(text.split('\n')).toEqual([
      'Reference,Date,Description,Account,Account Name,Debit (UGX),Credit (UGX),Status',
      'JE-1024,2026-12-05,"Rent, December",5205,Rent,1800000,0,Posted',
      'JE-1024,2026-12-05,"Rent, December",1001,Cash at Bank,0,1800000,Posted',
    ]);
    expect(entriesFromCsv(text)).toEqual({
      entries: [{ date: '2026-12-05', description: 'Rent, December', lines: [{ account: '5205', debit_minor: 1_800_000, credit_minor: 0 }, { account: '1001', debit_minor: 0, credit_minor: 1_800_000 }] }],
    });
  });

  test('a spreadsheet of entries groups its lines by reference and says what is missing', () => {
    const text = 'Date,Description,Account,Debit,Credit,Reference\n2026-12-01,Water,5206,"50,000",,W1\n2026-12-01,Water,1001,,50000,W1\n2026-12-02,Fuel,5207,20000,,F1\n2026-12-02,Fuel,1003,,20000,F1\n';
    const read = entriesFromCsv(text);
    expect('entries' in read && read.entries.map((e) => [e.description, e.lines.length, e.lines[0].debit_minor])).toEqual([['Water', 2, 50_000], ['Fuel', 2, 20_000]]);
    expect(entriesFromCsv('Date,Description\n2026-12-01,Water\n')).toEqual({ error: 'The spreadsheet needs Date, Description, Account, Debit and Credit columns.' });
    expect(entriesFromCsv('Date,Description,Account,Debit,Credit\n2026-12-01,Water,5206,fifty,\n')).toEqual({ error: 'Row 2: fifty is not an amount in shillings.' });
  });
});
