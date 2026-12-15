/**
 * Maple Command's Messages in a real build is the design's own inbox (MessagesDesk / MessagesPhone, frame and all) on
 * the Go API: the tiles, tabs and conversations come from the API; writing, reacting, reading, starting, archiving,
 * muting, tasks and meetings go to the API; calls, adding people and attachments say they aren't connected and claim
 * nothing; and the range asks for its days.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { MESSAGES_API, type MessagesApi } from './messages-sample';

const mockRefetch = jest.fn();
const mockActions = { start: jest.fn(), write: jest.fn(), react: jest.fn(), read: jest.fn(), archive: jest.fn(), mute: jest.fn(), task: jest.fn(), meet: jest.fn() };
const mockRanges: ({ from: string; to: string } | null)[] = [];
let mockQuery: { data?: MessagesApi; isError: boolean } = { isError: false };
jest.mock('./messages-api', () => ({
  ...jest.requireActual('./messages-api'),
  useMessagesPage: (days: { from: string; to: string } | null) => {
    mockRanges.push(days);
    return { ...mockQuery, refetch: mockRefetch };
  },
  useMessageActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Amina Kato', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveMessages } from './LiveMessages';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveMessages title="Communications" />, wide));
const press = (name: string | RegExp, which: 'first' | 'last' = 'first') =>
  act(async () => {
    const all = screen.getAllByRole('button', { name });
    fireEvent.press(which === 'first' ? all[0] : all[all.length - 1]);
  });
const write = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getByLabelText(label, { exact: true }), text));
const settle = () => act(async () => undefined);

describe('Maple Command’s Messages on the design’s own inbox', () => {
  beforeEach(() => {
    mockQuery = { data: MESSAGES_API, isError: false };
    mockRanges.length = 0;
    mockRefetch.mockReset().mockResolvedValue({ isError: false });
    Object.values(mockActions).forEach((f) => f.mockReset());
    mockToast.mockReset();
  });

  it('draws the API’s tiles, conversations and the first one’s messages and people in the Command frame', async () => {
    await draw();
    expect(screen.getAllByText('12,842').length).toBeGreaterThan(0);
    expect(screen.getByText('reach 42,560 users')).toBeTruthy();
    expect(screen.getAllByText('Green Valley Academy').length).toBeGreaterThan(0);
    expect(screen.getByText('Good morning team!')).toBeTruthy();
    expect(screen.getByText('Amina Kato (You)')).toBeTruthy();
    expect(screen.getByText('Created Oct 10, 2026 by Mary N.')).toBeTruthy();
  });

  it('writes in the open conversation and reacts through the API', async () => {
    mockActions.write.mockResolvedValue({ ref: 't1' });
    await draw();
    await write('Message', 'See you at ten.');
    await press('Send message');
    await settle();
    expect(mockActions.write).toHaveBeenCalledWith('t1', 'See you at ten.');
    await press('👍 2');
    expect(mockActions.react).toHaveBeenCalledWith('t1', 101, '👍');
  });

  it('marks an unread conversation read through the API when it is opened', async () => {
    await draw();
    await press(/^Sarah Namulindwa,/);
    expect(mockActions.read).toHaveBeenCalledWith('t4');
    await press(/^Maple Support,/);
    expect(mockActions.read).toHaveBeenCalledTimes(1);
  });

  it('starts a conversation through the API and opens it', async () => {
    mockActions.start.mockResolvedValue({ ref: 't-new' });
    await draw();
    await press('New Message');
    await write('Reason', 'Hope International: the timetable is ready');
    await press('Start Conversation', 'last');
    await settle();
    expect(mockActions.start).toHaveBeenCalledWith('Hope International: the timetable is ready');
    expect(mockToast).toHaveBeenLastCalledWith('Conversation with Hope International started.');
  });

  it('archives, mutes, sets a task and books a meeting through the API, sending no invitations', async () => {
    mockActions.archive.mockResolvedValue({ archived: true });
    mockActions.mute.mockResolvedValue({ muted: true });
    mockActions.task.mockResolvedValue({ ref: 't1' });
    mockActions.meet.mockResolvedValue({ starts_at: '2026-10-27T07:00:00Z', minutes: 45 });
    await draw();
    await press('Archive conversation');
    await settle();
    expect(mockActions.archive).toHaveBeenCalledWith('t1', true);
    expect(mockToast).toHaveBeenLastCalledWith('Green Valley Academy archived. Find it under Archived.');
    await press('Mute Notifications');
    await settle();
    expect(mockActions.mute).toHaveBeenCalledWith('t1', true);
    await press('Create Task');
    await write('Reason', 'Review the plan by Friday');
    await press('Create Task', 'last');
    await settle();
    expect(mockActions.task).toHaveBeenCalledWith('t1', 'Review the plan by Friday');
    await press('Schedule Meeting');
    await settle();
    expect(mockActions.meet).toHaveBeenCalledWith('t1');
    expect(mockToast).toHaveBeenLastCalledWith('Meeting booked for Oct 27, 10:00 AM (45 min) and kept with the conversation. No invites or call link were sent.');
  });

  it('says calls, adding people and attachments aren’t connected, and claims none of them', async () => {
    await draw();
    await press('Start video call');
    await press('Start voice call');
    await press('Add people');
    await press('Attach a file');
    const said = mockToast.mock.calls.flat().join(' ');
    expect(said).toContain('no call was started');
    expect(said).not.toMatch(/LiveKit|Calling|calendar invite/);
    expect(Object.values(mockActions).every((f) => f.mock.calls.length === 0)).toBe(true);
  });

  it('asks for a chosen range’s days', async () => {
    await draw();
    await press(/^Period: Oct 1, 2026/);
    expect(mockRanges.at(-1)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('draws the phone inbox from the API', async () => {
    await draw(false);
    expect(screen.getAllByRole('button', { name: /^Green Valley Academy,/ }).length).toBeGreaterThan(0);
  });

  it('keeps the frame and offers to try again when the inbox doesn’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the messages.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
