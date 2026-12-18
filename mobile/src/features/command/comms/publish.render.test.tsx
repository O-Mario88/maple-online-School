import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Mary N.', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 3 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/communications/announcements',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveAnnouncements } from './LiveAnnouncements';
// eslint-disable-next-line import/first -- load after mocks
import { LiveBroadcasts } from './LiveBroadcasts';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiAnnouncementsPage, ApiBroadcastsPage } from './publish-data';

const SAMPLE_ANN: ApiAnnouncementsPage = {
  now: '2026-10-26T07:40:00Z',
  announcements: [
    {
      n: 1,
      id: 'ann-1',
      title: 'Term 3 Registration is Now Open',
      preview: "Register early to secure your child's place...",
      body: 'Register early.',
      audience: 'Students',
      category: 'Academic',
      category_icon: 'cap',
      status: 'Published',
      date: 'Oct 24, 2026\n10:00 AM',
      published_at: 'Oct 24, 2026, 10:00 AM by Mary N.',
      reach: 12_460,
      engagement: 28,
      clicks: 3520,
      priority: 'High',
      thumb: '/api/v1/site/assets/comms/ann-thumb-1.png',
    },
  ],
  totals: { all: 86, Published: 72, Scheduled: 6, Draft: 8, Archived: 0 },
  audience_sizes: { Students: 31_240, Parents: 18_620, Teachers: 3_480, 'School Administrators': 412 },
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
  figures: { reach: 42_560 },
  changes: { all: 42, published: 28, scheduled: 100 },
};

const SAMPLE_BC: ApiBroadcastsPage = {
  now: '2026-10-26T07:40:00Z',
  broadcasts: [
    {
      n: 1,
      id: 'bc-1',
      title: 'Term 3 Registration is Now Open',
      preview: "Register early to secure your child's place...",
      audience: 'Students',
      channels: ['Email', 'SMS'],
      status: 'Sent',
      when: 'Oct 24, 2026\n10:00 AM',
      reach: 12_460,
      open: 88,
      click: 24,
      thumb: '/api/v1/site/assets/comms/ann-thumb-1.png',
    },
  ],
  totals: { all: 124, Scheduled: 18, Sending: 3, Completed: 95, Failed: 8 },
  audience_sizes: { Students: 31_240, Parents: 18_620, Teachers: 3_480, 'School Administrators': 412 },
  schools: ['Green Valley Academy'],
  templates: [{ title: 'Term registration open', content: 'Registration for next term is now open.' }],
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
  figures: { messages: 1_200_000, open_rate: 86, click_rate: 24 },
  changes: { all: 28, messages: 42, open_rate: 12, click_rate: 8 },
};

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

async function renderDesk(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveAnnouncements and LiveBroadcasts', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders AnnouncementsDesk from the Go API and duplicates an announcement', async () => {
    const dup = { ...SAMPLE_ANN.announcements[0], id: 'ann-copy-1', n: 2, title: 'Term 3 Registration is Now Open (Copy)', status: 'Draft' as const, date: '—', reach: null, engagement: null, clicks: null };
    const afterDup: ApiAnnouncementsPage = { ...SAMPLE_ANN, announcements: [dup, ...SAMPLE_ANN.announcements], totals: { ...SAMPLE_ANN.totals, all: 87, Draft: 9 } };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/comms/announcements/') && req.method === 'GET') {
        return jsonResponse(SAMPLE_ANN, 200);
      }
      if (req.url.endsWith('/api/v1/command/comms/announcements/ann-1/duplicate/') && req.method === 'POST') {
        return jsonResponse({ announcement: dup, page: afterDup }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveAnnouncements />);
    expect(await screen.findByText('Announcement Details')).toBeTruthy();
    await fireEvent.press(screen.getByText('Duplicate'));
    expect(await screen.findAllByText('Term 3 Registration is Now Open (Copy)')).toBeTruthy();
  });

  it('renders BroadcastsDesk from the Go API and sends a broadcast from template', async () => {
    const sent = {
      n: 2,
      id: 'bc-new-1',
      title: 'Term registration open',
      preview: 'Registration for next term is now open.',
      audience: 'All Users' as const,
      channels: ['In-App Notification' as const],
      status: 'Sending' as const,
      when: 'Sending now',
      reach: 53_752,
      open: null,
      click: null,
      thumb: '/api/v1/site/assets/comms/ann-thumb-2.png',
    };
    const afterSend: ApiBroadcastsPage = { ...SAMPLE_BC, broadcasts: [sent, ...SAMPLE_BC.broadcasts], totals: { ...SAMPLE_BC.totals, all: 125, Sending: 4 } };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/comms/broadcasts/') && req.method === 'GET') {
        return jsonResponse(SAMPLE_BC, 200);
      }
      if (req.url.endsWith('/api/v1/command/comms/broadcasts/') && req.method === 'POST') {
        return jsonResponse({ broadcast: sent, page: afterSend }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveBroadcasts />);
    expect(await screen.findByText('Create Broadcast')).toBeTruthy();
    await fireEvent.press(screen.getByText('Use Template'));
    await fireEvent.press(screen.getByText('Send Broadcast'));
    expect(await screen.findByText('Term registration open')).toBeTruthy();
  });
});
