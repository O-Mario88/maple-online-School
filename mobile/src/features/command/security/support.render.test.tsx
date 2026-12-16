/**
 * Maple Command's Support & Escalations in a real build is the design's own desk (SupportDesk / SupportPhone, frame
 * and all) on the Go API: the tiles, tabs and tickets come from the API; escalating, noting, reassigning and closing
 * go to the API and say only what it did; View User lists the requester's tickets; Export saves the tickets shown;
 * refresh reloads; and the range asks for its days.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { SUPPORT_API, type SupportApi } from './support-sample';

const mockRefetch = jest.fn();
const mockActions = { escalate: jest.fn(), note: jest.fn(), reassign: jest.fn(), close: jest.fn() };
const mockRanges: ({ from: string; to: string } | null)[] = [];
let mockQuery: { data?: SupportApi; isError: boolean } = { isError: false };
jest.mock('./support-api', () => ({
  ...jest.requireActual('./support-api'),
  useSupportPage: (days: { from: string; to: string } | null) => {
    mockRanges.push(days);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useSupportActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Amina Kato', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockSave = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSave(name, csv) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveSupport } from './LiveSupport';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveSupport title="Support & Escalations" />, wide));
const press = (name: string | RegExp, which: 'first' | 'last' = 'first') =>
  act(async () => {
    const all = screen.getAllByRole('button', { name });
    fireEvent.press(which === 'first' ? all[0] : all[all.length - 1]);
  });
const write = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getByLabelText(label), text));
const settle = () => act(async () => undefined);
const changed = (status: string, assignee: string) => Promise.resolve({ ref: 'TK-20261026-001', status, assignee });

describe('Maple Command’s Support & Escalations on the design’s own desk', () => {
  beforeEach(() => {
    mockQuery = { data: SUPPORT_API, isError: false };
    mockRanges.length = 0;
    mockRefetch.mockReset().mockResolvedValue({ isError: false });
    Object.values(mockActions).forEach((f) => f.mockReset());
    mockSave.mockReset().mockResolvedValue(undefined);
    mockToast.mockReset();
  });

  it('draws the API’s tiles, tabs, tickets and the open ticket’s details in the Command frame', async () => {
    await draw();
    expect(screen.getByText('Support & Escalations')).toBeTruthy();
    expect(screen.getByText('4h 12m')).toBeTruthy();
    expect(screen.getByText('4.7 / 5')).toBeTruthy();
    expect(screen.getAllByText('Cannot join live class').length).toBeGreaterThan(0);
    expect(screen.getByText('197.210.12.5 (Kampala, Uganda)')).toBeTruthy();
    expect(screen.getByText('Amina Kato')).toBeTruthy();
  });

  it('shows the conversation kept with the ticket and its length', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Conversation (4)' })));
    expect(screen.getByText(/Agnes Nakato: Student is unable to join/)).toBeTruthy();
  });

  it('escalates through the API and says who has the ticket now', async () => {
    mockActions.escalate.mockReturnValue(changed('Escalated', 'Daniel K.'));
    await draw();
    await press('Escalate to L2');
    await settle();
    expect(mockActions.escalate).toHaveBeenCalledWith('TK-20261026-001', 'L2');
    expect(mockToast).toHaveBeenCalledWith('TK-20261026-001 escalated to L2: Daniel K. has it now.');
  });

  it('adds a note, reassigns and closes through the API without claiming a survey was sent', async () => {
    mockActions.note.mockReturnValue(changed('Open', 'Alex R.'));
    mockActions.reassign.mockReturnValue(changed('In Progress', 'Daniel K.'));
    mockActions.close.mockReturnValue(changed('Resolved', 'Alex R.'));
    await draw();
    await press('Add Note');
    await write('Reason', 'Called the school.');
    await press('Add Note', 'last');
    await settle();
    expect(mockActions.note).toHaveBeenCalledWith('TK-20261026-001', 'Called the school.');
    await press('Reassign');
    await settle();
    expect(mockToast).toHaveBeenCalledWith('TK-20261026-001 reassigned to Daniel K..');
    await press('Close Ticket');
    await write('Reason', 'Token renewed; the learner joined.');
    await press('Close Ticket', 'last');
    await settle();
    expect(mockActions.close).toHaveBeenCalledWith('TK-20261026-001', 'Token renewed; the learner joined.');
    expect(mockToast).toHaveBeenLastCalledWith('TK-20261026-001 resolved. The resolution is kept with the ticket.');
    expect(mockToast.mock.calls.flat().join(' ')).not.toMatch(/survey|paged|notified/i);
  });

  it('lists the requester’s tickets for View User', async () => {
    await draw();
    await press('View User');
    expect(screen.getByDisplayValue('agnes.nakato@gmail.com')).toBeTruthy();
    expect(mockToast).toHaveBeenCalledWith('Showing every ticket from Agnes Nakato.');
  });

  it('saves the tickets shown, refreshes, and asks for a chosen range’s days', async () => {
    await draw();
    await press('Export');
    await settle();
    expect(mockSave).toHaveBeenCalledWith(expect.stringMatching(/^support-tickets-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('TK-20261020-011'));
    await press('Refresh');
    await settle();
    expect(mockRefetch).toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Tickets refreshed.');
    await press(/^Period: Oct 1, 2026/);
    expect(mockRanges.at(-1)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('reads phone cards by the words they show', async () => {
    await draw(false);
    expect(screen.getAllByRole('button', { name: /^Cannot join live class/ }).length).toBeGreaterThan(0);
  });

  it('keeps the frame and offers to try again when the desk doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the support desk.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
