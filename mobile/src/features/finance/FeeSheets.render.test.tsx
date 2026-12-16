/**
 * Audit PV-001's last acceptance line: a second identical payment within 2 minutes needs explicit
 * confirmation. The API answers 409 possible_duplicate; the "Record a payment" sheet asks before
 * recording again, and "Record again" resends under a new Idempotency-Key with confirm_duplicate.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { Invoice } from '@/lib/finance/fees';

const mockPost = jest.fn();
const mockToast = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { POST: (...args: unknown[]) => mockPost(...args), GET: jest.fn() }, API_URL: '' }));
jest.mock('@/lib/toast', () => ({ toast: (...args: unknown[]) => mockToast(...args) }));

// eslint-disable-next-line import/first -- the sheet must load after the mocks above
import { RecordPaymentSheet } from './FeeSheets';

const INVOICE = {
  id: 15, school: 1, number: 'INV-000015', student_name: 'Ruth Adong', status: 'issued', balance_minor: 475000, currency: 'UGX',
} as Invoice;

const DUPLICATE = {
  data: undefined,
  error: {
    code: 'possible_duplicate',
    detail: 'UGX 1,000 was recorded for this invoice at 10:42 (RCT-000015).',
    receipt_number: 'RCT-000015',
    recorded_at: '2026-11-09T07:42:00Z',
  },
  response: { status: 409 },
};
const RECORDED = {
  data: { id: 99, amount_minor: 1000, currency: 'UGX', student_name: 'Ruth Adong', receipt_number: 'RCT-000016' },
  error: undefined,
  response: { status: 201 },
};

type PostInit = { params: { header: { 'Idempotency-Key': string } }; body: Record<string, unknown> };
const call = (n: number) => mockPost.mock.calls[n][1] as PostInit;

async function openAndPay(onClose = jest.fn()) {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordPaymentSheet school={{ id: 1, name: 'Kampala Hill School' }} visible onClose={onClose} invoices={[INVOICE]} />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Ruth Adong · UGX 475,000 owed' }));
  await fireEvent.changeText(screen.getByLabelText('Amount (UGX)'), '1,000');
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Record payment' }));
  });
  return onClose;
}

beforeEach(() => {
  mockPost.mockReset();
  mockToast.mockReset();
});

describe('Record a payment: the same amount twice in 2 minutes', () => {
  it('asks before recording again, naming the earlier receipt and time', async () => {
    mockPost.mockResolvedValueOnce(DUPLICATE);
    await openAndPay();
    expect(screen.getByText('UGX 1,000 was recorded for this invoice at 10:42 (RCT-000015). Record it again?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record again' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('"Record again" sends a confirmed payment under a new key, then closes', async () => {
    mockPost.mockResolvedValueOnce(DUPLICATE).mockResolvedValueOnce(RECORDED);
    const onClose = await openAndPay();
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Record again' }));
    });
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(call(0).body.confirm_duplicate).toBeUndefined();
    expect(call(1).body).toMatchObject({ invoice: 15, amount_minor: 1000, method: 'cash', confirm_duplicate: true });
    expect(call(1).params.header['Idempotency-Key']).not.toBe(call(0).params.header['Idempotency-Key']);
    expect(mockToast).toHaveBeenCalledWith('Recorded UGX 1,000 for Ruth Adong. Receipt RCT-000016.');
    expect(onClose).toHaveBeenCalled();
  });

  it('"Cancel" records nothing more and puts the form back', async () => {
    mockPost.mockResolvedValueOnce(DUPLICATE);
    await openAndPay();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/Record it again\?/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});
