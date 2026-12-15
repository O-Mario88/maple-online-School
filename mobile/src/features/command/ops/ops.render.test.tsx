/**
 * Maple Command's System Operations in a real build is the design's own page (OpsDesk / OpsPhone, frame and all) on
 * the readings from the Go API; every control goes to the API or shows what it holds: the window, moving an incident
 * on, its timeline, requeueing failed jobs, refresh, the playbook and the live rooms.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { OPS_API, type OpsApi } from './ops-sample';

const mockRefetch = jest.fn();
const mockActions = { advance: jest.fn(), retry: jest.fn() };
const mockWindows: string[] = [];
let mockQuery: { data?: OpsApi; isError: boolean } = { isError: false };
jest.mock('./ops-api', () => ({
  ...jest.requireActual('./ops-api'),
  useOpsPage: (w: string) => {
    mockWindows.push(w);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useOpsActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveOps } from './LiveOps';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveOps title="Operations" />, wide));
const press = (name: string | RegExp, role: 'button' | 'link' = 'button') => act(async () => fireEvent.press(screen.getAllByRole(role, { name })[0]));

describe('Maple Command’s System Operations on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: OPS_API, isError: false };
    mockWindows.length = 0;
    mockRefetch.mockReset().mockResolvedValue(undefined);
    mockToast.mockReset();
    mockActions.advance.mockReset().mockResolvedValue(undefined);
    mockActions.retry.mockReset();
  });

  it('draws the API’s figures, queues, rooms and incidents in the design', async () => {
    await draw();
    expect(screen.getByText('Monitor platform health, API performance, database, background jobs, and live class quality in real time.')).toBeTruthy();
    expect(screen.getByText('Operational')).toBeTruthy();
    expect(screen.getByText('2,460 req/s')).toBeTruthy();
    expect(screen.getByText('0.12%')).toBeTruthy();
    expect(screen.getAllByText('24,810').length).toBeGreaterThan(0);
    expect(screen.getByText('12 / 20')).toBeTruthy();
    expect(screen.getByText('transcription')).toBeTruthy();
    expect(screen.getByText('High API latency detected')).toBeTruthy();
    expect(screen.getByText('Physics - S5')).toBeTruthy();
    expect(screen.getByText('Oct 26, 14:32')).toBeTruthy();
  });

  it('asks the API for the window chosen', async () => {
    await draw();
    await press(/^Window: Last 24 hours/);
    expect(mockWindows.at(-1)).toBe('7d');
  });

  it('moves an incident on from its status and from its dialog, which shows its timeline', async () => {
    await draw();
    await press('INC-2041: Investigating. Move to next step');
    expect(mockActions.advance).toHaveBeenCalledWith('INC-2041');
    await press('Options for row 2');
    expect(screen.getByText('INC-2040: River job retry spike')).toBeTruthy();
    expect(screen.getByText('Investigating → Monitoring by Amina Kato, Oct 26, 15:05')).toBeTruthy();
    await press('Move to next step');
    expect(mockActions.advance).toHaveBeenLastCalledWith('INC-2040');
  });

  it('requeues the failed jobs, refreshes and shows the playbook and the rooms', async () => {
    await draw();
    await press('Retry failed: River Job Queues', 'link');
    expect(mockActions.retry).toHaveBeenCalled();
    await press('Refresh');
    expect(mockRefetch).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Metrics refreshed.');
    await press('Incident Playbook');
    expect(mockToast).toHaveBeenCalledWith('Playbook: who to page, how to fail over LiveKit, how to drain River queues.');
    await press('View All: Live Classes (Recent)', 'link');
    expect(mockToast).toHaveBeenLastCalledWith('The 2 most recent of 1,248 live rooms are listed.');
  });

  it('moves an incident on from the phone’s list', async () => {
    await draw(false);
    await press('High API latency detected, Investigating. Move to next step');
    expect(mockActions.advance).toHaveBeenCalledWith('INC-2041');
  });

  it('keeps the frame while the page loads or when it can’t', async () => {
    mockQuery = { isError: false };
    const { unmount } = await draw();
    expect(screen.getByText('System Operations, LiveKit Health & River Job Queues')).toBeTruthy();
    unmount();
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load System Operations.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
