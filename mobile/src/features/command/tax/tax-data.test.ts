import { type TaxObligation, obligationTitle, type TaxPage, taxBooks } from './tax-data';

const obligation = (id: number, kind: TaxObligation['obligation_type'], period: string, status: TaxObligation['status'], due: string, filed: string | null = null): TaxObligation => ({
  id,
  obligation_type: kind,
  period,
  statutory_due: due,
  effective_due: due,
  alert_start: '2026-10-15',
  days_remaining: 10,
  roles: ['ACCOUNTANT'],
  liability_ugx: 368_400_000,
  filed_amount_ugx: null,
  nil_return: false,
  filing_reference: '',
  receipt_sha256: '',
  filed_at: filed,
  ura_prn: '',
  amount_paid_ugx: 0,
  paid_at: null,
  completed_by: null,
  verified_by: null,
  verified_at: null,
  status,
});

const figures = (vat: number, wht: number, dst = 0, other = 0) => ({ vat, wht, dst, other, total: vat + wht + dst + other });

const page: TaxPage = {
  today: '2026-10-31',
  month: '2026-10',
  months: ['2026-12', '2026-11', '2026-10', '2026-09'],
  registration: { tin: '1000123456', effective_from: '2026-05-01', recorded_by: 'Mary N.', recorded_at: '2026-04-20T09:00:00Z', verified: true, verified_by: 'Edwin O.', verified_at: '2026-04-21T09:00:00Z' },
  totals: figures(368_400_000, 28_400_000, 8_200_000, 7_600_000),
  previous: figures(279_000_000, 25_300_000, 9_000_000, 7_000_000),
  trend: ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map((month, i) => ({ month, ...figures((96 + i * 50) * 1e6, 36e6, 0, 28e6) })),
  transactions: [
    { reference: 'TXN-20261026-001', invoice: 'INV-20261026-001', date: '2026-10-26', customer: 'Green Valley Academy', kind: 'Institution', type: 'Invoice', tax_type: 'VAT', taxable: 12_500_000, tax: 2_250_000, total: 14_750_000, method: 'Bank Transfer', notes: 'Term 3', status: 'Submitted', efris_receipt: 'SANDBOX-20261026-001', efris_error: '' },
    { reference: 'WHT-20261022-009', invoice: '', date: '2026-10-22', customer: 'Sunrise Schools', kind: 'Institution', type: 'Withholding', tax_type: 'WHT', taxable: 7_500_000, tax: 450_000, total: 7_050_000, method: 'Withheld at payout', notes: '', status: 'Pending', efris_receipt: null, efris_error: '' },
  ],
  efris: { connected: true, waiting: 0, last_sync: '2026-10-26T11:32:00Z' },
  obligations: [obligation(7, 'VAT_MONTHLY', '2026-10', 'PENDING', '2026-11-15'), obligation(3, 'WHT_MONTHLY', '2026-09', 'COMPLETED_VERIFIED', '2026-10-15', '2026-10-14T07:00:00Z')],
  pending_filings: 1,
  compliant: true,
  exemptions: [{ item: 'Printed educational books', rule: 'Zero-rated' }],
  documents: [{ id: 'vat-registration', name: 'VAT Registration Certificate.pdf' }],
  audit: [{ at: '2026-10-26T11:32:00Z', by: 'Mary N.', line: 'synced October 2026 with eFRIS: 248 accepted, 0 failed' }],
};

describe('the Tax page on the Go API', () => {
  const books = taxBooks(page);

  it('draws the month’s tax as the design’s cards, against the month before', () => {
    const [total, vat, wht, pending] = books.billing.taxStats;
    expect(total).toMatchObject({ label: 'Total Tax Collected', value: 'UGX 412.6M', delta: '29%', down: false });
    expect(vat).toMatchObject({ label: 'VAT (18%)', value: 'UGX 368.4M', delta: '32%' });
    expect(wht).toMatchObject({ label: 'Withholding Tax', value: 'UGX 28.4M', delta: '12%' });
    expect(pending).toMatchObject({ label: 'Pending Filings', value: '1' });
  });

  it('charts six months in millions and the month’s breakdown in shillings', () => {
    expect(books.billing.taxTrend.labels).toEqual(['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    expect(books.billing.taxTrend.vat).toEqual([96, 146, 196, 246, 296, 346]);
    expect(books.billing.taxTrend.other).toEqual([28, 28, 28, 28, 28, 28]);
    expect(books.billing.octoberTax).toEqual({ VAT: 368_400_000, WHT: 28_400_000, DST: 8_200_000, Other: 7_600_000 });
    expect(books.monthLabel).toBe('Oct 2026');
  });

  it('lists each sale with the tax the books hold and its eFRIS receipt', () => {
    expect(books.billing.taxTxns[0]).toMatchObject({ n: 1, id: 'TXN-20261026-001', tax: 2_250_000, taxType: 'VAT', efris: 'Submitted', efrisReceipt: 'SANDBOX-20261026-001', kind: 'Institution' });
    expect(books.billing.taxTxns[1]).toMatchObject({ id: 'WHT-20261022-009', taxType: 'WHT', invoice: '—', efrisReceipt: undefined });
  });

  it('puts the obligations on the filing calendar, done once verified', () => {
    expect(books.billing.filings).toEqual([
      { id: '7', title: 'VAT Return (Oct 2026)', due: '2026-11-15', done: false, filedOn: undefined },
      { id: '3', title: 'Withholding Tax (Sep 2026)', due: '2026-10-15', done: true, filedOn: 'Oct 14, 2026' },
    ]);
  });

  it('offers the months the API has, and reads the audit trail in East Africa Time', () => {
    expect(books.ranges[0]).toBe('Dec 1, 2026 – Dec 31, 2026');
    expect(books.range).toBe('Oct 1, 2026 – Oct 31, 2026');
    expect(books.billing.taxAudit).toEqual(['Oct 26, 2026 14:32 • Mary N. synced October 2026 with eFRIS: 248 accepted, 0 failed']);
    expect(books.lastSync).toBe('Oct 26, 2026');
  });

  it('names a return by its tax and period', () => {
    expect(obligationTitle('CIT_FINAL_ANNUAL', 'FY2025-26')).toBe('Annual Income Tax Return (FY2025-26)');
  });
});
