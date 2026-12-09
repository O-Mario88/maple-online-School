/**
 * Maple Command's Invoices in a real build is the design's own page (InvoicesDesk / InvoicesPhone, frame and all) on
 * Maple's invoices from the Go API: its figures, tabs, filters, table and the open invoice's details; and every
 * control goes to the API: raising and issuing invoices, recording payments, credit notes, reminders, the payment
 * link, the PDF and the export, with the API's refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Share } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { InvoicesApi } from './invoices-data';
import { INVOICES_API } from './invoices-sample';

const mockRefetch = jest.fn();
const mockActions = { raise: jest.fn(), issue: jest.fn(), pay: jest.fn(), credit: jest.fn(), remind: jest.fn(), link: jest.fn(), pdf: jest.fn() };
let mockQuery: { data?: InvoicesApi; isError: boolean } = { isError: false };
jest.mock('./invoices-api', () => ({
  ...jest.requireActual('./invoices-api'),
  useMapleInvoices: () => ({ ...mockQuery, refetch: mockRefetch }),
  useInvoiceActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveFile = jest.fn();
jest.mock('@/lib/files/save-file', () => ({ saveFile: (...a: unknown[]) => mockSaveFile(...a) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveInvoices } from './LiveInvoices';

const [SCHOOL] = INVOICES_API.invoices;
const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveInvoices title="Invoices" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));

describe('Maple Command’s Invoices on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: INVOICES_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveFile.mockReset().mockResolvedValue(undefined);
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({ data: SCHOOL });
  });

  it('draws the design’s page, frame and all, on Maple’s figures', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    expect(screen.getByText('Global Administrator')).toBeTruthy();
    for (const text of ['UGX 2.48B', 'UGX 412.6M', '624', 'Recurring', 'Institutions (Schools)', 'Payment Terms', 'Send Reminder', 'Download PDF', 'View Customer', 'Payment link and QR code']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText("St. Mark's College\nJinja").length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy();
  });

  it('draws the phone page with the invoices as cards', async () => {
    await draw(false);
    expect(screen.getByRole('button', { name: 'INV-20261209-005, David Ojara, Draft' })).toBeTruthy();
    expect(screen.getAllByText('KES 10,440').length).toBeGreaterThan(0);
  });

  it('records a payment in the invoice’s minor units and shows the API’s refusal', async () => {
    mockActions.pay.mockResolvedValueOnce({ error: 'That is more than the balance of UGX 18,750,000.' });
    await draw();
    await press('Record Payment');
    await type('Amount', '20,000,000');
    await pick('Bank Transfer');
    await press('Record Payment');
    expect(mockActions.pay).toHaveBeenCalledWith('INV-20261209-003', { amount_minor: 20_000_000, method: 'Bank Transfer' });
    expect(screen.getByText('That is more than the balance of UGX 18,750,000.')).toBeTruthy();
  });

  it('issues a credit note through the API', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getAllByRole('tab', { name: /Payments \(0\)/ }).at(-1)!));
    await press('Issue Credit Note');
    await type('Amount', '500000');
    await type('Reason', 'Five learners left in week one');
    await press('Issue Credit Note');
    expect(mockActions.credit).toHaveBeenCalledWith('INV-20261209-003', { amount_minor: 500_000, reason: 'Five learners left in week one' });
  });

  it('issues a draft from the phone', async () => {
    await draw(false);
    await press('INV-20261209-005, David Ojara, Draft');
    await press('Issue Invoice');
    expect(mockActions.issue).toHaveBeenCalledWith('INV-20261209-005');
  });

  it('raises an invoice from the price list, in the currency picked', async () => {
    await draw();
    await press('Create Invoice');
    await act(async () => fireEvent.press(screen.getAllByText('Independent Student').at(-1)!));
    await pick('Joel Mugisha');
    expect(screen.getByText('Under 18 with no verified guardian yet: save as a draft until a guardian is verified.')).toBeTruthy();
    await pick('Live Class Package (1 month)');
    await type('Quantity', '1');
    await pick('KES');
    await press('Save Draft');
    expect(mockActions.raise).toHaveBeenCalledWith({ kind: 'Student', customer: 'Joel Mugisha', item: 'Live Class Package (1 month)', qty: 1, currency: 'KES', draft: true });
  });

  it('sends a reminder and says what the API did', async () => {
    const reminded = { ...SCHOOL, events: [{ by: 'Grace Admin', kind: 'reminder' as const, action: 'Reminder emailed to the bursar (due in 14 days)', at: '2026-12-09T08:00:00Z' }, ...SCHOOL.events] };
    mockActions.remind.mockResolvedValueOnce({ data: reminded });
    await draw();
    await press('Send Reminder');
    expect(mockActions.remind).toHaveBeenCalledWith('INV-20261209-003');
    expect(mockToast).toHaveBeenCalledWith('Reminder emailed to the bursar (due in 14 days)');
  });

  it('makes a payment link, shares it and shows it', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    mockActions.link.mockResolvedValueOnce({ data: { url: 'https://app.maple.test/pay/mAbc', path: '/pay/mAbc' } });
    await draw();
    await press(/^Payment link and QR code/);
    expect(mockActions.link).toHaveBeenCalledWith('INV-20261209-003');
    expect(share).toHaveBeenCalledWith({ message: 'https://app.maple.test/pay/mAbc' });
    expect(screen.getAllByText('https://app.maple.test/pay/mAbc').length).toBeGreaterThan(0);
  });

  it('saves the invoice’s PDF', async () => {
    const pdf = new ArrayBuffer(8);
    mockActions.pdf.mockResolvedValueOnce({ data: pdf });
    await draw();
    await press('Download PDF');
    expect(mockSaveFile).toHaveBeenCalledWith('INV-20261209-003.pdf', pdf, 'application/pdf');
  });

  it('exports the invoices shown as a CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-invoices-2026-12-09.csv', expect.stringMatching(/^Invoice No\.,Type,Customer/));
  });

  it('shows one customer’s invoices', async () => {
    await draw();
    await press('View Customer');
    expect(screen.queryAllByText("St. Mark's College\nJinja")).toHaveLength(0);
  });

  it('waits while loading, and offers to try again when the invoices don’t load', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s invoices')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load Maple’s invoices.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
