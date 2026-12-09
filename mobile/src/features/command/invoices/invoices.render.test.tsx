/**
 * Maple Command's Invoices on Maple's real invoices: the figures, tabs, every invoice and the open one's details, on a
 * desk and a phone; raising an invoice, issuing a draft, recording a payment and issuing a credit note through the API,
 * with its refusals shown in the dialog; and the loading, failed and empty states. Reminders, the payment link and QR
 * code, PDFs, export and recurring billing aren't drawn: nothing sends, hosts or schedules them.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { InvoicesApi } from './invoices-data';
import { INVOICES_API } from './invoices-sample';

const mockRefetch = jest.fn();
const mockActions = { raise: jest.fn(), issue: jest.fn(), pay: jest.fn(), credit: jest.fn() };
let mockQuery: { data?: InvoicesApi; isError: boolean } = { isError: false };
jest.mock('./invoices-api', () => ({
  useMapleInvoices: () => ({ ...mockQuery, refetch: mockRefetch }),
  useInvoiceActions: () => mockActions,
}));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LiveInvoices } from './InvoicesScreen';

const EMPTY: InvoicesApi = { ...INVOICES_API, invoices: [], figures: { invoiced_ugx: 0, paid_ugx: 0, pending_ugx: 0, overdue_ugx: 0, institutions: 0, learners: 0 } };

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide = true) => render(wrap(<LiveInvoices title="Invoices" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getByLabelText(label), text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getByRole('radio', { name })));

describe('Maple Command’s Invoices', () => {
  beforeEach(() => {
    mockQuery = { data: INVOICES_API, isError: false };
    mockRefetch.mockReset();
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue(undefined);
  });

  it.each([true, false])('shows the figures, the tabs and every invoice (desk %s)', async (wide) => {
    await draw(wide);
    expect(screen.getAllByText('UGX 24.0M').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bright Future School').length).toBeGreaterThan(0);
    expect(screen.getAllByText("St. Mark's College").length).toBeGreaterThan(0);
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Send Reminder|Download PDF|Export|Recurring|pay\.maple\.school|QR code|View Customer/)).toBeNull();
  });

  it('opens the newest invoice beside the list, with its items and who it goes to', async () => {
    await draw();
    expect(screen.getByText('Institution Invoice')).toBeTruthy();
    expect(screen.getAllByText('Exam Preparation Pack').length).toBeGreaterThan(0);
    expect(screen.getAllByText('UGX 18,750,000').length).toBeGreaterThan(0);
    await press('Options for row 2');
    expect(screen.getByText('Sarah Namubiru (parent or guardian)')).toBeTruthy();
  });

  it('records a payment received and shows the API’s refusal', async () => {
    mockActions.pay.mockResolvedValueOnce('That is more than the balance of UGX 18,750,000.');
    await draw();
    await press('Record Payment');
    await type('Amount received (UGX)', '20,000,000');
    await pick('Bank Transfer');
    await press('Record Payment');
    expect(mockActions.pay).toHaveBeenCalledWith('INV-20261209-003', { amount_ugx: 20_000_000, method: 'Bank Transfer' });
    expect(screen.getByText('That is more than the balance of UGX 18,750,000.')).toBeTruthy();
  });

  it('issues a credit note only with a reason', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Payments (0)' })));
    await press('Issue Credit Note');
    await type('Amount (UGX)', '500000');
    await press('Issue Credit Note');
    expect(screen.getByText('Give a reason for the credit note.')).toBeTruthy();
    expect(mockActions.credit).not.toHaveBeenCalled();
    await type('Reason', 'Five learners left in week one');
    await press('Issue Credit Note');
    expect(mockActions.credit).toHaveBeenCalledWith('INV-20261209-003', { amount_ugx: 500_000, reason: 'Five learners left in week one' });
  });

  it('issues a draft from the phone', async () => {
    await draw(false);
    await press('INV-20261209-005, David Ojara, Draft');
    await press('Issue Invoice');
    expect(mockActions.issue).toHaveBeenCalledWith('INV-20261209-005');
  });

  it('raises an invoice for a learner under 18, billed to their guardian', async () => {
    await draw();
    await press('Create Invoice');
    await pick('Independent learner');
    await type('Billed for (name)', 'Joel Mugisha');
    await type('Item', 'Live Class Package (1 month)');
    await type('Quantity', '1');
    await type('Unit price (UGX)', '300,000');
    await type('Learner’s age', '13');
    await type('Parent or guardian (under 18)', 'Ruth Mugisha');
    await pick('Save as draft');
    await press('Create Invoice');
    expect(mockActions.raise).toHaveBeenCalledWith({
      kind: 'Student', customer: 'Joel Mugisha', place: '', description: 'Live Class Package (1 month)', contact: '', draft: true,
      discount_ugx: 0, tax_pct: 0, learner_age: 13, guardian: 'Ruth Mugisha',
      lines: [{ description: 'Live Class Package (1 month)', qty: 1, unit_price_ugx: 300_000 }],
    });
  });

  it('says when Maple has raised no invoices yet', async () => {
    mockQuery = { data: EMPTY, isError: false };
    await draw();
    expect(screen.getAllByText('No invoices yet').length).toBeGreaterThan(0);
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
