import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/save-text', () => ({ shareText: jest.fn() }));

// eslint-disable-next-line import/first -- load screen after mocks
import type { ApiBillingHub } from './billingApi';
// eslint-disable-next-line import/first -- load screen after mocks
import { LiveLearnerBillingScreen } from './LearnerBillingScreen';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const INITIAL_HUB: ApiBillingHub = {
  learner: 'Daniel',
  today: '14 Dec 2026',
  sandbox: true,
  current: { plan: 'pro', cycle: 'monthly', renews: '15 Jan 2027', auto_renew: true },
  pending: null,
  plans: [
    {
      id: 'basic',
      name: 'Basic',
      title: 'Maple Basic',
      monthly: 60000,
      blurb: 'Recorded lessons, past papers and digital library.',
      long: 'Recorded lessons, past papers and digital library.',
      popular: false,
      features: [{ label: 'Recorded lessons', on: true }],
    },
    {
      id: 'pro',
      name: 'Pro Study Pass',
      title: 'Maple Pro Study Pass',
      monthly: 90000,
      blurb: 'Live classes, assignments and step-by-step past paper solutions.',
      long: 'Live classes and assignments.',
      popular: true,
      features: [{ label: 'Live classes', on: true }],
    },
    {
      id: 'premium',
      name: 'Premium + Tutoring',
      title: 'Maple Premium + Tutoring',
      monthly: 150000,
      blurb: 'Everything in Pro, plus a private tutor.',
      long: 'Everything in Pro, plus a private tutor.',
      popular: false,
      features: [{ label: 'Private tutor', on: true }],
    },
  ],
  included: ['All core subjects', 'Live classes'],
  credits: {
    balance: 15,
    used_this_month: 10,
    packs: [
      { credits: 5, price: 25000 },
      { credits: 10, price: 45000 },
      { credits: 20, price: 80000 },
    ],
    auto: { on: false, below: 3, add: 10 },
  },
  methods: [
    { id: 'visa', kind: 'card', label: 'Visa ending 4242', sub: 'Expires 08/2028', primary: true },
    { id: 'mtn', kind: 'mtn', label: 'MTN Mobile Money', sub: '+256 772 123 456', primary: false },
  ],
  purchases: [
    { id: 'r-1042', title: 'Pro Study Pass (Monthly)', category: 'pass', amount: 90000, date: '15 Oct 2026', method: 'Visa ending 4242', icon_key: 'buy-pass' },
  ],
  spend_bars: [
    { label: 'Sep', pass: 90000, credits: 25000 },
    { label: 'Oct', pass: 90000, credits: 45000 },
  ],
  referral: { reward: 10000, code: 'DANIEL-10K' },
};

const clients: QueryClient[] = [];

afterEach(() => {
  mockFetch.mockReset();
  for (const qc of clients) qc.clear();
  clients.length = 0;
});

function renderWithProviders(ui: ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  clients.push(qc);
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>
        {ui}
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveLearnerBillingScreen', () => {
  it('loads from the Go API and completes a sandbox credit pack purchase with Idempotency-Key', async () => {
    const afterPurchase: ApiBillingHub = {
      ...INITIAL_HUB,
      credits: { ...INITIAL_HUB.credits, balance: 25 },
      purchases: [
        { id: 'r-NEW1', title: '10 Tutoring Credits', category: 'credits', amount: 45000, date: '14 Dec 2026', method: 'Visa ending 4242', icon_key: 'buy-credits' },
        ...INITIAL_HUB.purchases,
      ],
    };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/learner/billing/') && req.method === 'GET') {
        return jsonResponse(INITIAL_HUB, 200);
      }
      if (req.url.endsWith('/api/v1/learner/billing/payments/') && req.method === 'POST') {
        expect(req.headers.get('Idempotency-Key')).toBeTruthy();
        return jsonResponse({ receipt: afterPurchase.purchases[0], hub: afterPurchase }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderWithProviders(<LiveLearnerBillingScreen />);

    expect((await screen.findAllByText('15 credits')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Pro Study Pass').length).toBeGreaterThanOrEqual(1);

    // Open payment dialog for the selected 10-credit pack (UGX 45,000)
    await fireEvent.press(screen.getByText('Top Up UGX 45,000'));
    expect(await screen.findByText('Confirm Payment')).toBeTruthy();
    expect(screen.getByText(/Sandbox payment: no real money is charged/i)).toBeTruthy();

    await fireEvent.press(screen.getByText(/Pay UGX 45,000/));
    expect((await screen.findAllByText('25 credits')).length).toBeGreaterThanOrEqual(1);
  });
});
