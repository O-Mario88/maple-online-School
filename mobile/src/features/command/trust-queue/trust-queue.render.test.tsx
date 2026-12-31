/**
 * Maple Command's Trust, Safety & Teacher Verification Queue in a real build is the design's own page (TrustQueueDesk /
 * TrustQueuePhone, frame and all) on the queue from the Go API; every control goes to the API or saves what it says:
 * decisions, approving the ticked applications, the filters, an application's menu, the export and its documents.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { TRUST_QUEUE_API, type TrustQueueApi } from './trust-queue-sample';

const mockRefetch = jest.fn();
const mockActions = { decide: jest.fn(), approve: jest.fn(), assign: jest.fn(), note: jest.fn() };
const mockDocumentLink = jest.fn();
let mockQuery: { data?: TrustQueueApi; isError: boolean } = { isError: false };
jest.mock('./trust-queue-api', () => ({
  ...jest.requireActual('./trust-queue-api'),
  useTrustQueuePage: () => ({ ...mockQuery, refetch: mockRefetch }),
  useTrustQueueActions: () => mockActions,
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
import { LiveTrustQueue } from './LiveTrustQueue';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveTrustQueue title="Verification Queue" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const settle = () => act(async () => undefined);

describe('Maple Command’s Verification Queue on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: TRUST_QUEUE_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    mockDocumentLink.mockReset();
    Object.values(mockActions).forEach((f) => f.mockReset());
    mockActions.decide.mockResolvedValue({ said: 'done' });
    mockActions.assign.mockResolvedValue(undefined);
    mockActions.note.mockResolvedValue(undefined);
  });

  it('draws the API’s tiles, applications and Sarah’s AI read in the design', async () => {
    await draw();
    expect(screen.getByText('Trust, Safety & Teacher Verification Queue')).toBeTruthy();
    expect(screen.getByText('18% from last month')).toBeTruthy();
    expect(screen.getAllByText('Sarah Namubiru').length).toBeGreaterThan(0);
    expect(screen.getByText('Showing 1–3 of 3 applications')).toBeTruthy();
    expect(screen.getByText('High Confidence')).toBeTruthy();
    expect(screen.getByText('sarah_id.pdf')).toBeTruthy();
  });

  it('sends a decision to the API and says what it did', async () => {
    await draw();
    await press('Approve & Activate');
    await settle();
    expect(mockActions.decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'APP-2026-00123' }), 'approve', undefined);
    expect(mockToast).toHaveBeenCalledWith('done');
  });

  it('asks for a reason before rejecting and sends it', async () => {
    await draw();
    await press('Reject');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Certificates could not be confirmed'));
    await press('Reject');
    await settle();
    expect(mockActions.decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'APP-2026-00123' }), 'reject', 'Certificates could not be confirmed');
  });

  it('approves the ticked applications through the API', async () => {
    mockActions.approve.mockResolvedValue('1 approved. 1 skipped: they have open checks or were made on Maple, and need a person to look.');
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Select row 1' })));
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Select row 2' })));
    await press('Approve Selected');
    await settle();
    expect(mockActions.approve).toHaveBeenCalledWith(['APP-2026-00123', 'APP-2026-00121']);
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('1 skipped'));
  });

  it('filters the queue by country', async () => {
    await draw();
    await press('Filters');
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Kenya' })));
    await press('Apply Filters');
    expect(screen.getByText('Showing 1–2 of 2 applications')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeTruthy();
    // The table numbers the applications it shows, not their places in the whole queue.
    expect(screen.queryByText('4')).toBeNull();
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
  });

  it('assigns an application, notes it and shows its audit trail from its menu', async () => {
    await draw();
    await press('More for Grace Achieng');
    expect(screen.getByText('Assigned to Edwin Omario.')).toBeTruthy();
    expect(screen.getByText('Note by Edwin Omario, Dec 8, 2026 12:00 PM: “Asked the issuer to confirm the ID”')).toBeTruthy();
    await press('Assign to Me');
    expect(mockActions.assign).toHaveBeenCalledWith('APP-2026-00121');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Note'), 'Waiting on the issuer'));
    await press('Add Note');
    expect(mockActions.note).toHaveBeenCalledWith('APP-2026-00121', 'Waiting on the issuer');
  });

  it('saves the queue shown as CSV', async () => {
    await draw();
    await press('Export');
    await settle();
    expect(mockSaveCsv).toHaveBeenCalledWith(expect.stringMatching(/^verification-queue-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('APP-2026-00123,Sarah Namubiru'));
  });

  it('says plainly that Maple kept no copy of a screened applicant’s document', async () => {
    await draw();
    await press('National ID / Passport sarah_id.pdf Verified');
    expect(mockToast).toHaveBeenCalledWith('Maple kept the AI pre-screen’s result for sarah_id.pdf, not the file itself.');
  });

  it('shows an application made on Maple’s document checks and opens its uploaded document', async () => {
    mockDocumentLink.mockResolvedValue('https://files.example/passport.pdf');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await draw();
    await press('Review Joan Akello');
    expect(screen.getByText('Document Checks')).toBeTruthy();
    // Nobody has opened it, so it isn't called verified (acceptance audit A92).
    await press('National ID / Passport passport.pdf Not checked yet');
    await settle();
    expect(mockDocumentLink).toHaveBeenCalledWith(42, 0);
    expect(open).toHaveBeenCalledWith('https://files.example/passport.pdf');
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('draws the phone version', async () => {
    await draw(false);
    expect(screen.getByText('Verification Queue')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Sarah Namubiru .*Mathematics/ })).toBeTruthy();
  });

  it('keeps the frame and says so when the queue doesn’t load, or is empty', async () => {
    mockQuery = { isError: true };
    const { unmount } = await draw();
    expect(screen.getByText('Could not load the verification queue.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
    unmount();
    mockQuery = { data: { ...TRUST_QUEUE_API, applications: [] }, isError: false };
    await draw();
    expect(screen.getByText('No teacher applications are waiting.')).toBeTruthy();
  });
});
