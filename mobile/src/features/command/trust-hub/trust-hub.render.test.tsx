/**
 * Maple Command's Trust & Safety in a real build is the design's own page (TrustHubDesk / TrustHubPhone, frame and
 * all) on the hub from the Go API; every control goes to the API or saves what it says: application and case
 * decisions, an application's menu, the Columns dialog, the period, the export, refresh and a Maple applicant's
 * documents.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { TRUST_HUB_API, type TrustHubApi } from './trust-hub-sample';

const mockRefetch = jest.fn();
const mockActions = { decide: jest.fn(), decideCase: jest.fn(), assign: jest.fn(), note: jest.fn() };
const mockDocumentLink = jest.fn();
let mockQuery: { data?: TrustHubApi; isError: boolean } = { isError: false };
jest.mock('./trust-hub-api', () => ({
  ...jest.requireActual('./trust-hub-api'),
  useTrustHubPage: () => ({ ...mockQuery, refetch: mockRefetch }),
  useTrustHubActions: () => mockActions,
}));
jest.mock('@/features/command/trust-queue/trust-queue-api', () => ({
  ...jest.requireActual('@/features/command/trust-queue/trust-queue-api'),
  mapleDocumentLink: (...a: unknown[]) => mockDocumentLink(...a),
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
import { LiveTrustHub } from './LiveTrustHub';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveTrustHub title="Trust & Safety" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const tab = (name: RegExp) => act(async () => fireEvent.press(screen.getByRole('tab', { name })));
const settle = () => act(async () => undefined);

describe('Maple Command’s Trust & Safety on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: TRUST_HUB_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    mockDocumentLink.mockReset();
    Object.values(mockActions).forEach((f) => f.mockReset());
    mockActions.decide.mockResolvedValue({ said: 'done' });
    mockActions.decideCase.mockResolvedValue({ said: 'case done' });
    mockActions.assign.mockResolvedValue(undefined);
    mockActions.note.mockResolvedValue(undefined);
  });

  it('draws the API’s tiles, tab counts and applications in the design', async () => {
    await draw();
    expect(screen.getByText('Ensure a safe, high-quality learning environment through AI-assisted review and human oversight.')).toBeTruthy();
    expect(screen.getByText('124')).toBeTruthy();
    expect(screen.getByText('150%')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^Copyright & IP/ })).toBeTruthy();
    expect(screen.getAllByText('Agnes Nakato').length).toBeGreaterThan(0);
    expect(screen.getByText('Showing 1–6 of 6 applications')).toBeTruthy();
    expect(screen.getByText('Criminal record check returned a potential match that requires human verification.')).toBeTruthy();
  });

  it('sends an application decision to the API and says what it did', async () => {
    await draw();
    await press('Review Agnes Nakato');
    await press('Approve Application');
    await settle();
    expect(mockActions.decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'TCH-1' }), 'approve', undefined);
    expect(mockToast).toHaveBeenCalledWith('done');
  });

  it('sends a case decision to the API, asking for a reason where the design does', async () => {
    await draw();
    await tab(/^Subject Quality/);
    expect(screen.getAllByText('S3 Chemistry: Organic Basics').length).toBeGreaterThan(0);
    await press('Ask Teacher to Fix');
    await settle();
    expect(mockActions.decideCase).toHaveBeenCalledWith(expect.objectContaining({ id: 'CQ-1042' }), 'fix', undefined);
    expect(mockToast).toHaveBeenCalledWith('case done');
    await press('Unpublish Subject');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Broken videos'));
    await press('Unpublish Subject');
    await settle();
    expect(mockActions.decideCase).toHaveBeenCalledWith(expect.objectContaining({ id: 'CQ-1042' }), 'remove', 'Broken videos');
  });

  it('offers only what the network’s moderation takes on a School Network post', async () => {
    await draw();
    await tab(/^Reported Content/);
    expect(screen.getAllByRole('button', { name: 'Hide Content' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Dismiss Report' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Warn Account' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull();
  });

  it('approves a post that only waits for approval, and dismisses the report on a reported one', async () => {
    const waiting = { ...TRUST_HUB_API, cases: TRUST_HUB_API.cases.map((c) => (c.post_id == null ? c : { ...c, status: 'Open' as const, signal: 'Waiting for approval' })) };
    mockQuery = { data: waiting, isError: false };
    await draw();
    await tab(/^Reported Content/);
    expect(screen.queryByRole('button', { name: 'Dismiss Report' })).toBeNull();
    await press('Approve Post');
    await settle();
    expect(mockActions.decideCase).toHaveBeenCalledWith(expect.objectContaining({ id: 'NP-77' }), 'dismiss', undefined);
  });

  it('shows a closed case’s reason and its audit trail', async () => {
    await draw();
    await tab(/^Appeals/);
    expect(screen.getByText('Closed: Resolved — “Certificate confirmed”.')).toBeTruthy();
    expect(screen.getByText('Resolved by Edwin Omario, Dec 8, 2026 01:00 PM: “Certificate confirmed”')).toBeTruthy();
  });

  it('assigns an application, notes it and shows its audit trail from its menu', async () => {
    await draw();
    await press('More for James Kato');
    expect(screen.getByText('Assigned to Edwin Omario.')).toBeTruthy();
    expect(screen.getByText('Note by Edwin Omario, Dec 8, 2026 12:00 PM: “Asked the police for the record”')).toBeTruthy();
    await press('Assign to Me');
    expect(mockActions.assign).toHaveBeenCalledWith('TCH-4');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Note'), 'Waiting on the police'));
    await press('Add Note');
    expect(mockActions.note).toHaveBeenCalledWith('TCH-4', 'Waiting on the police');
  });

  it('closes the review and opens the next application shown', async () => {
    await draw();
    expect(screen.getByText('App ID: TCH-2026-004324')).toBeTruthy();
    await press('Close review');
    expect(screen.getByText('App ID: TCH-2026-004327')).toBeTruthy();
  });

  it('hides the columns unticked in the Columns dialog', async () => {
    await draw();
    expect(screen.getByText('Qualification')).toBeTruthy();
    await press('Columns');
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Qualification' })));
    await press('Apply Columns');
    expect(screen.queryByText('Qualification')).toBeNull();
  });

  it('shows the period picked', async () => {
    await draw();
    await press('Period: Oct 1, 2026 – Oct 31, 2026. Tap to change');
    expect(screen.getByText('Showing 0–0 of 0 applications')).toBeTruthy();
  });

  it('saves the tab shown as CSV and reloads the hub on refresh', async () => {
    await draw();
    await press('Export');
    await settle();
    expect(mockSaveCsv).toHaveBeenCalledWith(expect.stringMatching(/^trust-and-safety-teacher-verification-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('TCH-1,TCH-2026-004321,Agnes Nakato'));
    await press('Refresh');
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('opens an application made on Maple’s uploaded document and says the AI didn’t review it', async () => {
    mockDocumentLink.mockResolvedValue('https://files.example/passport.pdf');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await draw();
    await press('Review Joan Akello');
    await tab(/^Activity/);
    expect(screen.getByText('Applied Oct 20, 2026, 08:00. The AI hasn’t reviewed it: a person checks the documents.')).toBeTruthy();
    await tab(/^Documents/);
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'National ID / Passport: passport.pdf' })));
    await settle();
    expect(mockDocumentLink).toHaveBeenCalledWith(42, 0);
    expect(open).toHaveBeenCalledWith('https://files.example/passport.pdf');
  });

  it('draws the phone version', async () => {
    await draw(false);
    expect(screen.getByText('AI-assisted review with human oversight.')).toBeTruthy();
    expect(screen.getAllByText('Agnes Nakato').length).toBeGreaterThan(0);
  });

  it('keeps the frame and says so when the hub doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load Trust & Safety.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
