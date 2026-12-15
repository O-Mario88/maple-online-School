import { payablesBooks, payablesCsv } from './payables-data';
import { PAYABLES_API } from './payables-sample';

describe('the teacher payables register as the design draws it', () => {
  const books = payablesBooks(PAYABLES_API, 'http://api.test');

  it('draws the six tiles, earnings and payouts against the same days last year', () => {
    expect(books.tpStats.map((s) => [s.label, s.value, s.delta ?? '', Boolean(s.down)])).toEqual([
      ['Total Earned (YTD)', 'UGX 3,486,750,000', '18.4%', false],
      ['Paid to Teachers', 'UGX 2,764,600,000', '16.9%', false],
      ['Awaiting Release', 'UGX 356,400,000', '', false],
      ['Reserves / Holds', 'UGX 148,200,000', '', false],
      ['Disputes', 'UGX 24,600,000', '', false],
      ['Total Liability', 'UGX 529,200,000', '', false],
    ]);
    expect(books.tpTotals).toEqual({ teachers: 1204, awaiting: 356_400_000, reserve: 148_200_000, dispute: 24_600_000, eligible: 428, pending: 37, onHold: 12 });
  });

  it('draws the trend in millions for each range', () => {
    expect(books.tpTrend.labels).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(books.tpTrend.earnings).toEqual([190, 230, 240, 250, 270, 275, 290, 300, 330, 360]);
    expect(books.tpTrend.outstanding.at(-1)).toBe(350);
    expect(books.tpRanges?.['This Quarter'].labels).toEqual(['Oct', 'Nov', 'Dec']);
    expect(books.tpRanges?.['Year to Date'].labels).toHaveLength(12);
  });

  it('turns teachers into the design’s rows, pictures from the API', () => {
    expect(books.teachers[0]).toEqual({
      id: 'TCH-000184', apiId: 41, name: 'Agnes Nanyonjo', subject: 'Mathematics', sessions: 12, earned: 48_600_000, paid: 40_000_000,
      reserve: 2_600_000, dispute: 0, photo: 'http://api.test/api/v1/site/assets/teachers/tch-000184.jpg', method: 'Mobile Money',
    });
    expect(books.teachers[1].hold).toBe('Tax ID (TIN) not on file');
    expect(books.teachers[2].photo).toBeUndefined();
  });

  it('dates the batches as the design writes them', () => {
    expect(books.tpBatches).toEqual([
      { id: 'PB-2026-041', teachers: 428, amount: 356_400_000, date: 'Dec 14, 2026', status: 'Scheduled' },
      { id: 'PB-2026-042', teachers: 37, amount: 48_200_000, date: 'Dec 21, 2026', status: 'Draft' },
    ]);
  });

  it('shows each batch waiting for its second approver as Awaiting 2nd', () => {
    const wait = (id: number, batch: string) => ({
      id, batch, teachers: batch ? 0 : 2, channel: 'Mobile Money', total_ugx: 4_800_000, requested_by: 'Grace Admin',
      requested_at: '2026-12-12T08:00:00Z', second_approver: 'Esther Achieng (CEO)', for_me: id === 3,
    });
    const waiting = payablesBooks({ ...PAYABLES_API, awaiting_batches: [wait(3, 'PB-2026-041'), wait(4, '')] }, 'http://api.test');
    const awaiting = (id: number, forMe: boolean) => ({ id, total: 4_800_000, by: 'Grace Admin', second: 'Esther Achieng (CEO)', forMe, channel: 'Mobile Money' });
    expect(waiting.tpBatches).toEqual([
      { id: 'AW-4', teachers: 2, amount: 4_800_000, date: 'Dec 12, 2026', status: 'Awaiting 2nd', awaiting: awaiting(4, false) },
      { id: 'PB-2026-041', teachers: 428, amount: 356_400_000, date: 'Dec 14, 2026', status: 'Awaiting 2nd', awaiting: awaiting(3, true) },
      { id: 'PB-2026-042', teachers: 37, amount: 48_200_000, date: 'Dec 21, 2026', status: 'Draft' },
    ]);
  });

  it('exports the register as CSV', () => {
    const csv = payablesCsv(books.teachers).split('\n');
    expect(csv[0]).toBe('Teacher,Teacher ID,Subject,Classes,Earned (UGX),Paid (UGX),Awaiting Release (UGX),Reserve (UGX),Dispute (UGX),Balance (UGX),Status');
    expect(csv[2]).toBe('Mary Atieno,TCH-000338,Biology,11,42000000,28000000,10000000,4000000,0,14000000,On Hold');
  });
});
