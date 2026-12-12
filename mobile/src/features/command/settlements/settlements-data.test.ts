import { reconStatus } from '@/features/command/logic/payments';
import * as sample from '@/mock/command-center/pf-payments';

import { type ApiSettlements, settlementsBooks } from './settlements-data';

const api: ApiSettlements = {
  as_of: '2026-12-12',
  bank_accounts: ['Operating account (1000)', 'Segregated wallet account (1005)'],
  batches: [
    { reference: 'MM-20261211-001', provider: 'Mobile Money', account: 'operating', day: '2026-12-11', transactions: 3, gross: 300_000, fees: 9_000, refunds: 1_000, expected: 290_000, deposit: null, matched_at: null, resolved: false, note: '', escalated: false },
    { reference: 'CD-20261210-001', provider: 'Card', account: 'operating', day: '2026-12-10', transactions: 2, gross: 100_000, fees: 3_000, refunds: 0, expected: 97_000, deposit: 96_000, matched_at: '2026-12-11T08:00:00Z', resolved: false, note: '', escalated: false },
    { reference: 'MM-20261210-001', provider: 'Mobile Money', account: 'operating', day: '2026-12-10', transactions: 1, gross: 50_000, fees: 1_500, refunds: 0, expected: 48_500, deposit: 48_500, matched_at: '2026-12-11T08:00:00Z', resolved: false, note: '', escalated: false },
  ],
};

describe('settlementsBooks', () => {
  const d = settlementsBooks(api);

  it('lists each batch the way the page does', () => {
    expect(d.batches.map((b) => [b.id, b.provider, b.period, b.transactions, b.deposit])).toEqual([
      ['MM-20261211-001', 'Mobile Money', 'Dec 11', 3, null],
      ['CD-20261210-001', 'Card', 'Dec 10', 2, 96_000],
      ['MM-20261210-001', 'Mobile Money', 'Dec 10', 1, 48_500],
    ]);
    expect(d.batches.map(reconStatus)).toEqual(['Pending Match', 'Difference', 'Reconciled']);
  });

  it('keeps the design\'s tiles and colours', () => {
    expect(d.settlementStats.map(({ value: _v, caption: _c, ...k }) => k)).toEqual(sample.settlementStats.map(({ value: _v, caption: _c, ...k }) => k));
    expect(d.reconParts.map((p) => [p.label, p.color])).toEqual(sample.reconParts.map((p) => [p.label, p.color]));
    expect(d.providerColor['Mobile Money']).toBe(sample.providerColor['Mobile Money']);
  });

  it('totals the batches into the tiles, progress and rings', () => {
    expect(d.settlementTotals).toEqual({ expected: 435_500, deposits: 144_500, reconciled: 144_500, unreconciled: 291_000, batches: 3, exceptions: 2, autoMatched: 2, matchedPct: 66.7 });
    expect(d.settlementStats.map((k) => k.value)).toEqual(['UGX 435,500', 'UGX 144,500', 'UGX 144,500', 'UGX 291,000', 'UGX 13,500', 'UGX 1,000']);
    expect(d.settlementStats.map((k) => k.label)).toEqual(sample.settlementStats.map((k) => k.label));
    expect(d.reconParts.map((p) => [p.label, p.value])).toEqual([
      ['Reconciled', 144_500],
      ['Pending Match', 290_000],
      ['Mismatch / Difference', 1_000],
      ['Under Investigation', 0],
    ]);
    expect(d.topDifferences).toEqual([{ label: 'Bank Deposit Shortage', amount: -1_000, icon: 'building' }]);
    expect(d.providerCounts).toEqual([{ label: 'Mobile Money', count: 2 }, { label: 'Card', count: 1 }]);
    expect(d.breakdown.map((b) => [b.label, b.pct])).toEqual([['Mobile Money', 77.7], ['Card', 22.3]]);
    expect(d.bankAccounts).toEqual(api.bank_accounts);
  });

  it('charts each day oldest first, in millions', () => {
    expect(d.flow.labels).toEqual(['Dec 10', 'Dec 11']);
    expect(d.flow.expected).toEqual([0.1455, 0.29]);
    expect(d.flow.deposit).toEqual([0.1445, 0]);
    expect(d.ranges).toEqual(['Up to Dec 12, 2026']);
    expect(d.today).toBe('Dec 12, 2026');
  });

  it('draws an empty page when nothing has been batched yet', () => {
    const empty = settlementsBooks({ ...api, batches: [] });
    expect(empty.settlementTotals.expected).toBe(0);
    expect(empty.flow.labels).toEqual([]);
    expect(empty.breakdown).toEqual([]);
  });
});
