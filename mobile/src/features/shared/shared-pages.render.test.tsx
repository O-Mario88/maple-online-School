import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/report-concern',
  useLocalSearchParams: () => ({ slug: 'fractions-live' }),
}));

// eslint-disable-next-line import/first -- load after mocks
import CheckoutScreen from '@/app/(app)/checkout';
// eslint-disable-next-line import/first -- load after mocks
import ReportConcernScreen from '@/app/(app)/report-concern';
// eslint-disable-next-line import/first -- load after mocks
import { resolveSharedAssets, useSharedClassroom } from './shared-pages-api';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Live Shared Checkout & Report Concern', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('resolves classroom asset URLs recursively', () => {
    expect(resolveSharedAssets({ photo: '/api/v1/site/assets/classroom/t1.png' }, 'http://api/')).toEqual({
      photo: { uri: 'http://api/api/v1/site/assets/classroom/t1.png' },
    });
  });

  it('loads checkout config from Go API and submits mobile money payment', async () => {
    const cfg = {
      item: 'P7 Mathematics Revision Bootcamp',
      seller: 'Ms. Sarah Kimani',
      price_ugx: 30000,
      wallet_ugx: 10000,
      methods: ['MTN MoMo', 'Airtel Money', 'Card'],
      guarantee: 'Protected payment.',
      orders: [],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(cfg), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 1, receipt_ref: 'MPL-CHK-99', status: 'completed' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(cfg), { status: 200 }));

    await wrap(<CheckoutScreen />);

    const phoneInput = await screen.findByPlaceholderText('07XX XXX XXX');
    await fireEvent.changeText(phoneInput, '0772123456');
    const payBtn = await screen.findByText(/Pay UGX 20,000/i);
    await fireEvent.press(payBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).url.endsWith('/api/v1/shared/checkout/pay/'))).toBe(true);
    });
  });

  it('loads concern categories from Go API and submits safeguarding report', async () => {
    const cfg = {
      kinds: ['Child safety', 'Harassment'],
      promise: 'Reviewed within 2 hours.',
      helpline: 'Call 116 (free).',
      reports: [],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(cfg), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 4, kind: 'Child safety', status: 'received' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(cfg), { status: 200 }));

    await wrap(<ReportConcernScreen />);

    const chip = await screen.findByText('Child safety');
    await fireEvent.press(chip);
    const sendBtn = await screen.findByText('Send report');
    await fireEvent.press(sendBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).url.endsWith('/api/v1/shared/concerns/'))).toBe(true);
    });
  });
  it('reads the live classroom with the learner\'s sign-in, because the API only answers signed-in people', async () => {
    const room = { slug: 'p7-maths-revision-bootcamp', room: { title: 'P7 Maths' }, live_messages: [] };
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(room), { status: 200 }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const { result } = await renderHook(() => useSharedClassroom('p7-maths-revision-bootcamp'), {
      wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [request] = mockFetch.mock.calls[0] as [Request];
    expect(request.url).toBe('http://test-api/api/v1/shared/classroom/p7-maths-revision-bootcamp/');
  });
});
