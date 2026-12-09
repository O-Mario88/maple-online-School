/**
 * Maple's invoices as the design's Invoices page shows them: the figures counted by the API, each invoice's row with
 * its status and who it is billed to, the tab counts, and its history in words.
 */
import { invoicesFromApi } from './invoices-data';
import { INVOICES_API } from './invoices-sample';

describe('Maple’s invoices for the Invoices page', () => {
  const v = invoicesFromApi(INVOICES_API);

  it('shows the figures the API counted, with no invented change since last month', () => {
    expect(v.kpis.map((k) => [k.label, k.value])).toEqual([
      ['Total Invoiced', 'UGX 24.0M'],
      ['Paid', 'UGX 250K'],
      ['Pending', 'UGX 18.8M'],
      ['Overdue', 'UGX 4.5M'],
      ['Institutions', '2'],
      ['Independent Students', '2'],
    ]);
    expect(v.kpis.every((k) => k.delta === undefined)).toBe(true);
  });

  it('lists every invoice, newest first, with its total, status and place', () => {
    expect(v.rows.map((r) => r.number)).toEqual(['INV-20261209-003', 'INV-20261208-004', 'INV-20261111-006', 'INV-20261209-005']);
    const [school, learner, overdue, draft] = v.rows;
    expect(school).toMatchObject({ n: 1, customer: 'Bright Future School', where: 'Gulu', issued: 'Dec 9, 2026', due: 'Dec 23, 2026', total: 18_750_000, status: 'Pending', tone: 'orange' });
    expect(learner).toMatchObject({ where: '(Individual)', status: 'Paid', tone: 'green', billedTo: 'Sarah Namubiru (parent or guardian)' });
    expect(overdue).toMatchObject({ status: 'Overdue', tone: 'red', balance: 4_500_000 });
    expect(draft).toMatchObject({ status: 'Draft', tone: 'grey', where: '(Individual)', billedTo: 'David Ojara' });
  });

  it('writes each payment, credit note and step of the history in words', () => {
    const [, learner, overdue] = v.rows;
    expect(learner.payments).toEqual(['RCT-20261208-004-1 • UGX 250,000 • Mobile Money (MoMo) • Dec 9, 2026']);
    expect(overdue.payments).toEqual(['CN-20261111-006-1 • −UGX 500,000 • Five learners left in week one']);
    expect(learner.history).toEqual([
      'Dec 9, 2026 • Flutterwave webhook: Payment of UGX 250,000 recorded (Mobile Money (MoMo)), receipt RCT-20261208-004-1',
      'Dec 8, 2026 • Mary N.: Invoice created',
    ]);
  });

  it('counts the invoices behind each tab', () => {
    expect(v.counts).toEqual({ all: 4, Institution: 2, Student: 2, Draft: 1, Overdue: 1 });
  });
});
