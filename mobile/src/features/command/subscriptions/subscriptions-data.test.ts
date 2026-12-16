import { subscriptionsBooks, subscriptionsCsv } from './subscriptions-data';
import { SUBSCRIPTIONS_API } from './subscriptions-sample';

describe('Maple’s subscriptions as the design draws them', () => {
  const books = subscriptionsBooks(SUBSCRIPTIONS_API, 'http://api.test');

  it('draws the tiles with their changes on last month', () => {
    expect(books.stats.map((s) => [s.label, s.value, s.delta ?? '', s.caption ?? ''])).toEqual([
      ['Total Active Subscriptions', '4,892', '6.8%', ''],
      ['Monthly Recurring Revenue (MRR)', 'UGX 468,750,000', '8.4%', ''],
      ['Annual Recurring Revenue (ARR)', 'UGX 5,625,000,000', '8.9%', ''],
      ['Renewals Due (Next 30 Days)', '327', '', ''],
      ['Payment Failures', '46', '', '(0.9%)'],
      ['Cancellations (This Month)', '21', '', '(0.4%)'],
    ]);
    expect(books.totals).toEqual({ active: 4892, mrr: 468_750_000, schools: 1898, learners: 2994, renewals: 327, failed: 46, cancelled: 21, trialsEnding: 58 });
  });

  it('turns plans and subscriptions into the design’s rows, pictures from the API', () => {
    expect(books.plans[0]).toEqual({ id: 'enterprise', name: 'Maple Enterprise', type: 'School', price: 1_350_000, limit: 'Up to 2,000 learners', subscribers: 118 });
    expect(books.subs[1]).toEqual({
      id: '2', ref: 'LRN-045772', subscriber: 'Amina N.', kind: 'Learner', plan: 'pro', billing: 'Monthly', start: '2026-11-15', nextRenewal: '2026-12-15',
      status: 'Active', failedAttempts: 0, avatar: 'http://api.test/api/v1/site/assets/subscribers/lrn-045772.png',
    });
    expect(books.subs[4]).toMatchObject({ status: 'Cancelled', endsOn: '2026-12-28', cancelReason: 'Finished exam revision' });
    expect(books.subs[0].avatar).toBeUndefined();
  });

  it('draws the trend in millions by month, the revenue and the activity at Kampala times', () => {
    expect(books.trend).toEqual({ labels: ['Nov', 'Dec'], mrr: [450, 468.8], arr: [414, 430] });
    expect(books.revenue['This Month'].upgrades).toBe(24_000_000);
    expect(books.revenue['Year to Date'].base).toBe(4_312_400_000);
    expect(books.activity).toEqual([
      { text: 'Green Valley School upgraded to Premium', when: '10:24 AM', icon: 'arrowUp' },
      { text: 'New learner subscription: Amina N. (Pro)', when: '9:12 AM', icon: 'userPlus' },
      { text: 'Subscription cancelled: Brian O.', when: 'Yesterday', icon: 'close' },
      { text: 'Renewal reminder sent: Amina N.', when: 'Dec 1', icon: 'sync' },
    ]);
    expect(books.TODAY).toBe('2026-12-09');
  });

  it('exports the subscriptions as CSV with each plan’s name and the cycle’s amount', () => {
    const csv = subscriptionsCsv(books.subs, books.plans).split('\n');
    expect(csv[0]).toBe('Reference,Subscriber,Type,Plan,Billing,Start,Next Renewal,Status,Failed Attempts,Amount (UGX)');
    expect(csv[1]).toBe('SCH-00184,Green Valley School,School,Maple Enterprise,Annual,2026-02-28,2027-02-28,Active,0,16200000');
    expect(csv[3]).toBe('SCH-00157,Lakeview International,School,Maple Launch,Annual,2026-03-26,2026-12-23,Trial,0,0');
  });
});
