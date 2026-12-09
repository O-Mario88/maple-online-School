/**
 * Maple Command's Audit Logs in a real build is the design's own page (AuditDesk / AuditPhone, frame and all) on the
 * Go API: the log arrives masked, unmasking and exporting go to the API with the admin's reason, the export is saved
 * masked, the integrity check asks the API, the Columns dialog shows hidden columns, and the range asks for its days.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { AUDIT_API, type AuditApi } from './audit-sample';

const mockRefetch = jest.fn();
const mockActions = { reveal: jest.fn(), recordExport: jest.fn(), verify: jest.fn() };
const mockRanges: ({ from: string; to: string } | null)[] = [];
let mockQuery: { data?: AuditApi; isError: boolean } = { isError: false };
jest.mock('./audit-api', () => ({
  ...jest.requireActual('./audit-api'),
  useAuditPage: (days: { from: string; to: string } | null) => {
    mockRanges.push(days);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useAuditActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockSave = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSave(name, csv) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveAudit } from './LiveAudit';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveAudit title="Audit Logs" />, wide));
const press = (name: string | RegExp, which: 'first' | 'last' = 'first') =>
  act(async () => {
    const all = screen.getAllByRole('button', { name });
    fireEvent.press(which === 'first' ? all[0] : all[all.length - 1]);
  });
const reason = (text: string) => act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), text));
const settle = () => act(async () => undefined);

describe('Maple Command’s Audit Logs on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: AUDIT_API, isError: false };
    mockRanges.length = 0;
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSave.mockReset().mockResolvedValue(undefined);
    mockActions.reveal.mockReset().mockResolvedValue({ ...AUDIT_API, masked: false, events: AUDIT_API.events.map((e) => ({ ...e, email: e.email.replace('•••', '.n') })) });
    mockActions.recordExport.mockReset().mockResolvedValue(true);
    mockActions.verify.mockReset().mockResolvedValue({ ok: true, count: 301, last_hash: '9c0d11aa', broken_at: '' });
  });

  it('draws the API’s tiles and masked events, and the first event’s fuller record', async () => {
    await draw();
    expect(screen.getByText('24,832')).toBeTruthy();
    expect(screen.getByText('Audit Events (3)')).toBeTruthy();
    expect(screen.getByText('Changed role from Teacher to School Admin')).toBeTruthy();
    expect(screen.getByText('Oct 26, 2026, 14:32:18 (UTC+3)')).toBeTruthy();
    expect(screen.getAllByText(/ma•••@maple\.com/).length).toBeGreaterThan(0);
  });

  it('unmasks only once the reason is recorded, and masks again', async () => {
    await draw();
    await press('Unmask');
    await reason('Checking a role change complaint');
    await press('Reveal', 'last');
    await settle();
    expect(mockActions.reveal).toHaveBeenCalledWith(null, 'Checking a role change complaint');
    expect(screen.getAllByText(/ma\.n@maple\.com/).length).toBeGreaterThan(0);
    await press('Mask data');
    expect(screen.queryAllByText(/ma\.n@maple\.com/)).toHaveLength(0);
  });

  it('records an export with its reason, then saves the events masked', async () => {
    await draw();
    await press('Export');
    await reason('Quarterly access review');
    await press('Export', 'last');
    await settle();
    expect(mockActions.recordExport).toHaveBeenCalledWith('Quarterly access review', 3);
    expect(mockSave).toHaveBeenCalledWith(expect.stringMatching(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('Exported by Grace Admin'));
  });

  it('asks the API to check the chain and shows what it found', async () => {
    await draw();
    await press('Verify integrity');
    await settle();
    expect(mockActions.verify).toHaveBeenCalled();
    expect(screen.getByText('Chain verified: 301 records, last hash 9c0d11aa.')).toBeTruthy();
    expect(mockToast).toHaveBeenCalledWith('Integrity check passed. No record has been changed or removed.');
  });

  it('shows a hidden column once ticked in the Columns dialog', async () => {
    await draw();
    // The opened event's details always name its record hash; the column adds a second.
    expect(screen.getAllByText('Record hash')).toHaveLength(1);
    await press('Columns');
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Record hash' })));
    await press('Apply Columns');
    expect(screen.getAllByText('Record hash')).toHaveLength(2);
  });

  it('asks the API for the period chosen', async () => {
    await draw();
    expect(mockRanges.at(-1)).toBeNull();
    await press(/^Period: Oct 1, 2026 – Oct 31, 2026/);
    expect(mockRanges.at(-1)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('opens an event on the phone, and keeps the frame while the log can’t load', async () => {
    await draw(false);
    await press(/^Admin login David O\. • Authentication/);
    expect(screen.getByText('Audit Event')).toBeTruthy();
    expect(screen.getByText('log_2_5b33d0f1')).toBeTruthy();
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load the audit log.')).toBeTruthy();
  });
});
