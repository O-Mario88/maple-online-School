import type { components } from '@/lib/api/schema';
import { invoicePage } from '@/mock/public';

import { checkoutFromLink, checkoutFromSample } from './pay-data';

type Api = components['schemas']['PayLink'];

const BASE = 'http://api.test';

const link = (over: Partial<Api> = {}): Api => ({
  school: 'Kampala Hill School',
  learner: 'Grace N.',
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

  it("names the learner and school without a photo, guardian or year nothing stores", () => {
    const v = checkoutFromLink(link(), BASE);
    expect(v.child.name).toBe('Grace N.');
    expect(v.child.photo).toBeNull();
    expect(v.child.line).toBe('Kampala Hill School');
    expect(v.child.facts.map((f) => f.text)).toEqual(['Kampala Hill School', 'Term 3', 'Invoice: INV-000003', 'Due 1 Dec 2026']);
    expect(checkoutFromLink(link({ term: '', due_date: null }), BASE).child.facts.map((f) => f.text)).toEqual(['Kampala Hill School', 'Invoice: INV-000003']);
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
    expect(v.due).toBe(v.total);
    expect(v.offered.map((o) => o.method)).toEqual(['mtn', 'airtel', 'mpesa', 'card', 'applePay', 'googlePay', 'qr']);
    expect(v.help).toBe(true);
  });
});
