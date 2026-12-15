import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();
const mockSaveCsv = jest.fn<Promise<void>, [string, string]>(() => Promise.resolve());

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Grace Nankya', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 1 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSaveCsv(name, csv) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/tax',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveTax } from './LiveTax';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiTaxPage } from './tax-data';

const INITIAL_PAGE: ApiTaxPage = {
  today: '2026-10-26',
  tax_txns: [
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
  ],
  tax_trend: { labels: ['May', 'Jun'], vat: [96, 138], wht: [36, 44], other: [28, 34] },
  october_tax: { vat: 368_400_000, wht: 28_400_000, dst: 8_200_000, other: 7_600_000 },
  deltas: { total_pct: 28, vat_pct: 32, wht_pct: 12, pending_pct: 50 },
  exemptions: [{ item: 'School tuition', rule: 'Exempt — VAT Act' }],
  tax_audit: ['Oct 26, 2026 14:32 • eFRIS sync completed (248 receipts)'],
  tax_tabs: ['Transactions', 'Tax Filings', 'eFRIS', 'Withholding Tax', 'Exemptions & Zero-Rated', 'Compliance Documents', 'Audit Trail'],
  ranges: ['Oct 1 – Oct 31, 2026'],
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

async function renderDesk(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveTax', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSaveCsv.mockClear();
  });

  it('renders TaxDesk from the Go API, resends to eFRIS, files a return and exports CSV', async () => {
    const submittedTxn = { ...INITIAL_PAGE.tax_txns[0], efris: 'Submitted' as const, efris_receipt: 'EFRIS-20261022-7801' };
    const afterResend: ApiTaxPage = { ...INITIAL_PAGE, tax_txns: [submittedTxn] };
    const filedReturn = { ...INITIAL_PAGE.filings[0], done: true, filed_on: 'Dec 14, 2026' };
    const afterFile: ApiTaxPage = { ...afterResend, filings: [filedReturn] };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/tax/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/tax/transactions/TXN-20261022-009/efris/') && req.method === 'POST') {
        return jsonResponse({ txn: submittedTxn, page: afterResend }, 200);
      }
      if (req.url.endsWith('/api/v1/command/tax/filings/vat-oct/file/') && req.method === 'POST') {
        return jsonResponse({ filing: filedReturn, page: afterFile }, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveTax />);

    expect(await screen.findByText('Filing Calendar')).toBeTruthy();
    expect(screen.getByText('Sunrise Schools')).toBeTruthy();

    await fireEvent.press(screen.getByText('Resend to eFRIS'));
    expect(await screen.findByText('EFRIS-20261022-7801')).toBeTruthy();

    await fireEvent.press(screen.getByText('Due in 20 days'));
    expect(await screen.findByText('Completed')).toBeTruthy();

    await fireEvent.press(screen.getByText('Export'));
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-tax-compliance-2026-10-26.csv', expect.stringContaining('EFRIS-20261022-7801'));
  });
});
