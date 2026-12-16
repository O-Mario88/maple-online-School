import { transactionsBooks, transactionsCsv } from './transactions-data';
import { TRANSACTIONS_API } from './transactions-sample';

describe('Maple’s payments as the design draws them', () => {
  const books = transactionsBooks(TRANSACTIONS_API, 'http://api.test');

  it('draws the six tiles, the value’s change on the window before', () => {
    expect(books.txnStats.map((s) => [s.label, s.value, s.delta ?? '', s.caption ?? ''])).toEqual([
      ['Total Transaction Value', 'UGX 4,862,750,000', '12.4%', 'vs. previous 30 days'],
      ['Successful Payments', '4,723', '', '96.8%'],
      ['Pending', '86', '', '1.8%'],
      ['Failed', '42', '', '0.9%'],
      ['Refunded', '27', '', 'UGX 18,750,000'],
      ['Chargebacks', '6', '', 'UGX 4,200,000'],
    ]);
    expect(books.txnTotals).toEqual({ value: 4_862_750_000, count: 4878, successful: 4723, pending: 86, failed: 42, refunded: 27, refundedValue: 18_750_000, chargebacks: 6, chargebackValue: 4_200_000 });
  });

  it('names the window and compares the success rate and MRR', () => {
    expect(books.window).toEqual({ label: 'Nov 9 – Dec 9, 2026', from: '2026-11-09', today: '2026-12-09' });
    expect(books.insight).toEqual({ successDelta: '1.6', successUp: true, mrr: 468_750_000, mrrDelta: '8.4', mrrUp: true });
  });

  it('draws the chart in millions and keeps six providers before Others', () => {
    expect(books.volume).toEqual({ labels: ['Nov 9', '', 'Dec 9'], value: [130, 170, 400], count: [430, 520, 840] });
    expect(books.byProvider.map((p) => p.label)).toEqual(['Stripe', 'Flutterwave', 'Paystack', 'Mobile Money', 'Pesapal', 'Bank Transfer', 'Others']);
    expect(books.byProvider[6].value).toBe(273_500_000);
  });

  it('turns payments into the design’s rows at Kampala times, pictures from the API', () => {
    expect(books.txns[1]).toEqual({
      id: 'TRX-7A61B9E2', key: 'maple-2', apiId: 2, source: 'maple', day: '2026-12-09', at: 'Dec 9, 2026, 08:47 AM', customer: 'Amina N.', ref: 'LRN-045772',
      kind: 'Learner', type: 'Learner Plan', provider: 'Paystack', amount: 50_000, status: 'Successful', refunded: 0, settlement: 'Settled', currency: 'UGX',
      avatar: 'http://api.test/api/v1/site/assets/payers/trx-7a61b9e2.png',
    });
    expect(books.txns[2]).toMatchObject({ ref: 'Manual', settlement: '—', manual: true });
    expect(books.txns[3]).toMatchObject({ source: 'school', customer: 'Parent – Grace N.', day: '2026-10-13' });
    expect(books.txns[0].avatar).toBeUndefined();
  });

  it('shows a refund waiting for a second admin on its payment', () => {
    const waiting = transactionsBooks(
      {
        ...TRANSACTIONS_API,
        transactions: [
          { ...TRANSACTIONS_API.transactions[0], pending_refund: { id: 7, amount_ugx: 20_000, reason: 'Duplicate charge', requested_by: 'Sarah K.', requested_at: '2026-12-09T09:00:00Z' } },
        ],
      },
      'http://api.test',
    );
    expect(waiting.txns[0].awaiting).toEqual({ id: 7, amount: 20_000, reason: 'Duplicate charge', by: 'Sarah K.' });
    expect(books.txns[0].awaiting).toBeUndefined();
  });

  it('exports the payments as CSV', () => {
    expect(transactionsCsv(books.txns.slice(0, 2)).split('\n')).toEqual([
      'Date & Time,Transaction ID,Customer,Reference,Type,Provider,Amount (UGX),Refunded (UGX),Status,Settlement',
      '"Dec 9, 2026, 09:14 AM",TRX-9F72D3A1,Green Valley School,SCH-00184,Subscription,Stripe,1200000,0,Successful,Settled',
      '"Dec 9, 2026, 08:47 AM",TRX-7A61B9E2,Amina N.,LRN-045772,Learner Plan,Paystack,50000,0,Successful,Settled',
    ]);
  });
});
