/**
 * Maple's invoices in the shape the design's Invoices page draws: its rows (amounts in each invoice's own currency,
 * the history in Kampala days), the KPI tiles with their change since last month, the tab totals, the date ranges and
 * the Create Invoice dialog's lists and rates, all from GET /api/v1/command/invoices/.
 */
import { invoicesBilling, invoicesCsv } from './invoices-data';
import { INVOICES_API } from './invoices-sample';

describe('Maple’s invoices on the design’s Invoices page', () => {
  const b = invoicesBilling(INVOICES_API);

  it('dates the page from the API and opens the newest invoice', () => {
    expect(b.TODAY).toBe('2026-12-09');
    expect(b.featuredInvoice).toBe('INV-20261209-003');
    expect(b.invoices.map((i) => [i.n, i.id])).toEqual([
      [1, 'INV-20261209-003'],
      [2, 'INV-20261208-004'],
      [3, 'INV-20261111-006'],
      [4, 'INV-20261209-005'],
    ]);
  });

  it('shows each figure with its change since last month, as the design’s tiles do', () => {
    expect(b.invoiceStats.map((k) => [k.label, k.value, k.delta, Boolean(k.down), k.caption])).toEqual([
      ['Total Invoiced', 'UGX 2.48B', '28%', false, 'vs. last month'],
      ['Paid', 'UGX 1.92B', '78%', false, 'vs. last month'],
      ['Pending', 'UGX 412.6M', '12%', false, 'vs. last month'],
      ['Overdue', 'UGX 152.9M', '41%', true, 'vs. last month'],
      ['Institutions', '158', '12%', false, 'active this month'],
      ['Independent Students', '624', '24%', false, 'active this month'],
    ]);
    expect(b.invoiceStats.map((k) => [k.icon, k.tone])).toEqual([
      ['receipt', 'blue'],
      ['check', 'green'],
      ['clock', 'orange'],
      ['alert', 'red'],
      ['people', 'purple'],
      ['cap', 'blue'],
    ]);
  });

  it('opens the newest invoice still owed, as the design does', () => {
    const [school, learner] = INVOICES_API.invoices;
    const paidFirst = invoicesBilling({ ...INVOICES_API, invoices: [learner, school] });
    expect(paidFirst.featuredInvoice).toBe('INV-20261209-003');
    const allPaid = invoicesBilling({ ...INVOICES_API, invoices: [learner] });
    expect(allPaid.featuredInvoice).toBe('INV-20261208-004');
  });

  it('claims no change when last month had nothing', () => {
    const quiet = invoicesBilling({ ...INVOICES_API, months: INVOICES_API.months.map((m, n) => (n === 1 ? { ...m, invoiced_ugx: 0 } : m)) });
    expect(quiet.invoiceStats[0].delta).toBeUndefined();
  });

  it('counts each tab as the API does', () => {
    expect(b.invoiceTotals).toEqual({ all: 446, Institution: 232, Student: 214, Draft: 12, Overdue: 68, Recurring: 176 });
  });

  it('keeps each invoice in its own currency, with its terms, history and who it is billed to', () => {
    const [school, learner, overdue, kenyan] = b.invoices;
    expect(school).toMatchObject({ type: 'Institution', customer: 'Bright Future School', place: 'Gulu', currency: 'UGX', recurring: true, terms: 'Net 14', taxRate: 0, discount: 0 });
    expect(school.lines[0]).toEqual({ description: 'Secondary Tuition', qty: 100, unitPrice: 150_000 });
    expect(school.audit).toEqual([
      { at: 'Dec 9, 2026', by: 'Mary N.', action: 'Invoice sent with payment link and QR code' },
      { at: 'Dec 9, 2026', by: 'Mary N.', action: 'Invoice created' },
    ]);
    // 22:30 on Dec 7 in UTC is already Dec 8 in Kampala.
    expect(learner.audit[1]).toEqual({ at: 'Dec 8, 2026', by: 'Mary N.', action: 'Invoice created' });
    expect(learner).toMatchObject({ learnerAge: 15, guardian: { name: 'Sarah Namubiru', verified: true }, terms: 'Due on receipt' });
    expect(learner.payments).toEqual([{ id: 'RCT-20261208-004-1', receipt: 'RCT-20261208-004-1', amount: 250_000, method: 'Mobile Money (MoMo)', date: 'Dec 9, 2026' }]);
    expect(overdue.credits).toEqual([{ id: 'CN-20261111-006-1', number: 'CN-20261111-006-1', amount: 500_000, reason: 'Five learners left in week one', date: 'Nov 20, 2026' }]);
    expect(kenyan).toMatchObject({ currency: 'KES', draft: true, learnerAge: 19, guardian: undefined });
    expect(kenyan.lines[0].unitPrice).toBe(10_440);
  });

  it('offers the customers, price list and rates the API keeps', () => {
    expect(b.institutionCustomers).toEqual(['Bright Future School', "St. Mark's College"]);
    expect(b.learnerCustomers).toEqual([
      { name: 'Amina Namubiru', age: 15, guardian: 'Sarah Namubiru' },
      { name: 'Joel Mugisha', age: 13, guardian: undefined },
      { name: 'David Ojara', age: 18, guardian: undefined },
    ]);
    expect(b.catalogue).toEqual([
      { item: 'Secondary Tuition (per learner, term)', price: 150_000, for: 'Institution' },
      { item: 'Math Mastery Subject', price: 250_000, for: 'Student' },
      { item: 'Live Class Package (1 month)', price: 300_000, for: 'Student' },
    ]);
    expect(b.fxRates).toEqual({ UGX: 1, KES: 0.0348, USD: 0.00027 });
  });

  it('offers this month, last month and the quarter before as the date ranges', () => {
    expect(b.ranges).toEqual(['Dec 1, 2026 – Dec 31, 2026', 'Nov 1, 2026 – Nov 30, 2026', 'Sep 1, 2026 – Nov 30, 2026']);
  });

  it('exports the invoices shown as a CSV, quoting what needs it', () => {
    const withComma = invoicesCsv([{ ...b.invoices[0], customer: 'Gulu, "North" School' }], b.TODAY).split('\n')[1];
    expect(withComma).toContain(',"Gulu, ""North"" School",');
    const csv = invoicesCsv(b.invoices.slice(2, 4), b.TODAY).split('\n');
    expect(csv[0]).toBe('Invoice No.,Type,Customer,Place,Description,Issue Date,Due Date,Currency,Total,Balance,Status');
    expect(csv[1]).toBe('INV-20261111-006,Institution,St. Mark\'s College,Jinja,Subscription – 50 Students,2026-11-11,2026-11-25,UGX,5000000,4500000,Overdue');
    expect(csv[2]).toBe('INV-20261209-005,Student,David Ojara,Nairobi,Live Class Package (1 month),2026-12-09,2026-12-23,KES,10440,10440,Draft');
  });
});
