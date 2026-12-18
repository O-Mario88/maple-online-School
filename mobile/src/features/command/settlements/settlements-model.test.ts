import { type ApiSettlements, checkedSettlements, compact, monthLabel, overview, rowsOf, shownIn, signed, toReview } from './settlements-model';

const batch = (ref: string, provider: string, day: string, gross: number, fees: number, refunds: number, deposit: number | null, extra: Partial<ApiSettlements['batches'][number]> = {}): ApiSettlements['batches'][number] => ({
  reference: ref,
  provider,
  account: 'operating',
  bank_account: '1000 · Operating',
  day,
  transactions: 10,
  gross,
  fees,
  refunds,
  expected: gross - fees - refunds,
  deposit,
  matched_at: deposit === null ? null : '2026-12-13T08:00:00Z',
  resolved: false,
  note: '',
  escalated: false,
  created_at: '2026-12-13T07:00:00Z',
  resolved_at: null,
  escalated_at: null,
  escalation_note: '',
  ...extra,
});

// The mockup's four batches.
const api: ApiSettlements = {
  as_of: '2026-12-13',
  month: '2026-12',
  months: ['2026-12', '2026-11'],
  bank_accounts: [],
  history: [],
  batches: [
    batch('ST-1042', 'MTN MoMo', '2026-12-12', 25_000_000, 500_000, 100_000, 24_150_000),
    batch('ST-1041', 'Airtel Money', '2026-12-12', 6_200_000, 200_000, 0, null),
    batch('ST-1040', 'Flutterwave', '2026-12-11', 15_500_000, 400_000, 100_000, 15_050_000),
    batch('ST-1039', 'Stripe', '2026-12-11', 10_300_000, 300_000, 0, 10_000_000),
  ],
};

describe('the Settlements page', () => {
  const rows = rowsOf(api);

  it('reads each batch as the mockup writes it', () => {
    expect(rows.map((r) => [r.ref, r.dayLabel, r.matched, r.difference, r.status])).toEqual([
      ['ST-1042', '12 Dec', 24_150_000, -250_000, 'Variance'],
      ['ST-1041', '12 Dec', null, null, 'Pending match'],
      ['ST-1040', '11 Dec', 15_050_000, 50_000, 'Variance'],
      ['ST-1039', '11 Dec', 10_000_000, 0, 'Reconciled'],
    ]);
  });

  it('lists the newest batch first, whatever order the API sends', () => {
    expect(rowsOf({ ...api, batches: [...api.batches].reverse() }).map((r) => r.ref)).toEqual(['ST-1042', 'ST-1041', 'ST-1040', 'ST-1039']);
  });

  it('counts a resolved difference as reconciled', () => {
    const [r] = rowsOf({ ...api, batches: [batch('ST-1', 'MTN MoMo', '2026-12-01', 100, 0, 0, 90, { resolved: true })] });
    expect(r?.status).toBe('Reconciled');
  });

  it('adds up the month', () => {
    const o = overview(rows);
    expect([o.expected, o.deposits, o.pending, o.netVariance]).toEqual([55_400_000, 49_200_000, 6_000_000, -200_000]);
    expect(o.counts).toEqual({ reconciled: 1, pending: 1, exceptions: 2, total: 4 });
    expect(o.flow).toEqual({ gross: 57_000_000, fees: 1_400_000, refunds: 200_000, expected: 55_400_000 });
    expect(o.top.map((t) => [t.provider, t.amount])).toEqual([
      ['MTN MoMo', -250_000],
      ['Flutterwave', 50_000],
    ]);
    expect(o.top[0]?.share).toBeCloseTo(250 / 300);
  });

  it('writes figures the way the mockup does', () => {
    expect([compact(120_000_000), compact(109_800_000), compact(10_000_000), compact(-200_000), compact(0)]).toEqual(['UGX 120M', 'UGX 109.8M', 'UGX 10M', '–UGX 200K', 'UGX 0']);
    expect([signed(-250_000), signed(50_000), signed(0)]).toEqual(['–250,000', '+50,000', '0']);
    expect(monthLabel('2026-12')).toBe('December 2026');
  });

  it('shows each tab its batches, searched and filtered', () => {
    const refs = (tab: string, q = '', status = 'All statuses') => shownIn(rows, { tab, provider: 'All providers', query: q, status }).map((r) => r.ref);
    expect(refs('Overview')).toEqual(['ST-1042', 'ST-1041', 'ST-1040', 'ST-1039']);
    expect(refs('Differences & exceptions')).toEqual(['ST-1042', 'ST-1040']);
    expect(refs('Reconciliation')).toEqual(['ST-1042', 'ST-1041', 'ST-1040']);
    expect(refs('Refunds & chargebacks')).toEqual(['ST-1042', 'ST-1040']);
    expect(refs('Bank deposits')).toEqual(['ST-1042', 'ST-1040', 'ST-1039']);
    expect(refs('Overview', 'stripe')).toEqual(['ST-1039']);
    expect(refs('Overview', '', 'Pending match')).toEqual(['ST-1041']);
    expect(shownIn(rows, { tab: 'Overview', provider: 'Flutterwave', query: '', status: 'All statuses' }).map((r) => r.ref)).toEqual(['ST-1040']);
  });

  it('says what resolving a difference posts', () => {
    const [mtn, , fw] = rows;
    expect(toReview(mtn!)).toEqual({ kind: 'Shortfall', amount: 250_000, account: '5010 · Payment Gateway Fees', option: 'Provider deduction' });
    expect(toReview(fw!)).toEqual({ kind: 'Excess', amount: 50_000, account: '2190 · Unidentified Receipts', option: 'Unidentified receipt' });
  });
});

describe('an answer the page can draw', () => {
  test('passes a whole month of batches through unchanged', () => {
    expect(checkedSettlements(api)).toBe(api);
  });

  test('refuses an answer missing its lists, so the page shows its error line instead of crashing', () => {
    for (const bad of [null, {}, { results: [] }, { ...api, batches: undefined }, { ...api, history: 'x' }, { ...api, months: null }, { ...api, bank_accounts: undefined }]) {
      expect(() => checkedSettlements(bad)).toThrow('The settlement batches came back incomplete.');
    }
  });
});
