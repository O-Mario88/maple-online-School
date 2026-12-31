import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
// The parent sidebar lists the parent's own menu (every page open here; a parent, not a learner).
jest.mock('@/lib/access/use-role', () => ({ useCanOpen: () => () => true, useOptionalCanOpen: () => () => true, useIsLearnerAccount: () => false }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/messages',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveParentMessages } from './LiveParentMessages';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiParentMessagesResponse } from './messages-data';

const mockPayload: ApiParentMessagesResponse = {
  me: {
    name: 'Mary N.',
    email: 'parent@maple.school',
    phone: '+256 772 345 678',
    mode: 'Parent Mode',
    avatar: '/api/v1/site/assets/parent/pp-mary.png',
    notifications: 3,
    unread_messages: 2,
  },
  children: [
    {
      id: 'daniel',
      student_user_id: 5,
      name: 'Daniel',
      level: 'O-Level',
      school: 'Maple Online School',
      avatar: '/api/v1/site/assets/parent/pp-daniel.png',
      active_term: 'Term 2, 2026',
    },
  ],
  threads: [
    {
      id: 'sarah',
      kind: 'teacher',
      name: 'Ms. Sarah N.',
      avatar: '/api/v1/site/assets/parent/pp-sarah.png',
      subject: 'Mathematics',
      child: 'Daniel (O-Level)',
      preview: 'Great progress...',
      preview_long: 'Great progress this week!',
      time: '10:24 AM',
      unread: 2,
      online: true,
    },
  ],
  messages_by_thread: {
    sarah: [{ id: 1, from: 'teacher', text: 'Hello Mrs. Mary! Daniel did very well.', time: '10:12 AM' }],
  },
  booking: {
    teacher: 'Ms. Sarah N.',
    types: ['Parent–Teacher Meeting', 'Progress Review'],
    range: 'Oct 27 – Oct 31, 2026',
    days: [{ dow: 'Tue', date: '28 Oct', year: 2026, slots: ['3:00 PM', '4:00 PM'] }],
    weeks: [{ range: 'Oct 27 – Oct 31, 2026', days: [{ dow: 'Tue', date: '28 Oct', year: 2026, slots: ['3:00 PM', '4:00 PM'] }] }],
    modes: [{ key: 'video', label: 'Video Call', icon: 'video' }],
  },
  meetings: [
    {
      id: 7,
      teacher: 'Ms. Sarah N.',
      subject: 'Mathematics',
      child: 'Daniel (O-Level)',
      meeting_type: 'Parent–Teacher Meeting',
      mode: 'video',
      when: 'Tue, 28 Oct 2026 • 3:00 PM',
      status: 'Confirmed',
      avatar: '/api/v1/site/assets/parent/pp-sarah.png',
    },
  ],
  announcements: [
    { id: 1, title: 'Term 2 Assessments Begin', body: 'Starts Monday.', date: '23 Oct 2026', icon: 'clock', tone: 'orange' },
  ],
  teachers: [{ name: 'Ms. Sarah N.', detail: 'Mathematics • Daniel (O-Level)', avatar: '/api/v1/site/assets/parent/pp-sarah.png' }],
  contacts: [
    { thread: 'sarah', name: 'Ms. Sarah N.', detail: 'Mathematics · class teacher', child: 'Daniel Mukasa', school: 'Maple Online School', avatar: '', teaches: true },
    { thread: 'new-9-5', name: 'Hope Atim', detail: 'Head teacher', child: 'Daniel Mukasa', school: 'Maple Online School', avatar: '', teaches: false },
  ],
  help_art: '/api/v1/site/assets/parent/pp-help-art.png',
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveParentMessages />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveParentMessages', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved MessagesDesk from Go API, sends a message, and books a meeting', async () => {
    const calls: { url: string; method: string }[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      calls.push({ url: req.url, method: req.method });
      if (req.method === 'POST' && req.url.includes('/threads/sarah/messages/')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({ id: 99, from: 'me', text: 'Thanks Ms. Sarah!', time: '10:30 AM' }),
        } as Response;
      }
      if (req.method === 'POST' && req.url.includes('/meetings/')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 88,
            teacher: 'Ms. Sarah N.',
            subject: 'Mathematics',
            child: 'Daniel (O-Level)',
            meeting_type: 'Parent–Teacher Meeting',
            mode: 'video',
            when: 'Tue, 28 Oct 2026 • 3:00 PM',
            status: 'Confirmed',
            avatar: '/api/v1/site/assets/parent/pp-sarah.png',
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => mockPayload,
      } as Response;
    });

    await renderLive();

    expect(await screen.findByText('Book a Meeting')).toBeTruthy();
    expect(screen.getByText('Hello Mrs. Mary! Daniel did very well.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Message Ms. Sarah N.'), 'Thanks Ms. Sarah!');
    await fireEvent.press(screen.getByLabelText('Send message'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/family/messages/threads/sarah/messages/'))).toBe(true);
    });

    await fireEvent.press(screen.getByText('Book Meeting'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/family/messages/meetings/'))).toBe(true);
    });
  });

  // Acceptance audit A26: New Message listed only the conversations already there.
  it('starts a conversation with somebody who has never written', async () => {
    const posts: { url: string; body: unknown }[] = [];
    let payload = mockPayload;
    mockFetch.mockImplementation(async (req: Request) => {
      if (req.method !== 'POST') return { ok: true, status: 200, json: async () => payload } as Response;
      posts.push({ url: req.url, body: JSON.parse(await req.text()) });
      return { ok: true, status: 201, json: async () => ({ id: 5, from: 'me', text: 'May we meet?', time: '9:00 AM', thread: 'dm-31' }) } as Response;
    });
    await renderLive();
    await fireEvent.press(await screen.findByText('New Message'));
    expect(screen.getByText('Daniel’s teachers at Maple Online School')).toBeTruthy();
    expect(screen.getByText('Mathematics · class teacher')).toBeTruthy();
    await fireEvent.press(screen.getByText('Hope Atim'));

    payload = {
      ...mockPayload,
      threads: [{ ...mockPayload.threads[0], id: 'dm-31', name: 'Hope Atim', subject: '', child: 'Daniel' }, ...mockPayload.threads],
      messages_by_thread: { ...mockPayload.messages_by_thread, 'dm-31': [{ id: 5, from: 'me', text: 'May we meet?', time: '9:00 AM' }] },
    };
    await fireEvent.changeText(screen.getByLabelText('Message Hope Atim'), 'May we meet?');
    await fireEvent.press(screen.getByLabelText('Send message'));

    await waitFor(() => expect(posts).toEqual([{ url: 'http://test-api/api/v1/family/messages/threads/new-9-5/messages/', body: { text: 'May we meet?' } }]));
    // The answer gave the conversation its address, and it stays open.
    await waitFor(() => expect(screen.getAllByText('May we meet?')).toHaveLength(1));
    expect(screen.getByLabelText('Message Hope Atim').props.value).toBe('');
  });

  it('says when there are no conversations and nobody to write to', async () => {
    mockFetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ ...mockPayload, threads: [], messages_by_thread: {}, teachers: [], contacts: [] }) }) as Response);
    await renderLive();
    expect(await screen.findByText(/No conversations yet/)).toBeTruthy();
    await fireEvent.press(screen.getByText('New Message'));
    expect(screen.getByText(/once their school has confirmed/)).toBeTruthy();
  });
});
