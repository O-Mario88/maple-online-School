/**
 * Maple Command's Corporate Payroll in a real build is the design's own page (PayrollDesk / PayrollPhone, frame and
 * all) on Maple's payroll from the Go API: its tiles, trend, breakdown, approvals, statutory payments, calendar and
 * register; and every control goes to the API: running the month's payroll, approving a run, recording the statutory
 * payments, changing a salary, emailing a payslip, the export, and the log of who looked at whose pay, with the API's
 * refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { PayrollApi } from './payroll-data';
import { PAYROLL_API } from './payroll-sample';

const mockRefetch = jest.fn();
const mockActions = { submit: jest.fn(), approve: jest.fn(), payStatutory: jest.fn(), salary: jest.fn(), sendPayslip: jest.fn(), viewed: jest.fn(), salariesShown: jest.fn() };
let mockQuery: { data?: PayrollApi; isError: boolean } = { isError: false };
jest.mock('./payroll-api', () => ({
  ...jest.requireActual('./payroll-api'),
  useMaplePayroll: () => ({ ...mockQuery, refetch: mockRefetch }),
  usePayrollActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LivePayroll } from './LivePayroll';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LivePayroll title="Corporate Payroll" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));
const openPayslip = () => act(async () => fireEvent.press(screen.getAllByText('Naome Auma').at(-1)!));
/** The December run submitted by someone else and waiting for approvals. */
const PENDING: PayrollApi = { ...PAYROLL_API, runs: PAYROLL_API.runs.map((r) => (r.kind === 'salary' && r.period === '2026-12' ? { ...r, status: 'pending' } : r)) };

describe('Maple Command’s Corporate Payroll on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: PAYROLL_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({});
  });

  it('draws the design’s page, frame and all, on Maple’s payroll', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    for (const text of ['Corporate Payroll', 'Payroll Cost (Nov)', 'Payroll Trend (Total Cost)', 'Payroll Cost Breakdown (Nov 2026)', 'Nov 2026 Payroll', 'Dec 2026 Payroll (Draft)', 'Year-End Bonus (Dec)', 'Statutory Due (Nov 2026)', 'Due Dec 15', 'Upcoming Payroll Calendar', 'Run: Dec 26, 2026', 'In 17 days', 'Payroll Register (3 Employees)', 'Samuel Lutaaya', '+20%']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });

  it('draws the phone page with the staff as cards', async () => {
    await draw(false);
    expect(screen.getByText('Payroll at a Glance')).toBeTruthy();
    expect(screen.getAllByText('Grace Nambasa').length).toBeGreaterThan(0);
  });

  it('runs the month’s payroll through the API once the changes are reviewed', async () => {
    await draw();
    await press('Run Payroll');
    expect(screen.getByText('Run payroll • Dec 2026')).toBeTruthy();
    await pick('Not yet reviewed');
    await press('Submit for Approval');
    expect(screen.getByText('Review each flagged change before submitting the run.')).toBeTruthy();
    await pick('Reviewed – changes are expected');
    await press('Submit for Approval');
    expect(mockActions.submit).toHaveBeenCalledWith(expect.objectContaining({ ref: '2026-12', status: 'Draft' }), true);
    expect(mockToast).toHaveBeenCalledWith('Dec 2026 payroll (UGX 384,900,000) prepared by Grace Admin and sent for two approvals.');
  });

  it('approves a run through the API, as the signed-in admin', async () => {
    mockQuery = { data: PENDING, isError: false };
    await draw();
    await press('Payroll Approvals');
    expect(screen.getAllByRole('radio', { name: 'Grace Admin' })).toHaveLength(1);
    await press('Approve');
    expect(mockActions.approve).toHaveBeenCalledWith(expect.objectContaining({ ref: '2026-12', status: 'Pending' }));
    expect(mockToast).toHaveBeenCalledWith('Dec 2026 Payroll: first approval by Grace Admin. One more approver is needed.');
  });

  it('shows the API’s refusal where the design shows its own', async () => {
    mockQuery = { data: PENDING, isError: false };
    mockActions.approve.mockResolvedValue({ error: 'You submitted this run, so someone else must approve it.' });
    await draw();
    await press('Payroll Approvals');
    await press('Approve');
    expect(screen.getByText('You submitted this run, so someone else must approve it.')).toBeTruthy();
  });

  it('records the statutory payments with their reference', async () => {
    await draw();
    await press('Statutory Payments');
    expect(screen.getByText('Statutory payments • Nov 2026')).toBeTruthy();
    await type('Payment reference (PRN)', ' 2260001234567 ');
    await press('Record Payment');
    expect(mockActions.payStatutory).toHaveBeenCalledWith('2260001234567');
  });

  it('logs a payslip view and emails the payslip through the API', async () => {
    await draw();
    await openPayslip();
    expect(mockActions.viewed).toHaveBeenCalledWith(expect.objectContaining({ id: 'MPL-0012' }));
    expect(mockToast).toHaveBeenCalledWith('Payslip view by Grace Admin logged to the audit trail.');
    await pick('Email payslip to employee');
    await press('Continue');
    expect(mockActions.sendPayslip).toHaveBeenCalledWith(expect.objectContaining({ id: 'MPL-0012' }));
    expect(mockToast).toHaveBeenCalledWith('Payslip emailed to Naome Auma.');
  });

  it('changes a salary through the API from the payslip', async () => {
    await draw();
    await openPayslip();
    await pick('Change salary');
    await press('Continue');
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    await type('New gross salary (UGX)', '13000000');
    await type('Reason', 'Promotion to Lead Engineer');
    await press('Save Change');
    expect(mockActions.salary).toHaveBeenCalledWith(expect.objectContaining({ id: 'MPL-0012' }), { gross: 13_000_000, effective: '2026-12-01', reason: 'Promotion to Lead Engineer', approvedBy: undefined });
  });

  it('logs showing the salaries again, and exports the register without them', async () => {
    await draw();
    const toggle = () => act(async () => fireEvent.press(screen.getByRole('switch', { name: 'Hide salaries' })));
    await toggle();
    expect(mockActions.salariesShown).not.toHaveBeenCalled();
    await toggle();
    expect(mockActions.salariesShown).toHaveBeenCalledTimes(1);
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-payroll-2026-12-09.csv', expect.stringContaining('MPL-0012,Naome Auma,Product & Technology,Permanent'));
  });

  it('keeps the frame while the payroll loads, and offers to try again when it doesn’t', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s payroll')).toBeTruthy();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    mockQuery = { isError: true };
    await draw();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
