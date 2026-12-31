/**
 * School admin › Admissions in a real build is the design's own Admissions & Leads (AdmissionsDesk / AdmissionsPhone,
 * frame and all) on the school's admissions from the Go API; the term picker loads that term, and moving an inquiry,
 * exporting and scheduling a campaign go to the API.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import type { components } from '@/lib/api/schema';

type Page = components['schemas']['AdmissionsPage'];

const nb = (now: number, before: number) => ({ now, before });
const granted = (channels: ('phone' | 'email')[]) => ({ purpose: 'Admissions follow-up for the next intake', channels, status: 'granted' as const, at: '2026-10-28T10:00:00Z' });
const PAGE: Page = {
  school: 7,
  viewer: 'Mary Nakato',
  terms: [
    { id: 1, name: 'Term 3 2026', active: true },
    { id: 2, name: 'Term 2 2026', active: false },
  ],
  term: 1,
  kpis: { inquiries: nb(320, 229), started: nb(2048, 1484), submitted: nb(1240, 775), accepted: nb(1086, 754), enrolled: nb(1038, 731) },
  stage_totals: { New: 320, 'Contact Authorized': 298, Contacted: 246, Interested: 198, Applied: 1240, Enrolled: 1038 },
  funnel: [
    { key: 'impressions', count: 28340 },
    { key: 'visits', count: 12480 },
    { key: 'admissions_visits', count: 5320 },
    { key: 'started', count: 2048 },
    { key: 'submitted', count: 1240 },
    { key: 'enrolled', count: 1038 },
  ],
  unique_visitors: nb(12360, 12825),
  applications: [
    { id: 41, reference: 'AD-00041', name: 'Amara Okot', applying_for: 'Senior Two (S.2)', date: '2026-11-04', status: 'submitted' },
    { id: 42, reference: 'AD-00042', name: 'Ben Ouma', applying_for: 'Senior Five (S.5)', date: '2026-11-02', status: 'admitted' },
  ],
  inquiries: [
    { id: 4, ref: 'INQ-26401', name: 'Nalongo M.', level: 'S.1 (O-Level)', program: 'O-Level', date: '2026-11-03', stage: 'New', consent: null, contact: {} },
    { id: 5, ref: 'INQ-26405', name: 'Akello R.', level: 'S.5 (A-Level)', program: 'A-Level', date: '2026-11-03', stage: 'Contact Authorized', consent: granted(['email']), contact: { email: 'akello.family@example.com' } },
  ],
  campaigns: [{ id: 3, title: 'Term 1, 2027 Admissions', sub: 'O-Level | A-Level | STEM', status: 'Active', views: 12340, interested: 1486, applications: 830, photo: null }],
};

const mockActions = { advance: jest.fn(), exportInquiries: jest.fn(), createCampaign: jest.fn() };
let mockQuery: { data?: Page; isError: boolean } = { isError: false };
const mockTerms: (number | null)[] = [];
const mockRefetch = jest.fn();
jest.mock('@/lib/school/admissions-queries', () => ({
  useAdmissionsPage: (_school: number, term: number | null) => {
    mockTerms.push(term);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useAdmissionsActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Mary Nakato', role: 'teacher', children: [], memberships: [{ institution_id: 7, institution_name: 'Kampala Hill School', role: 'headteacher', status: 'active' }] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { router } from 'expo-router';
// eslint-disable-next-line import/first -- as above
import { LiveAdmissions } from './LiveAdmissions';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveAdmissions />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

describe('Admissions & Leads on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: PAGE, isError: false };
    mockTerms.length = 0;
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    mockActions.advance.mockReset().mockResolvedValue({ ok: true, detail: 'Akello R. moved to Contacted.' });
    mockActions.exportInquiries.mockReset().mockResolvedValue({
      outcome: { ok: true, detail: 'Exported 2 inquiries for “Follow-up calls”. Logged under Mary Nakato; contact details only where families authorised them.' },
      rows: [{ ref: 'INQ-26405', name: 'Akello R.', level: 'S.5 (A-Level)', program: 'A-Level', date: '2026-11-03', stage: 'Contact Authorized', phone: '', email: 'akello.family@example.com' }],
    });
    mockActions.createCampaign.mockReset().mockResolvedValue({ ok: true, detail: 'Campaign scheduled. It appears on your School Network profile once published.' });
  });

  it('draws the API’s term in the design: its figures, pipeline and campaigns', async () => {
    await draw();
    expect(screen.getByText('Admissions & Leads')).toBeTruthy();
    expect(screen.getByText('Term 3, 2026')).toBeTruthy();
    expect(screen.getAllByText('320').length).toBeGreaterThan(0);
    expect(screen.getByText('2,048')).toBeTruthy();
    expect(screen.getByText('8.4%')).toBeTruthy();
    expect(screen.getByText('+2.7 pp')).toBeTruthy();
    expect(screen.getByText('Nalongo M.')).toBeTruthy();
    expect(screen.getByText('Term 1, 2027 Admissions')).toBeTruthy();
  });

  it('loads the next term when the term picker changes', async () => {
    await draw();
    await press(/Term 3, 2026/);
    expect(mockTerms.at(-1)).toBe(2);
  });

  it('moves an authorised inquiry on through the API and shows only what the family allowed', async () => {
    await draw();
    await press(/Akello R\./);
    expect(screen.getByText('akello.family@example.com')).toBeTruthy();
    await press('Move to Contacted');
    expect(mockActions.advance).toHaveBeenCalledWith(5);
    expect(mockToast).toHaveBeenCalledWith('Akello R. moved to Contacted.');
  });

  it('keeps an inquiry with no consent where it is', async () => {
    await draw();
    await press(/Nalongo M\./);
    expect(screen.getByText(/hasn’t authorised contact from your school/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move to/ })).toBeNull();
  });

  it('lists the applications learners sent and opens one where the school decides on it', async () => {
    const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Applications' })));
    expect(screen.getByText('AD-00042')).toBeTruthy();
    expect(screen.getByText('Place offered')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Amara Okot')));
    expect(push).toHaveBeenCalledWith('/admin/recruitment?application=41');
  });

  it('exports the term for a stated purpose and saves the file', async () => {
    await draw();
    await press('Export');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Export purpose'), 'Follow-up calls'));
    await press('Export');
    expect(mockActions.exportInquiries).toHaveBeenCalledWith('Follow-up calls', 1);
    expect(mockSaveCsv).toHaveBeenCalledWith('admissions-inquiries.csv', expect.stringContaining('INQ-26405,Akello R.'));
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Saved as admissions-inquiries.csv.'));
    expect(screen.queryByLabelText('Export purpose')).toBeNull();
  });

  it('refuses an export without a purpose before asking the API', async () => {
    await draw();
    await press('Export');
    await press('Export');
    expect(mockActions.exportInquiries).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Say why you’re exporting; every export is logged.');
  });

  it('schedules a campaign through the API', async () => {
    await draw();
    await press('Create Campaign');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Campaign title'), 'School Open Day'));
    await press('Schedule campaign');
    expect(mockActions.createCampaign).toHaveBeenCalledWith('School Open Day', '');
    expect(mockToast).toHaveBeenCalledWith('Campaign scheduled. It appears on your School Network profile once published.');
    expect(screen.queryByLabelText('Campaign title')).toBeNull();
  });

  it('keeps the sheet open when the API refuses the campaign', async () => {
    mockActions.createCampaign.mockResolvedValue({ ok: false, detail: 'Give the campaign a title (up to 120 characters).' });
    await draw();
    await press('Create Campaign');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Campaign title'), 'x'.repeat(130)));
    await press('Schedule campaign');
    expect(mockToast).toHaveBeenCalledWith('Give the campaign a title (up to 120 characters).');
    expect(screen.getByLabelText('Campaign title')).toBeTruthy();
  });

  it('opens on phones in the design too', async () => {
    await draw(false);
    expect(screen.getByText('Admissions & Leads')).toBeTruthy();
    expect(screen.getByText('Nalongo M.')).toBeTruthy();
  });

  it('keeps the frame and offers to try again when the page won’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load admissions.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
