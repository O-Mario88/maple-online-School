/**
 * A real build of /pay/<token> draws the invoice the school sent from the API in the payment page's design,
 * offers only the methods Maple collects, pays through the API, and shows the receipt the ledger numbered.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PayInvoiceScreen from '@/app/pay/[token]';
import { Brand } from '@/features/public/palette';
import { contrast } from '@/lib/design-system/color';

import type { LinkPay, PayLinkState } from './pay-api';

const TOKEN = 'BegzIqZ8Cw6h6dkmjr9WO7zkCK-MNlBFrVMNVneBt2E';
const retry = jest.fn();
const pay = jest.fn();

const ready: Extract<PayLinkState, { status: 'ready' }> = {
  status: 'ready',
  link: {
    school: 'Kampala Hill School',
    learner: 'Grace N.',
    learner_photo: null,
    level: 'S3',
    guardian: '',
    academic_year: '2026',
    invoice: 'INV-000003',
    term: 'Term 3',
    currency: 'UGX',
    total_minor: 570_000,
    paid_minor: 270_000,
    credited_minor: 0,
    balance_minor: 300_000,
    status: 'partially_paid',
    due_date: '2026-12-01',
    lines: [
      { description: 'Tuition', amount_minor: 500_000 },
      { description: 'Lunch', amount_minor: 70_000 },
    ],
    methods: ['mtn_momo', 'airtel_money', 'card'],
    expires_at: '2026-12-22T16:30:00Z',
  },
};

let mockState: PayLinkState = ready;
let mockPay: LinkPay = { stage: { kind: 'choose' }, pay, error: null };

jest.mock('./pay-api', () => ({ ...jest.requireActual('./pay-api'), usePayLink: () => mockState, useLinkPay: () => mockPay }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => `/pay/${TOKEN}`,
  useLocalSearchParams: () => ({ token: TOKEN }),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <PayInvoiceScreen />
    </SafeAreaProvider>,
  );

describe('a payment link on a real build', () => {
  beforeEach(() => {
    mockState = ready;
    mockPay = { stage: { kind: 'choose' }, pay, error: null };
    pay.mockClear();
    retry.mockClear();
  });

  it('draws the invoice the school sent, and what is still owed', async () => {
    await draw();
    expect(screen.getByText('Grace N.')).toBeTruthy();
    expect(screen.getByText('Tuition')).toBeTruthy();
    expect(screen.getByText('UGX 500,000')).toBeTruthy();
    expect(screen.getByText('UGX 270,000')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Pay UGX 300,000/ })).toBeTruthy();
    expect(screen.queryByText(/Parent\/Guardian/)).toBeNull();
  });

  it("draws how long the link lasts in a red that meets 4.5:1 on the note's tint", async () => {
    await draw();
    for (const words of [screen.getByText('This payment link is valid until'), screen.getByText(/2026 ·/)]) {
      const color = StyleSheet.flatten(words.props.style).color as string;
      expect(contrast(color, Brand.liveSoft)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('offers only the methods Maple collects, and no WhatsApp help', async () => {
    await draw();
    expect(screen.getByRole('radio', { name: 'MTN MoMo' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Airtel Money' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Card' })).toBeTruthy();
    for (const gone of ['M-Pesa', 'Apple Pay', 'Google Pay', 'Scan to pay']) expect(screen.queryByRole('radio', { name: gone })).toBeNull();
    expect(screen.queryByText('Chat on WhatsApp')).toBeNull();
  });

  it('pays the balance through the API with the number given', async () => {
    await draw();
    await fireEvent.changeText(screen.getByLabelText('MTN MoMo phone number'), '0772 123 456');
    await fireEvent.press(screen.getByRole('button', { name: /^Pay UGX 300,000/ }));
    expect(pay).toHaveBeenCalledWith('mtn', '+256772123456');
  });

  it('asks the payer to approve the prompt while the provider confirms', async () => {
    mockPay = { stage: { kind: 'waiting', payer: '+256772123456' }, pay, error: null };
    await draw();
    expect(screen.getByText('Check your phone (+256772123456)')).toBeTruthy();
  });

  it("shows the receipt the ledger numbered, without the sample's stand-in code", async () => {
    mockPay = {
      stage: { kind: 'paid', receipt: { receipt: 'RCT-000014', invoice: 'INV-000003', learner: 'Grace N.', method: 'MTN MoMo', payer: '+256772123456', amount: 300_000, currency: 'UGX', paidAt: '8 Dec 2026, 21:10' } },
      pay,
      error: null,
    };
    await draw();
    expect(screen.getByText('Payment received')).toBeTruthy();
    expect(screen.getByText('RCT-000014')).toBeTruthy();
    expect(screen.queryByText(/Scan to check this receipt/)).toBeNull();
  });

  it('says when the invoice is already paid, and takes nothing more', async () => {
    mockState = { status: 'ready', link: { ...ready.link, paid_minor: 570_000, balance_minor: 0, status: 'paid' } };
    await draw();
    expect(screen.getByText('This invoice is paid')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull();
  });

  it('says when the link has expired or the invoice was cancelled', async () => {
    mockState = { status: 'expired' };
    await draw();
    expect(screen.getByText('This payment link has expired')).toBeTruthy();
  });

  it('says when the school cancelled the invoice', async () => {
    mockState = { status: 'cancelled' };
    await draw();
    expect(screen.getByText('The school cancelled this invoice')).toBeTruthy();
  });

  it("says when Maple didn't issue the link", async () => {
    mockState = { status: 'invalid' };
    await draw();
    expect(screen.getByText("This payment link isn't valid")).toBeTruthy();
  });

  it("offers to try again when the invoice doesn't load", async () => {
    mockState = { status: 'failed', retry };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});
