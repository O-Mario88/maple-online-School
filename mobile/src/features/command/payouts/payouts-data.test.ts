/**
 * The payouts page from the Go API, drawn as the design's Teacher Payout Approvals, Disbursals & Dispute Center: its
 * queue rows with the teachers' pictures and Kampala times, the six tiles and three summary rows with last month's
 * change as the design writes it, the transfers, retries, disputes, tab counts and refunds, and the CSV export.
 */
import { payoutsBooks, payoutsCsv } from './payouts-data';
import { PAYOUTS_API } from './payouts-sample';

const BASE = 'http://api.test';

describe('the payouts page as the design draws it', () => {
  const books = payoutsBooks(PAYOUTS_API, BASE);

  it('lists the queue as the design’s rows, numbered, with each teacher’s picture and when they asked in Kampala', () => {
    expect(books.payouts[0]).toEqual({
      n: 1, id: 'PO-1001', teacher: 'Sarah Namubiru', school: 'Green Valley Academy', amount: 3_250_000, method: 'MoMo', risk: 'High',
      submitted: 'Dec 9, 09:24 AM', avatar: `${BASE}/api/v1/site/assets/payouts/pp-sarah.png`, approvals: [], status: 'Pending',
    });
    expect(books.payouts[1].avatar).toBeUndefined();
    expect(books.payouts[2]).toMatchObject({ n: 3, status: 'Awaiting 2nd', approvals: ['Samuel Mugisha'] });
  });

  it('writes the tiles and the summary as the sample does, from the figures and last month’s', () => {
    expect(books.payoutStats.map((k) => [k.label, k.value, k.delta, Boolean(k.down)])).toEqual([
      ['Total Teachers', '12,480', '+2%', false],
      ['Approved Payouts', '11,872', '+3%', false],
      ['Total Payout Amount', 'UGX 1.84B', '+5%', false],
      ['Pending Approvals', '608', '-12%', true],
      ['Retry Queue', '187', '+8%', false],
      ['Disputes', '24', '+4%', false],
    ]);
    expect(books.summary.map((s) => [s.label, s.value, s.delta, s.values.length])).toEqual([
      ['Total Approved', 'UGX 1.84B', '+5%', 9],
      ['Pending Approval', 'UGX 213M', '+3%', 9],
      ["Today's Disbursals", 'UGX 276M', '+12%', 9],
    ]);
    expect(books.summary[0].values[8]).toBe(840_000_000);
  });

  it('shows the transfers, the retries (a person’s once tried three times), the disputes and the counts', () => {
    expect(books.disbursements).toEqual([{ when: 'Dec 8, 2026 04:15 PM', amount: 2_750_000, method: 'MoMo', status: 'Completed', ref: 'PAY-20261208-001' }]);
    expect(books.retries).toEqual([
      { id: 'TXN-784532', amount: 950_000, attempts: 2, next: 'Dec 9, 10:00 AM', status: 'Scheduled' },
      { id: 'TXN-784533', amount: 1_200_000, attempts: 3, next: 'Dec 9, 08:00 AM', status: 'Manual Review' },
    ]);
    expect(books.disputes).toEqual([{ id: 'DS-20261209-001', issue: 'Payment not received', status: 'Open', opened: 'Dec 9, 09:10 AM' }]);
    expect(books.payoutCounts).toEqual({ transfers: 11_872, retrying: 187, disputes: 24 });
    expect(books.refundCounts).toEqual({ total: 42, completed: 31, processing: 8, waiting: 3 });
    expect(books.admins).toEqual(['Grace Admin', 'Samuel Mugisha', 'Mary N.']);
  });

  it('exports the queue as CSV', () => {
    const csv = payoutsCsv(books.payouts);
    expect(csv.split('\n')[0]).toBe('Reference,Teacher,School,Amount (UGX),Method,Risk,Status,Submitted,Approved by');
    expect(csv.split('\n')[3]).toBe('PO-1006,Daniel Mugisha,Cornerstone Academy,2750000,MoMo,High,Awaiting 2nd,"Dec 9, 06:55 AM",Samuel Mugisha');
  });
});
