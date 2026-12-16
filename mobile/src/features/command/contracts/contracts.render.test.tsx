/**
 * Maple Command's Contracts in a real build is the design's own page (ContractsDesk / ContractsPhone, frame and all)
 * on Maple's contracts from the Go API: its tiles, trend, by-type ring, lifecycle, renewals, insights and register;
 * and every control goes to the API: drafting a contract, sending it for negotiation and signing it, renewing it,
 * changing its discount, ending it, emailing renewal notices, taking contracts on as account manager, the PDF and the
 * CSV export, with the API's refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { ContractsApi } from './contracts-data';
import { CONTRACTS_API } from './contracts-sample';

const mockRefetch = jest.fn();
const mockActions = { create: jest.fn(), advance: jest.fn(), renew: jest.fn(), discount: jest.fn(), end: jest.fn(), notices: jest.fn(), takeOn: jest.fn(), pdf: jest.fn() };
let mockQuery: { data?: ContractsApi; isError: boolean } = { isError: false };
jest.mock('./contracts-api', () => ({
  ...jest.requireActual('./contracts-api'),
  useMapleContracts: () => ({ ...mockQuery, refetch: mockRefetch }),
  useContractActions: () => mockActions,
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
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveContracts } from './LiveContracts';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveContracts title="Contracts" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));
const open = (institution: string) => act(async () => fireEvent.press(screen.getAllByText(institution)[0]));
const later = () => act(async () => new Promise((done) => setTimeout(done, 0)));
const row = (over: Record<string, unknown> = {}) => ({
  id: 'CON-2026-0153', ref: '', institution: 'Kololo Secondary School', type: 'School Plan', value: 240_000_000, discount: 0,
  commissionRate: 3, start: '2027-01-01', end: '2027-12-31', billing: 'Termly', stage: 'Draft', milestone: 'Send proposal', milestoneDate: '2026-12-09', ...over,
});

describe('Maple Command’s Contracts on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: CONTRACTS_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({});
  });

  it('draws the design’s page, frame and all, on Maple’s contracts', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    for (const text of ['Contracts & Commercial Agreements', 'UGX 8,760,000,000', 'UGX 3,486,750,000', '6.3% of ACV', 'Contract Value Trend', 'Contracts by Type', 'Contract Lifecycle', 'Upcoming Renewals (18)', 'Contracts (142)', 'Hope Valley Schools', 'Contracted revenue growth: +14.8%', 'Lakeside Learning Trust']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText('Expiring').length).toBeGreaterThan(0);
  });

  it('draws the phone page with the contracts as cards', async () => {
    await draw(false);
    expect(screen.getByText('Contracts at a Glance')).toBeTruthy();
    expect(screen.getAllByText('Kampala Parents School').length).toBeGreaterThan(0);
  });

  it('drafts a contract through the API and names it as the API numbered it', async () => {
    mockActions.create.mockResolvedValue({ contract: row() });
    await draw();
    await press('New Contract');
    await type('Institution', 'Kololo Secondary School');
    await pick('School Plan');
    await type('Total contract value (UGX)', '240000000');
    await press('Create Draft');
    expect(mockActions.create).toHaveBeenCalledWith({ institution: 'Kololo Secondary School', type: 'School Plan', value: 240_000_000, discount: 0, start: '2027-01-01', years: 1, billing: 'Annual' });
    expect(mockToast).toHaveBeenCalledWith('CON-2026-0153 drafted for Kololo Secondary School: UGX 240,000,000 over 1 year, ends Dec 31, 2027.');
  });

  it('shows the API’s refusal in the dialog', async () => {
    mockActions.create.mockResolvedValue({ error: 'A discount above 15% needs the Finance Director’s approval.' });
    await draw();
    await press('New Contract');
    await type('Institution', 'Kololo Secondary School');
    await type('Total contract value (UGX)', '240000000');
    await type('Discount (%)', '18');
    await press('Create Draft');
    expect(screen.getByText('A discount above 15% needs the Finance Director’s approval.')).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('signs a negotiated contract through the API', async () => {
    mockActions.advance.mockResolvedValue({ contract: row({ id: 'CON-2026-0151', stage: 'Signed' }) });
    await draw();
    await open('Kampala Parents School');
    await pick('Mark as signed');
    await press('Continue');
    expect(mockActions.advance).toHaveBeenCalledWith('CON-2026-0151');
    expect(mockToast).toHaveBeenCalledWith('CON-2026-0151 is now signed and active.');
  });

  it('renews, changes the discount of and ends a signed contract through the API', async () => {
    mockActions.renew.mockResolvedValue({ contract: row({ id: 'CON-2024-0037', stage: 'Signed', start: '2027-01-08', end: '2028-01-07', value: 409_500_000 }) });
    await draw();
    await open('Lakeside Learning Trust');
    await pick('Renew');
    await press('Continue');
    await later();
    await press('Renew Contract');
    expect(mockActions.renew).toHaveBeenCalledWith('CON-2024-0037', 1, 5);
    expect(mockToast).toHaveBeenCalledWith('CON-2024-0037 renewed to Jan 7, 2028 at UGX 409,500,000 (UGX 409,500,000 a year).');

    await open('Hope Valley Schools');
    await pick('Change discount');
    await press('Continue');
    await later();
    await type('New discount (%)', '20');
    await pick('Approved by Grace Admin');
    await press('Save Amendment');
    expect(mockActions.discount).toHaveBeenCalledWith('CON-2026-0143', 20, true);

    await open('Hope Valley Schools');
    await pick('End contract');
    await press('Continue');
    await later();
    await type('Reason', 'School merged with another trust');
    await press('End Contract');
    expect(mockActions.end).toHaveBeenCalledWith('CON-2026-0143', 'School merged with another trust');
  });

  it('emails renewal notices to the schools due for renewal', async () => {
    mockActions.notices.mockResolvedValue({ sent: ['Lakeside Learning Trust'], noEmail: [] });
    await draw();
    await press('Actions');
    await press('Run');
    expect(mockActions.notices).toHaveBeenCalledWith(['CON-2024-0037']);
    expect(mockToast).toHaveBeenCalledWith('Renewal notices sent to Lakeside Learning Trust.');
  });

  it('downloads the PDF and takes contracts on as account manager through the API', async () => {
    await draw();
    await press('Actions');
    await pick('Export selected to PDF');
    await press('Run');
    expect(mockActions.pdf).toHaveBeenCalledWith(['CON-2026-0143', 'CON-2024-0037', 'CON-2026-0151', 'CON-2026-0085']);
    expect(mockToast).toHaveBeenCalledWith('Export selected to PDF: 4 contracts.');
    await press('Actions');
    await pick('Assign account manager');
    await press('Run');
    expect(mockActions.takeOn).toHaveBeenCalledWith(['CON-2026-0143', 'CON-2024-0037', 'CON-2026-0151', 'CON-2026-0085']);
  });

  it('exports the register as CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-contracts-2026-12-09.csv', expect.stringContaining('CON-2024-0037,SCH-00677,Lakeside Learning Trust'));
    expect(mockToast).toHaveBeenCalledWith('Contract register exported: 4 contracts (CSV).');
  });

  it('keeps the frame while the contracts load, and offers to try again when they don’t', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s contracts')).toBeTruthy();
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load Maple’s contracts.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
