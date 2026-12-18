import type { components } from '@/lib/api/schema';
import { invoicePage } from '@/mock/public';

import { checkoutFromLink, checkoutFromSample } from './pay-data';

type Api = components['schemas']['PayLink'];

const BASE = 'http://api.test';

const link = (over: Partial<Api> = {}): Api => ({
  school: 'Kampala Hill School',
  learner: 'Grace N.',
  learner_photo: '/api/v1/site/assets/people/grace.png',
  level: 'S3',
  guardian: 'Mary N.',
  academic_year: '2026',
  invoice: 'INV-000003',
  term: 'Term 3',
  currency: 'UGX',
  total_minor: 570_000,
  paid_minor: 200_000,
  credited_minor: 70_000,
  balance_minor: 300_000,
  status: 'partially_paid',
  due_date: '2026-12-01',
  lines: [
    { description: 'Tuition', amount_minor: 500_000 },
    { description: 'Lunch', amount_minor: 70_000 },
  ],
  methods: ['mtn_momo', 'airtel_money', 'card'],
  expires_at: '2026-12-22T16:30:00Z',
  ...over,
});

describe('a payment link from the API', () => {
  it('shows the invoice the school sent: its fees, what was paid or waived, and what is still owed', () => {
    const v = checkoutFromLink(link(), BASE);
    expect(v.invoice).toBe('INV-000003');
    expect(v.currency).toBe('UGX');
    expect(v.items.map((i) => [i.title, i.amount])).toEqual([
      ['Tuition', 500_000],
      ['Lunch', 70_000],
    ]);
    expect([v.total, v.paid, v.due]).toEqual([570_000, 270_000, 300_000]);
    expect(v.validUntil).toBe('Tue, 22 Dec 2026 · 7:30 PM');
    expect(v.paidInFull).toBe(false);
  });

  it('names the learner as the design does: photo, level and school, guardian, academic year and invoice', () => {
    const v = checkoutFromLink(link(), BASE);
    expect(v.child.name).toBe('Grace N.');
    expect(v.child.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/people/grace.png` });
    expect(v.child.line).toBe('S3  •  Kampala Hill School');
    expect(v.child.facts.map((f) => f.text)).toEqual(['Kampala Hill School', 'Parent/Guardian: Mary N.', 'Academic Year: 2026', 'Invoice: INV-000003']);
    const bare = checkoutFromLink(link({ learner_photo: null, level: '', guardian: '', academic_year: '' }), BASE);
    expect(bare.child.photo).toBeNull();
    expect(bare.child.line).toBe('Kampala Hill School');
    expect(bare.child.facts.map((f) => f.text)).toEqual(['Kampala Hill School', 'Invoice: INV-000003']);
  });

  it("gives each fee its design's icon: a book for tuition and school fees, a note for the rest", () => {
    const v = checkoutFromLink(link({ lines: [{ description: 'Tuition Fee', amount_minor: 1 }, { description: 'ICT Fee', amount_minor: 1 }] }), BASE);
    expect(v.items.map((i) => i.icon)).toEqual(['book', 'notes']);
  });

  it("makes the design's three promises that hold for Maple", () => {
    expect(checkoutFromLink(link(), BASE).promises.map((p) => p.title)).toEqual(['Secure & Encrypted', 'Instant Receipt', 'Real-time Update']);
  });

  it('offers only the methods Maple collects, with their logos from the site pictures, and no WhatsApp help', () => {
    const v = checkoutFromLink(link(), BASE);
    expect(v.offered.map((o) => o.method)).toEqual(['mtn', 'airtel', 'card']);
    expect(v.offered[0].logo).toEqual({ uri: `${BASE}/api/v1/site/assets/pay/mtn_momo.jpg` });
    expect(v.offered[2].logo).toEqual({ uri: `${BASE}/api/v1/site/assets/pay/card.jpg` });
    expect(checkoutFromLink(link({ methods: ['card'] }), BASE).offered.map((o) => o.method)).toEqual(['card']);
    expect(v.help).toBe(false);
    expect(v.promises.map((p) => p.title)).not.toContain('Need Help?');
  });

  it('knows a paid invoice owes nothing', () => {
    const v = checkoutFromLink(link({ paid_minor: 500_000, balance_minor: 0, status: 'paid' }), BASE);
    expect(v.paidInFull).toBe(true);
    expect(v.due).toBe(0);
  });
});

describe('the sample payment link', () => {
  it('keeps the sample: its photo, guardian, year, every method and the help line', () => {
    const v = checkoutFromSample(invoicePage);
    expect(v.child.photo).toBe(invoicePage.child.photo);
    expect(v.child.facts.map((f) => f.text)).toContain(`Parent/Guardian: ${invoicePage.child.guardian}`);
    expect(v.total).toBe(invoicePage.items.reduce((s, i) => s + i.ugx, 0));
    expect(v.paid).toBe(invoicePage.paidUGX);
    expect(v.due).toBe(v.total - invoicePage.paidUGX);
    expect(v.offered.map((o) => o.method)).toEqual(['mtn', 'airtel', 'mpesa', 'card', 'applePay', 'googlePay', 'qr']);
    expect(v.help).toBe(true);
  });
});
