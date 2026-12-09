/**
 * Maple Command's Security dashboard in a real build is the design's own page (SecurityDesk / SecurityPhone, frame and
 * all) on the Go API; every control goes to the API or saves what it holds: the range, containing and resolving an
 * alert, running the tenant audit, refresh and the report.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { SECURITY_API, type SecurityApi } from './security-sample';

const mockRefetch = jest.fn();
const mockActions = { advance: jest.fn(), runAudit: jest.fn() };
const mockRanges: ({ from: string; to: string } | null)[] = [];
let mockQuery: { data?: SecurityApi; isError: boolean } = { isError: false };
jest.mock('./security-api', () => ({
  ...jest.requireActual('./security-api'),
  useSecurityPage: (days: { from: string; to: string } | null) => {
    mockRanges.push(days);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useSecurityActions: () => mockActions,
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
import { LiveSecurity } from './LiveSecurity';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveSecurity title="Security" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name })[0]));

describe('Maple Command’s Security dashboard on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: SECURITY_API, isError: false };
    mockRanges.length = 0;
    mockRefetch.mockReset().mockResolvedValue(undefined);
    mockToast.mockReset();
    mockSave.mockReset().mockResolvedValue(undefined);
    mockActions.advance.mockReset();
    mockActions.runAudit.mockReset();
  });

  it('draws the API’s tiles, alerts, audit and feeds in the design', async () => {
    await draw();
    expect(screen.getByText('Security Incidents, RLS Tenant Audit & Escalations')).toBeTruthy();
    expect(screen.getByText('1,248')).toBeTruthy();
    expect(screen.getByText('6 admins without 2FA')).toBeTruthy();
    expect(screen.getByText('CTA-118 • Bright Future → Hope International • Oct 26, 13:40')).toBeTruthy();
    expect(screen.getByText('Every tenant table must enforce row-level security and leak nothing across schools. Last run: Today, 06:00 (scheduled).')).toBeTruthy();
    expect(screen.getByText('Updated user role • Oct 26 14:32')).toBeTruthy();
    expect(screen.getByText('7 days remaining')).toBeTruthy();
    expect(screen.getByText('Account & Access • L2')).toBeTruthy();
  });

  it('contains an open alert and resolves a contained one with the note given', async () => {
    await draw();
    await press('Contain');
    expect(mockActions.advance).toHaveBeenCalledWith('CTA-118', undefined);
    await press('Resolve');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Token revoked; tenant told'));
    await act(async () => fireEvent.press(screen.getAllByRole('button', { name: 'Resolve' }).at(-1)!));
    expect(mockActions.advance).toHaveBeenLastCalledWith('CTA-116', 'Token revoked; tenant told');
  });

  it('runs the audit, refreshes and saves the report through the API', async () => {
    await draw();
    await press('Run Audit');
    expect(mockActions.runAudit).toHaveBeenCalled();
    await press('Refresh');
    expect(mockRefetch).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Security signals refreshed.');
    await press('Export');
    expect(mockSave).toHaveBeenCalledWith(expect.stringMatching(/^security-report-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('Alert,CTA-118'));
  });

  it('asks the API for the period chosen', async () => {
    await draw();
    expect(mockRanges.at(-1)).toBeNull();
    await press(/^Period: Oct 1, 2026 – Oct 31, 2026/);
    expect(mockRanges.at(-1)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('keeps the frame and says so while the page can’t load', async () => {
    mockQuery = { isError: true };
    await draw(false);
    expect(screen.getByText('Could not load the Security dashboard.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });

  it('draws the phone page with the same controls', async () => {
    await draw(false);
    expect(screen.getByText('Alerts, tenant isolation, privacy requests and escalations.')).toBeTruthy();
    await press('Contain');
    expect(mockActions.advance).toHaveBeenCalledWith('CTA-118', undefined);
  });
});
