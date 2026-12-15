import { type ApiReceivablesPage, receivablesBooks, receivablesCsv } from './receivables-data';

const SAMPLE: ApiReceivablesPage = {
  today: '2026-10-31',
  receivables: [
    {
      id: 'CON-2026-0143',
      institution: 'Hope Valley Schools',
      plan: 'Enterprise Plus',
      contract_value: 420_000_000,
      invoiced: 140_000_000,
      paid: 44_000_000,
      oldest_due: '2026-07-20',
    },
    {
      id: 'CON-2026-0091',
      institution: 'Unity Schools Network',
      plan: 'School Standard',
      contract_value: 180_000_000,
      invoiced: 90_000_000,
      paid: 72_000_000,
      oldest_due: '2026-10-20',
    },
  ],
  commitments: [{ id: 'C1', receivable: 'CON-2026-0143', amount: 96_000_000, due: '2026-11-10' }],
  totals: {
    total: 1_856_400_000,
    current: 1_124_600_000,
    days_31_60: 312_000_000,
    days_61_90: 210_800_000,
    over_90: 209_000_000,
    contracts: 142,
    active_value_ugx: 8_760_000_000,
  },
  trend: {
    labels: ['Jan', 'Feb'],
    balance: [1.42, 1.38],
    collections: [1.22, 1.22],
  },
  activity: [{ text: 'Payment received: UGX 40,000,000 – Unity Schools Network', when: 'Today, 10:24 AM' }],
};

describe('receivablesBooks and receivablesCsv', () => {
  it('maps the Go API response onto the approved ReceivablesBooks shape', () => {
    const books = receivablesBooks(SAMPLE);
    expect(books.TODAY).toBe('2026-10-31');
    expect(books.receivables).toHaveLength(2);
    expect(books.receivables[0].contractValue).toBe(420_000_000);
    expect(books.arTotals.total).toBe(1_856_400_000);
    expect(books.arTotals['> 90 Days']).toBe(209_000_000);
    expect(books.arTotals.contracts).toBe(142);
    expect(books.arStats).toHaveLength(6);
    expect(books.arStats[5].value).toBe('142');
    expect(books.arStats[5].caption).toBe('Value UGX 8.76B');
    expect(books.commitments[0].id).toBe('C1');
    expect(books.arActivity[0].text).toContain('Unity Schools Network');
  });

  it('builds a clean CSV export of institutional receivables', () => {
    const books = receivablesBooks(SAMPLE);
    const csv = receivablesCsv(books.receivables, books.TODAY);
    expect(csv).toContain('Contract,Institution,Plan,Contract Value (UGX),Invoiced (UGX),Paid (UGX),Balance (UGX),Aging');
    expect(csv).toContain('CON-2026-0143');
    expect(csv).toContain('Hope Valley Schools');
    expect(csv).toContain('96000000');
  });
});
