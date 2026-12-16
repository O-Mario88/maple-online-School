import type { FeeItem, Invoice, Payment } from './fees-overview';
import { arrearsAgeingCsv, arrearsCsv, cashBookCsv, chartCeiling, collectionsByGradeCsv, feesOverview, mobileMoneyCsv, paymentsCsv } from './fees-overview';

const NOW = new Date('2026-11-07T06:00:00Z'); // Saturday 7 Nov 2026, 09:00 in Kampala

const item = (id: number, name: string, amount: number, classLevel: number | null = null, term: number | null = 1, extra: Partial<FeeItem> = {}): FeeItem =>
  ({ id, school: 1, name, amount_minor: amount, currency: 'UGX', term, class_level: classLevel, applies_to: 'all', grade_group: null, created_at: '2026-09-01T08:00:00Z', ...extra }) as FeeItem;

const invoice = (id: number, student: number, name: string, total: number, paid: number, due: string | null, status: Invoice['status'] = paid >= total ? 'paid' : paid > 0 ? 'partially_paid' : 'issued'): Invoice =>
  ({ id, school: 1, student, student_name: name, class: 10 + student, number: `INV-${id}`, currency: 'UGX', total_minor: total, paid_minor: paid, credited_minor: 0, balance_minor: total - paid, status, due_date: due, created_at: '2026-09-01T08:00:00Z', lines: [] }) as Invoice;

const payment = (id: number, name: string, amount: number, at: string, status: Payment['status'] = 'successful', method = 'cash', invoice = id): Payment =>
  ({ id, school: 1, school_name: 'Kampala Hill', student: id, student_name: name, invoice, invoice_number: '', amount_minor: amount, currency: 'UGX', method, status, receipt_number: `RCT-${id}`, created_at: at, completed_at: at }) as Payment;

describe('feesOverview', () => {
  const items = [item(1, 'Tuition Fee', 450000), item(2, 'Boarding Fee', 1200000, 8, null)];
  const invoices = [
    invoice(1, 1, 'Daniel Okello', 600000, 600000, '2026-10-15'), // paid in full
    invoice(2, 2, 'Ruth Adong', 700000, 200000, '2026-09-20'), // 48 days overdue
    invoice(3, 3, 'John Otim', 450000, 0, '2026-10-20'), // 18 days overdue
    invoice(4, 4, 'Mary Achieng', 450000, 100000, '2026-11-30'), // owing, not yet due
    invoice(5, 5, 'Peter Opio', 900000, 0, '2026-10-01', 'void'), // cancelled: counts for nothing
  ];
  const payments = [
    payment(1, 'Daniel Okello', 600000, '2026-10-10T07:00:00Z'),
    payment(2, 'Ruth Adong', 200000, '2026-11-02T09:00:00Z', 'successful', 'mtn_momo'),
    payment(3, 'Mary Achieng', 100000, '2026-11-05T09:00:00Z', 'successful', 'cash', 4),
    payment(4, 'John Otim', 300000, '2026-11-06T09:00:00Z', 'failed'),
  ];
  const names = {
    levels: [{ id: 8, name: 'Senior 1' }],
    terms: [{ id: 1, name: 'Term 3, 2026' }],
    classes: [11, 12, 13, 14].map((id) => ({ id, title: `Class ${id}` })),
  };
  const o = feesOverview({ items, invoices, payments, now: NOW, names });

  it('totals what was billed, collected and is still owed, leaving out void invoices and failed payments', () => {
    expect(o.billed).toBe(2_200_000);
    expect(o.collected).toBe(900_000);
    expect(o.outstanding).toBe(1_300_000);
    expect(o.collectedShare).toBeCloseTo(900 / 2200);
  });

  it('counts each learner once: paid in full, part paid but not yet due, or in arrears', () => {
    expect(o.learners).toBe(4);
    expect(o.status).toEqual({ full: 1, partial: 1, arrears: 2 });
  });

  it('lists arrears by how long they are overdue, with a level a bursar acts on', () => {
    expect(o.arrears.map((a) => [a.name, a.amount, a.days, a.level])).toEqual([
      ['Ruth Adong', 500_000, 48, 'High'],
      ['John Otim', 450_000, 18, 'Medium'],
    ]);
  });

  it('shows the fee structures as set, naming the grade and term each applies to', () => {
    expect(o.structures.map((s) => [s.name, s.amount, s.grade, s.term])).toEqual([
      ['Tuition Fee', 450000, 'All Grades', 'Term 3, 2026'],
      ['Boarding Fee', 1200000, 'Secondary 1', 'Every term'],
    ]);
  });

  it('says who pays each fee and which classes it is for, as the school set it', () => {
    const rows = feesOverview({
      items: [
        item(1, 'Tuition Fee', 450000, 4),
        item(2, 'Boarding Fee', 1200000, 8, 1, { applies_to: 'boarding' }),
        item(3, 'ICT Fee', 250000, null, 1, { grade_group: 'Secondary' }),
        item(4, 'Transport', 90000, null, 1, { applies_to: 'day' }),
      ],
      invoices: [],
      payments: [],
      now: NOW,
      names: { levels: [{ id: 4, name: 'P4' }, { id: 8, name: 'S1' }] },
    }).structures;
    expect(rows.map((r) => [r.grade, r.to])).toEqual([
      ['Primary 4', 'All Students'],
      ['Secondary 1', 'Boarding Students'],
      ['Secondary', 'All Students'],
      ['All Grades', 'Day Scholars'],
    ]);
  });

  it('names the class each payment and debt belongs to', () => {
    expect(o.arrears.map((a) => a.cls)).toEqual(['Class 12', 'Class 13']);
    expect(o.payments.map((p) => p.cls)).toEqual(['Class 14', 'Class 12', 'Class 11']);
  });

  it('lists successful payments, newest first', () => {
    expect(o.payments.map((p) => p.name)).toEqual(['Mary Achieng', 'Ruth Adong', 'Daniel Okello']);
    expect(o.payments[1]).toMatchObject({ amount: 200000, method: 'MTN Mobile Money', receipt: 'RCT-2' });
  });

  it('charts collections for each of the last six months, in Kampala time', () => {
    expect(o.trend.map((t) => t.label)).toEqual(['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']);
    expect(o.trend.map((t) => t.collected)).toEqual([0, 0, 0, 0, 600000, 300000]);
  });

  it('adds what the school brought forward for the term to what its records count', () => {
    const forward = {
      billed: 1_000_000, collected: 400_000, outstanding: 500_000, students: 6,
      'status:full': 2, 'status:partial': 1, 'status:arrears': 3,
      'trend:collected:nov': 50_000, 'trend:outstanding:jun': 7_000,
    };
    const f = feesOverview({ items, invoices, payments, now: NOW, names, forward });
    expect([f.billed, f.collected, f.outstanding, f.learners]).toEqual([3_200_000, 1_300_000, 1_800_000, 10]);
    expect(f.collectedShare).toBeCloseTo(1.3 / 3.2);
    expect(f.status).toEqual({ full: 3, partial: 2, arrears: 5 });
    expect(f.trend.find((t) => t.label === 'Nov')?.collected).toBe(350_000);
    expect(f.trend.find((t) => t.label === 'Jun')?.outstanding).toBe(7_000);
    // Brought-forward figures are the whole school's: narrowing to primary or secondary counts the records alone.
    expect(feesOverview({ items, invoices, payments, now: NOW, names, forward, filter: { group: 'Primary' } }).billed).toBe(0);
  });

  it('charts the six months up to the end of a finished term', () => {
    const t = feesOverview({ items, invoices, payments, now: NOW, names, trendEnd: '2026-08-21' });
    expect(t.trend.map((m) => m.label)).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']);
    expect(feesOverview({ items, invoices, payments, now: NOW, names, trendEnd: '2027-01-08' }).trend.at(-1)?.label).toBe('Nov');
  });

  it('has nothing to show for a school that has billed nothing', () => {
    const empty = feesOverview({ items: [], invoices: [], payments: [], now: NOW });
    expect([empty.billed, empty.collectedShare, empty.learners, empty.arrears.length]).toEqual([0, 0, 0, 0]);
  });
});

describe('chartCeiling', () => {
  it('rounds the tallest bar up to a 1, 2 or 5 step so the axis reads cleanly', () => {
    expect(chartCeiling(0)).toBe(1);
    expect(chartCeiling(600_000)).toBe(1_000_000);
    expect(chartCeiling(1_300_000)).toBe(2_000_000);
    expect(chartCeiling(4_100_000)).toBe(5_000_000);
    expect(chartCeiling(5_000_000)).toBe(5_000_000);
  });
});

describe('csv exports', () => {
  it('writes the arrears list a bursar can open in a spreadsheet, quoting names with commas', () => {
    const rows = [{ student: 1, name: 'Adong, Ruth', cls: 'S1 East', amount: 500000, days: 48, level: 'High' as const }];
    expect(arrearsCsv(rows)).toBe('Learner,Class,Owed (UGX),Days overdue,Level\r\n"Adong, Ruth",S1 East,500000,48,High\r\n');
  });

  it('writes payments with their date in Kampala time', () => {
    const rows = [{ id: 1, name: 'Mary Achieng', cls: null, amount: 100000, method: 'Cash', receipt: 'RCT-3', at: '2026-11-04T22:30:00Z' }];
    expect(paymentsCsv(rows)).toBe('Date,Learner,Class,Amount (UGX),Method,Receipt\r\n2026-11-05,Mary Achieng,,100000,Cash,RCT-3\r\n');
  });
});

describe('feesOverview with an installment plan and bursaries', () => {
  const plan = [
    { id: 1, school: 1, term: 1, position: 1, title: 'First Installment', due_date: '2026-10-01', percent: 40 },
    { id: 2, school: 1, term: 1, position: 2, title: 'Final Installment', due_date: '2026-12-01', percent: 60 },
  ];
  const termInvoice = (id: number, student: number, name: string, total: number, paid: number, credited = 0): Invoice =>
    ({ ...invoice(id, student, name, total, paid, '2026-12-01'), term: 1, credited_minor: credited, balance_minor: total - paid - credited }) as Invoice;
  const o = feesOverview({
    items: [],
    invoices: [termInvoice(1, 1, 'Behind', 700000, 200000), termInvoice(2, 2, 'On Track', 700000, 300000), termInvoice(3, 3, 'Bursary', 700000, 100000, 200000)],
    payments: [],
    installments: plan,
    now: NOW,
  });

  it('puts a learner in arrears once they have paid less than the share already due', () => {
    // 40% of 700,000 = 280,000 fell due on 1 Oct; payments and bursaries both count.
    expect(o.arrears.map((a) => [a.name, a.amount, a.days])).toEqual([['Behind', 500000, 37]]);
    expect(o.status).toEqual({ full: 0, partial: 2, arrears: 1 });
  });

  it('totals what bursaries have waived apart from what was collected', () => {
    expect([o.collected, o.waived, o.outstanding]).toEqual([600000, 200000, 1_300_000]);
  });

  it('lists the plan as the installment schedule, with how much of each share is paid so far', () => {
    expect(o.schedule.map((s) => [s.title, s.due, s.percent])).toEqual([
      ['First Installment', '2026-10-01', 40],
      ['Final Installment', '2026-12-01', 60],
    ]);
  });
});

describe('feesOverview filters', () => {
  const inv = (id: number, term: number | null, cls: number): Invoice => ({ ...invoice(id, id, `L${id}`, 100000, 0, null), term, class: cls }) as Invoice;
  const names = { classes: [{ id: 1, title: 'P5 Blue', class_level_name: 'Primary 5' }, { id: 2, title: 'S2 East', class_level_name: 'Senior 2' }] };
  const all = [inv(1, 1, 1), inv(2, 1, 2), inv(3, 2, 1)];

  it('shows one term', () => {
    expect(feesOverview({ items: [], invoices: all, payments: [], names, filter: { term: 1 }, now: NOW }).learners).toBe(2);
  });

  it('shows primary or secondary classes only', () => {
    expect(feesOverview({ items: [], invoices: all, payments: [], names, filter: { group: 'Secondary' }, now: NOW }).learners).toBe(1);
  });
});

describe('the outstanding series', () => {
  it('is what was still owed at the end of each month', () => {
    const o = feesOverview({
      items: [],
      invoices: [{ ...invoice(1, 1, 'A', 600000, 600000, null), created_at: '2026-10-02T06:00:00Z' } as Invoice],
      payments: [payment(1, 'A', 600000, '2026-11-03T06:00:00Z')],
      now: NOW,
    });
    expect(o.trend.map((t) => t.outstanding)).toEqual([0, 0, 0, 0, 600000, 0]);
  });
});

describe('the fees reports', () => {
  it('ages arrears into 0–30, 31–60, 61–90 and over 90 days', () => {
    const rows = [30, 31, 75, 120].map((days, i) => ({ student: i, name: `L${i}`, cls: null, amount: 1000, days, level: 'High' as const }));
    expect(arrearsAgeingCsv(rows)).toBe('Days overdue,Learners,Owed (UGX)\r\n0–30,1,1000\r\n31–60,1,1000\r\n61–90,1,1000\r\nOver 90,1,1000\r\n');
  });

  it('keeps a daily cash book and the mobile money settlements', () => {
    const rows = [
      { id: 1, name: 'A', cls: null, amount: 5000, method: 'Cash', receipt: 'R1', at: '2026-11-02T06:00:00Z' },
      { id: 2, name: 'B', cls: null, amount: 7000, method: 'MTN Mobile Money', receipt: 'R2', at: '2026-11-02T08:00:00Z' },
      { id: 3, name: 'C', cls: null, amount: 9000, method: 'Airtel Money', receipt: 'R3', at: '2026-11-03T08:00:00Z' },
    ];
    expect(cashBookCsv(rows)).toBe('Date,Payments,Received (UGX)\r\n2026-11-02,2,12000\r\n2026-11-03,1,9000\r\n');
    expect(mobileMoneyCsv(rows)).toBe('Date,Learner,Network,Amount (UGX),Receipt\r\n2026-11-02,B,MTN Mobile Money,7000,R2\r\n2026-11-03,C,Airtel Money,9000,R3\r\n');
  });

  it('collects by grade from the classes billed', () => {
    const names = { classes: [{ id: 11, title: 'P1A', class_level_name: 'Primary 1' }, { id: 12, title: 'P1B', class_level_name: 'Primary 1' }] };
    const invs = [{ ...invoice(1, 1, 'A', 100, 40, null), class: 11 }, { ...invoice(2, 2, 'B', 100, 60, null), class: 12 }] as Invoice[];
    expect(collectionsByGradeCsv(invs, names)).toBe('Grade,Learners,Billed (UGX),Collected (UGX),Outstanding (UGX)\r\nPrimary 1,2,200,100,100\r\n');
  });
});
