import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/',
}));

// eslint-disable-next-line import/first -- load after mocks
import type { ApiParentHomeResponse } from './home-data';
// eslint-disable-next-line import/first -- load after mocks
import { LiveParentHome } from './LiveParentHome';

const mockPayload: ApiParentHomeResponse = {
  week_range: '20 – 26 Oct 2026',
  unread_notifications: 4,
  sidebar_books_art: '/api/v1/site/assets/parent-home/pdash-sidebar-promo.jpg',
  hero_books_art: '/api/v1/site/assets/parent-home/pdash-hero-books.jpg',
  children_profiles: [
    {
      id: 'mary',
      tabName: 'Mary N.',
      tabGrade: 'Primary 6',
      firstName: 'Mary',
      fullName: 'Mary N.',
      grade: 'Primary 6',
      school: 'Maple Online School',
      gradeAndSchool: 'Primary 6 • Maple Online School',
      claimSource: 'Platform Login Claim',
      claimToken: 'MPL-8821',
      admissionNo: 'MOS-2026-0184',
      avatar: '/api/v1/site/assets/parent-home/pdash-mary-avatar.jpg',
      heroPhoto: '/api/v1/site/assets/parent-home/pdash-hero-mary.jpg',
      statusBadge: 'Active Learner',
      weekSummaryTitle: 'A great week, Mary!',
      weekSummaryBody: 'Completed 8 of 9 activities.',
      overallCompletion: 89,
      achievementsCount: 3,
      weeklyDelta: '+12%',
      subjects: [{ id: 's1', subject: 'Mathematics', score: '86%', delta: '+14%', color: '#1D4ED8', bg: '#EFF6FF', icon: 'grid' }],
      teacherMessage: {
        heading: "A message from Mary's teacher",
        teacherName: 'Ms. Sarah N.',
        teacherRole: 'Mathematics Teacher',
        avatar: '/api/v1/site/assets/parent-home/teacher-home-sarah.png',
        duration: '0:00 / 0:20',
        quote: 'Great work this week!',
      },
      upcomingActivities: [],
      recentWork: [],
      achievements: [],
      homeTips: { subtitle: 'Support Mary at home.', items: ['Practice 10 minutes daily'] },
      continueReading: {
        title: 'Fractions and Decimals',
        meta: 'Mathematics • Chapter 3',
        progress: 0.68,
        percentLabel: '68%',
        thumb: '/api/v1/site/assets/parent-home/lib-c-fractions.png',
      },
      completedReading: [],
    },
  ],
  claimable_child: {
    id: 'amina',
    tabName: 'Amina K.',
    tabGrade: 'Senior 2',
    firstName: 'Amina',
    fullName: 'Amina K.',
    grade: 'Senior 2',
    school: "St. Mary's College Kisubi",
    gradeAndSchool: "Senior 2 • St. Mary's College Kisubi",
    claimSource: 'QR Code Claim',
    claimToken: 'A7K9M3D2',
    admissionNo: 'SMACK-2026-091',
    avatar: '/api/v1/site/assets/parent-home/host-tile-amina.jpg',
    heroPhoto: '/api/v1/site/assets/parent-home/host-tile-amina.jpg',
    statusBadge: 'Active Learner',
    weekSummaryTitle: 'Strong week, Amina!',
    weekSummaryBody: 'Consistent work.',
    overallCompletion: 92,
    achievementsCount: 5,
    weeklyDelta: '+15%',
    subjects: [],
    teacherMessage: {
      heading: "A message from Amina's teacher",
      teacherName: 'Mr. Peter',
      teacherRole: 'Physics Teacher',
      avatar: '/api/v1/site/assets/parent-home/teacher-home-peter.png',
      duration: '0:00 / 0:20',
      quote: 'Excellent lab work!',
    },
    upcomingActivities: [],
    recentWork: [],
    achievements: [],
    homeTips: { subtitle: 'Support Amina at home.', items: ['Review lab notes'] },
    continueReading: {
      title: 'Physics Basics',
      meta: 'Physics • Chapter 1',
      progress: 0.8,
      percentLabel: '80%',
      thumb: '/api/v1/site/assets/parent-home/lib-c-fractions.png',
    },
    completedReading: [],
  },
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveParentHome />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveParentHome', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved ParentHomeDesk from Go API and submits cross-school child claim', async () => {
    const calls: { url: string; method: string }[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      calls.push({ url: req.url, method: req.method });
      if (req.method === 'POST' && req.url.includes('/api/v1/family/home/claim/')) {
        return {
          ok: true,
          status: 200,
          json: async () => mockPayload.claimable_child,
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => mockPayload,
      } as Response;
    });

    await renderLive();

    expect(await screen.findByText('Welcome back, Mary!')).toBeTruthy();
    expect(screen.getByText('A great week, Mary!')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Add Child via QR code or platform claim'));
    expect(await screen.findByText('Link a Child Across Any Maple School')).toBeTruthy();

    await fireEvent.press(screen.getByText('Link Child'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/family/home/claim/'))).toBe(true);
    });
  });

  it('asks a parent with no linked child to link one instead of showing an error', async () => {
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    mockFetch.mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...mockPayload, children_profiles: [], claimable_child: undefined }),
    }) as Response);

    await renderLive();

    expect(await screen.findByText('No child linked yet')).toBeTruthy();
    expect(screen.queryByText(/Could not load/)).toBeNull();
    await fireEvent.press(screen.getByText('Link your child'));
    expect(router.push).toHaveBeenCalledWith('/claim-child');
  });

  it('leaves out the teacher message and reading cards a child has no records for', async () => {
    const child = mockPayload.children_profiles[0];
    const fromRecords = {
      ...child,
      teacherMessage: { heading: '', teacherName: '', teacherRole: '', avatar: '', duration: '', quote: '' },
      continueReading: { title: '', meta: '', progress: 0, percentLabel: '', thumb: '' },
      homeTips: { subtitle: '', items: [] },
    };
    mockFetch.mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...mockPayload, children_profiles: [fromRecords] }),
    }) as Response);

    await renderLive();

    expect(await screen.findByText('A great week, Mary!')).toBeTruthy();
    expect(screen.queryByText('Continue Reading')).toBeNull();
    expect(screen.queryByText('Home Learning Tips')).toBeNull();
    expect(screen.queryByLabelText(/voice message/i)).toBeNull();
  });
});
