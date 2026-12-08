/**
 * Maple Command's Corporate Payroll on Maple's real staff and runs: the figures counted from the stored staff, each
 * person's pay with its check, and the runs, on a desk and a phone; starting, submitting, approving and paying a run
 * and changing a salary through the API, with its refusals shown in the dialog; and the loading, failed and empty
 * states. The design's whole-company headcount, calendar, statutory payments, journals and export aren't drawn:
 * nothing stores them.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

import type { PayrollApi } from './payroll-data';
import { PAYROLL_API } from './payroll-sample';

const mockRefetch = jest.fn();
const mockActions = { salary: jest.fn(), start: jest.fn(), submit: jest.fn(), approve: jest.fn(), pay: jest.fn() };
let mockQuery: { data?: PayrollApi; isError: boolean } = { isError: false };
jest.mock('./payroll-api', () => ({
  useMaplePayroll: () => ({ ...mockQuery, refetch: mockRefetch }),
  usePayrollActions: () => mockActions,
}));

// eslint-disable-next-line import/first -- the view must load after the mock above
import { LivePayroll } from './PayrollScreen';

const NOVEMBER = PAYROLL_API.runs[1];
const EMPTY: PayrollApi = {
  ...PAYROLL_API,
  staff: [],
  runs: [],
  totals: { gross: 0, paye: 0, nssf_employee: 0, wht: 0, deductions: 0, net: 0, nssf_employer: 0, benefits: 0, cost: 0, staff: 0 },
  statutory: { paye: 0, nssf: 0, wht: 0, total: 0 },
};

const wrap = (node: ReactNode, wide: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1400 : 390 }}>{node}</ShellContext.Provider>
  </QueryClientProvider>
);
const draw = (wide = true, data: PayrollApi = PAYROLL_API) => {
  mockQuery = { data, isError: false };
  return render(wrap(<LivePayroll title="Corporate Payroll" />, wide));
};
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const choose = (name: string) => act(async () => fireEvent.press(screen.getByRole('radio', { name })));

describe('Maple Command’s Corporate Payroll', () => {
  beforeEach(() => {
    mockRefetch.mockReset();
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue(undefined);
  });

  it.each([true, false])('shows the figures, the runs and everyone on the payroll with their check (desk %s)', async (wide) => {
    await draw(wide);
    expect(screen.getAllByText('Monthly Payroll Cost').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Naome Auma').length + screen.queryAllByText(/^Naome Auma/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dec 2026 Payroll').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Approved by Denis Okello, Samuel Mugisha \(CFO\)/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Submit Dec 2026 Payroll' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay Nov 2026 Payroll' })).toBeTruthy();
    expect(screen.queryByText(/251|Year-End Bonus|Calendar|Statutory Payments|Export|Pay Now/)).toBeNull();
  });

  it('flags changed pay on the desk register', async () => {
    await draw();
    expect(screen.getByText('+20%')).toBeTruthy();
    expect(screen.getByText('New')).toBeTruthy();
  });

  it('submits the draft only once the flagged changes are reviewed', async () => {
    await draw();
    await press('Run Payroll');
    expect(screen.getByText(/Samuel Lutaaya: Pay up 20.0% on the last run/)).toBeTruthy();
    await choose('Not yet reviewed');
    await press('Submit for Approval');
    expect(screen.getByText('Review each flagged change before submitting the run.')).toBeTruthy();
    expect(mockActions.submit).not.toHaveBeenCalled();
    await choose('Reviewed – changes are expected');
    await press('Submit for Approval');
    expect(mockActions.submit).toHaveBeenCalledWith('2026-12', true);
  });

  it('starts next month’s run when there is no draft', async () => {
    await draw(true, { ...PAYROLL_API, runs: [NOVEMBER] });
    await press('Run Payroll');
    await press('Start Run');
    expect(mockActions.start).toHaveBeenCalledWith('2026-12');
  });

  it('approves a submitted run as the signed-in admin and shows the API’s refusal', async () => {
    mockActions.approve.mockResolvedValueOnce('The person who prepared the payroll cannot approve it.');
    await draw(true, { ...PAYROLL_API, runs: [{ ...NOVEMBER, period: '2026-12', status: 'pending', approvals: [] }, NOVEMBER] });
    await press('Approve Dec 2026 Payroll');
    await press('Approve');
    expect(mockActions.approve).toHaveBeenCalledWith('2026-12');
    expect(screen.getByText('The person who prepared the payroll cannot approve it.')).toBeTruthy();
  });

  it('pays an approved run', async () => {
    await draw(false);
    await press('Pay Nov 2026 Payroll');
    await press('Mark Paid');
    expect(mockActions.pay).toHaveBeenCalledWith('2026-11');
  });

  it('shows a payslip with its history and changes the salary with a reason', async () => {
    mockActions.salary.mockResolvedValueOnce('A rise above 20% needs the Finance Director’s approval: name who approved it.');
    await draw();
    await press('Options for row 3');
    expect(screen.getByText(/Jan 1, 2026 – UGX 7,000,000 \(Annual review 2026\)/)).toBeTruthy();
    expect(screen.getByText(/WHT UGX 504,000/)).toBeTruthy();
    await choose('Change salary');
    await press('Continue');
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('New gross salary (UGX)'), '11,000,000');
      fireEvent.changeText(screen.getByLabelText('Effective (YYYY-MM-DD)'), '2027-01-01');
      fireEvent.changeText(screen.getByLabelText('Reason'), 'Promotion to Lead Engineer');
    });
    await press('Save Change');
    expect(mockActions.salary).toHaveBeenCalledWith('MPL-0089', { gross_ugx: 11_000_000, effective_on: '2027-01-01', reason: 'Promotion to Lead Engineer', approved_by: '' });
    expect(screen.getByText(/needs the Finance Director’s approval/)).toBeTruthy();
  });

  it('hides salaries for screen sharing', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('switch', { name: 'Hide salaries' })));
    expect(screen.queryByText('12,500,000')).toBeNull();
  });

  it('says when no one is on Maple’s payroll yet', async () => {
    await draw(true, EMPTY);
    expect(screen.getByText('No one is on the payroll yet')).toBeTruthy();
  });

  it('waits while loading, and offers to try again when the payroll doesn’t load', async () => {
    mockQuery = { isError: false };
    await render(wrap(<LivePayroll />, true));
    expect(screen.getByLabelText('Loading Maple’s payroll')).toBeTruthy();
    mockQuery = { isError: true };
    await render(wrap(<LivePayroll />, false));
    expect(screen.getByText('Could not load Maple’s payroll.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
