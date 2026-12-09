/**
 * Maple Command's Institutions & School Onboarding Pipeline in a real build is the design's own page
 * (InstitutionsDesk / InstitutionsPhone, frame and all) on the schools from the Go API: its tiles, charts, regions and
 * table; and every control goes to the API or does what it says: moving a school on, adding one, the filters, the
 * regions' "View All" and the CSV export, with the API's refusals shown where the design shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { InstitutionsApi } from './institutions-data';
import { INSTITUTIONS_API } from './institutions-sample';

const mockRefetch = jest.fn();
const mockActions = { advance: jest.fn(), add: jest.fn() };
let mockQuery: { data?: InstitutionsApi; isError: boolean } = { isError: false };
jest.mock('./institutions-api', () => ({
  ...jest.requireActual('./institutions-api'),
  useInstitutionsPage: () => ({ ...mockQuery, refetch: mockRefetch }),
  useInstitutionActions: () => mockActions,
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
import { LiveInstitutions } from './LiveInstitutions';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveInstitutions title="Schools" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

describe('Maple Command’s Institutions on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: INSTITUTIONS_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    Object.values(mockActions).forEach((f) => f.mockReset());
  });

  it('draws the API’s schools, tiles, funnel and regions in the design', async () => {
    await draw();
    expect(screen.getByText('Institutions & School Onboarding Pipeline')).toBeTruthy();
    expect(screen.getByText('Green Valley Academy')).toBeTruthy();
    expect(screen.getByText('Nov 26, 2026')).toBeTruthy();
    expect(screen.getByText('Renewal (Jan 2027)')).toBeTruthy();
    expect(screen.getByText('2 / 1,200')).toBeTruthy();
    expect(screen.getAllByText('24%').length).toBeGreaterThan(0);
    expect(screen.getByText('Bottom-Up Qualified')).toBeTruthy();
    expect(screen.getByText('+42%')).toBeTruthy();
    expect(screen.getByText('Dec 1, 2026 – Dec 31, 2026')).toBeTruthy();
    expect(screen.getByText('Showing 1–4 of 4 schools')).toBeTruthy();
    // Each country's flag is announced as a picture of it.
    expect(screen.getAllByRole('image', { name: 'Flag: UG' }).length).toBeGreaterThan(0);
  });

  it('moves a school on through the API and says what happened', async () => {
    mockActions.advance.mockResolvedValue({ stage: 'Contract Signed' });
    await draw();
    await press('Send Proposal for Cornerstone Academy');
    expect(mockActions.advance).toHaveBeenCalledWith(expect.objectContaining({ id: 'sc-9' }));
    expect(mockToast).toHaveBeenCalledWith('Cornerstone Academy: Send Proposal done. Now Contract Signed.');
  });

  it('shows the API’s refusal, and the design’s own before asking', async () => {
    mockActions.advance.mockResolvedValue({ error: 'Tenant quota is full (1200 / 1200). Raise the quota before activating more schools.' });
    await draw();
    await press('Send Proposal for Cornerstone Academy');
    expect(mockToast).toHaveBeenCalledWith('Tenant quota is full (1200 / 1200). Raise the quota before activating more schools.');
    mockActions.advance.mockReset();
    await press('Needs 2 Teachers for Light of Hope School');
    expect(mockActions.advance).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Light of Hope School has 1 of 3 active teachers. Invite teachers before sales outreach.');
  });

  it('adds a school through the API from the Add School dialog', async () => {
    mockActions.add.mockResolvedValueOnce('A school with that name is already registered.').mockResolvedValueOnce(undefined);
    await draw();
    await press('Add School');
    await act(async () => fireEvent.changeText(screen.getByLabelText('School name'), 'Mount Elgon Academy'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Town'), 'Mbale'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Admin email'), 'head@mountelgon.example'));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Pro Plan' })));
    await press('Add School');
    expect(mockActions.add).toHaveBeenCalledWith({ name: 'Mount Elgon Academy', town: 'Mbale', country: 'UG', email: 'head@mountelgon.example', plan: 'Pro Plan' });
    expect(screen.getByText('A school with that name is already registered.')).toBeTruthy();
    await press('Add School');
    expect(mockToast).toHaveBeenCalledWith('Mount Elgon Academy added to the pipeline as registered.');
    expect(screen.queryByLabelText('School name')).toBeNull();
  });

  it('checks the new school before sending it', async () => {
    await draw();
    await press('Add School');
    await act(async () => fireEvent.changeText(screen.getByLabelText('School name'), 'X School'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Admin email'), 'not an email'));
    await press('Add School');
    expect(mockActions.add).not.toHaveBeenCalled();
    expect(screen.getByText('The admin’s email doesn’t look right.')).toBeTruthy();
  });

  it('filters the table by country', async () => {
    await draw();
    await press('Filters');
    await act(async () => fireEvent.press(screen.getAllByRole('radio', { name: 'Kenya' })[0]));
    await press('Show schools');
    expect(screen.getByText('Cornerstone Academy')).toBeTruthy();
    expect(screen.queryByText('Green Valley Academy')).toBeNull();
    expect(screen.getByText('Showing 1–1 of 1 schools')).toBeTruthy();
  });

  it('opens the bottom-up opportunities from the regions’ View All', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'View All: Bottom-Up Opportunities by Region' })));
    expect(screen.getByText('Cornerstone Academy')).toBeTruthy();
    expect(screen.queryByText('Light of Hope School')).toBeNull();
  });

  it('exports the schools listed as CSV', async () => {
    await draw();
    await press('Export CSV');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-schools-2026-12-09.csv', expect.stringContaining('sc-1,Green Valley Academy'));
    await act(async () => undefined);
    expect(mockToast).toHaveBeenCalledWith('Schools exported: 4 schools (CSV).');
  });

  it('draws the phone page', async () => {
    await draw(false);
    expect(screen.getByText('Schools, bottom-up opportunities, contracts and tenant growth.')).toBeTruthy();
    expect(screen.getByText('Green Valley Academy')).toBeTruthy();
  });

  it('keeps the frame and offers to try again when the page can’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the schools.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
