import { type ApiTaxPage, taxBooks, taxDocumentCsv, taxReportCsv, taxTxnDocumentCsv } from './tax-data';

const SAMPLE_API: ApiTaxPage = {
  today: '2026-10-26',
  tax_txns: [
    {
      n: 1,
      id: 'TXN-20261026-001',
      date: '2026-10-26',
      invoice: 'INV-20261026-001',
      customer: 'Green Valley Academy',
      kind: 'Institution',
      type: 'Invoice',
      taxable: 12_500_000,
      tax_type: 'VAT',
      method: 'Bank Transfer',
      notes: 'Monthly subscription - 500 students',
      efris: 'Submitted',
      efris_receipt: 'EFRIS-20261026-7781',
    },
    {
      n: 9,
      id: 'TXN-20261022-009',
      date: '2026-10-22',
      invoice: 'INV-20261022-009',
      customer: 'Sunrise Schools',
      kind: 'Institution',
      type: 'Withholding',
      taxable: 7_500_000,
      tax_type: 'WHT',
      method: 'Bank Transfer',
      notes: 'Monthly subscription',
      efris: 'Failed',
      efris_receipt: null,
    },
  ],
  filings: [
    { id: 'vat-oct', title: 'VAT Return (Oct 2026)', due: '2026-11-15', done: false },
    { id: 'efris-oct', title: 'eFRIS Submission (Oct 2026)', due: '2026-10-20', done: true, filed_on: 'Oct 20, 2026' },
  ],
  tax_trend: { labels: ['May', 'Jun'], vat: [96, 138], wht: [36, 44], other: [28, 34] },
  october_tax: { vat: 368_400_000, wht: 28_400_000, dst: 8_200_000, other: 7_600_000 },
  deltas: { total_pct: 28, vat_pct: 32, wht_pct: 12, pending_pct: 50 },
  exemptions: [{ item: 'School tuition', rule: 'Exempt — VAT Act' }],
  tax_audit: ['Oct 26, 2026 14:32 • eFRIS sync completed (248 receipts)'],
  tax_tabs: ['Transactions', 'Tax Filings', 'eFRIS', 'Withholding Tax', 'Exemptions & Zero-Rated', 'Compliance Documents', 'Audit Trail'],
  ranges: ['Oct 1 – Oct 31, 2026'],
};

describe('taxBooks', () => {
  it('maps the Go API response onto TaxDesk data and exports CSVs', () => {
    const { billing, ranges } = taxBooks(SAMPLE_API);
    expect(billing.taxTxns).toHaveLength(2);
    expect(billing.taxStats[0].value).toBe('UGX 412.6M');
    expect(billing.taxStats[3].value).toBe('1');
    expect(ranges).toEqual(['Oct 1 – Oct 31, 2026']);

    expect(taxReportCsv(billing)).toContain('TXN-20261026-001');
    expect(taxDocumentCsv('URA TIN Certificate.pdf', billing)).toContain('URA TIN Certificate.pdf');
    expect(taxTxnDocumentCsv(billing.taxTxns[0], 'Tax Invoice INV-20261026-001.pdf')).toContain('EFRIS-20261026-7781');
  });
});
