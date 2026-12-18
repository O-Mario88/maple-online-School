import { type ApiRecognitionPage, recognitionBooks, recognitionCsv } from './recognition-data';

const SAMPLE: ApiRecognitionPage = {
  today: '2026-10-31',
  items: [
    {
      id: 'SUB-2026-0143',
      customer: 'Hope Valley Schools',
      ref: 'SCH-00184',
      type: 'Subscription',
      total: 420_000_000,
      cash: 420_000_000,
      method: 'straight',
      start: '2026-05-01',
      periods: 12,
    },
    {
      id: 'MKT-2026-0048',
      customer: 'Tutor: Mary T.',
      ref: 'TUT-00873',
      type: 'Marketplace Commission',
      total: 1_200_000,
      cash: 1_200_000,
      method: 'delivery',
      start: '2026-10-12',
      periods: 1,
      delivered: true,
      photo_url: '/api/v1/site/assets/faces/nakato.png',
    },
  ],
  rules: {
    subscriptions: 'Straight-line over contract',
    courses: 'Over access period',
    commissions: 'At service delivery',
  },
  totals: {
    cash: 5_918_700_000,
    earned: 4_386_750_000,
    deferred: 1_475_650_000,
    month: 482_600_000,
    adjustments: 56_300_000,
    records: 2864,
  },
  position: {
    opening: 1_320_400_000,
    prepayments: 2_186_000_000,
    recognized: 1_982_750_000,
    cancellations: 48_000_000,
  },
  trend: {
    labels: ['Sep', 'Oct'],
    cash: [500, 560],
    earned: [450, 480],
    deferred: [115, 120],
  },
  upcoming: [{ date: 'Nov 1, 2026', amount: 482_600_000 }],
  last_year: { cash: 5_000_000_000, earned: 4_000_000_000 },
};

describe('recognitionBooks and recognitionCsv', () => {
  it('maps the Go API response onto the approved RecognitionBooks shape', () => {
    const books = recognitionBooks(SAMPLE, 'http://api.test');
    expect(books.TODAY).toBe('2026-10-31');
    expect(books.recItems).toHaveLength(2);
    expect(books.recItems[1].avatar).toBe('http://api.test/api/v1/site/assets/faces/nakato.png');
    expect(books.recTotals.records).toBe(2864);
    expect(books.recStats).toHaveLength(5);
    expect(books.recStats[0].value).toBe('UGX 5,918,700,000');
    expect(books.position.opening).toBe(1_320_400_000);
    expect(books.upcoming[0].date).toBe('Nov 1, 2026');
    expect(books.policy).toHaveLength(5);
  });

  it("shows the YTD tiles' change on last year's figures", () => {
    const books = recognitionBooks(SAMPLE, 'http://localhost:8080');
    expect(books.recStats[0]).toMatchObject({ delta: '18.4%' });
    expect(books.recStats[1]).toMatchObject({ delta: '9.7%' });
    const none = recognitionBooks({ ...SAMPLE, last_year: { cash: 0, earned: 0 } }, 'http://localhost:8080');
    expect(none.recStats[0].delta).toBeUndefined();
    expect(none.recStats[1].delta).toBeUndefined();
  });

  it('builds a clean CSV export of recognition schedules', () => {
    const books = recognitionBooks(SAMPLE, '');
    const csv = recognitionCsv(books.recItems, books.TODAY);
    expect(csv).toContain('ID,Customer,Reference,Type,Total (UGX),Cash (UGX),Method,Earned (UGX),Deferred (UGX),Status');
    expect(csv).toContain('SUB-2026-0143');
    expect(csv).toContain('Hope Valley Schools');
    expect(csv).toContain('210000000');
  });
});
