import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();
const mockGet = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/family/academics',
}));

// eslint-disable-next-line import/first -- load after mocks
import type { ApiParentAcademicsResponse } from './academics-data';
// eslint-disable-next-line import/first -- load after mocks
import { LiveParentAcademics } from './LiveParentAcademics';

const mockPayload: ApiParentAcademicsResponse = {
  me: {
    name: 'Mary N.',
    email: 'parent@maple.school',
    phone: '+256 772 345 678',
    mode: 'Parent Mode',
    avatar: '/api/v1/site/assets/parent/pp-mary.png',
    notifications: 3,
    unread_messages: 3,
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
    {
      id: 'grace',
      student_user_id: 7,
      name: 'Grace',
      level: 'Primary 6',
      school: 'Green Valley School',
      avatar: '/api/v1/site/assets/parent/pp-grace.png',
      active_term: 'Term 2, 2026',
    },
  ],
  selected_child_id: 'daniel',
  term: 'Term 2, 2026',
  available_terms: ['Term 2, 2026', 'Term 1, 2026'],
  subjects: [
    { subject: 'Mathematics', score: 86, delta: 12, tone: 'blue', icon: 'calculator' },
    { subject: 'English', score: 82, delta: 8, tone: 'red', icon: 'book' },
  ],
  homework: [
    { id: 1, title: 'Maths Worksheet', topic: 'Algebra – Fractions', subject: 'Mathematics', due: 'Today', date: 'Today', status: 'Due Today', tone: 'blue', icon: 'doc' },
  ],
  grades: [
    { id: 2, assessment: 'Mathematics Test 1', title: 'Mathematics Test', topic: 'Algebra', subject: 'Mathematics', score: 92, grade: 'A', date: '24 Oct', tone: 'blue', icon: 'doc' },
  ],
  teacher_notes: [
    { id: 3, teacher: 'Ms. Sarah N.', role: 'Mathematics Teacher', avatar: '/api/v1/site/assets/parent/pp-sarah.png', duration: '0:20', text: 'Great work on the algebra test!', date: '24 Oct' },
  ],
  feedback: {
    title: 'Mathematics Test 1',
    topic: 'Algebra – Fractions',
    status: 'Graded',
    score: '92%',
    date: '24 Oct',
    duration: '0:20',
    text: 'Good understanding of fractions.',
    paper: '/api/v1/site/assets/parent/pp-paper.png',
  },
  report_card: { id: 10, title: 'Term 1 Report Card', year: 'Academic Year 2026', status: 'Published', date: '15 Sept 2026', size: '2.0 MB' },
  past_reports: [{ id: 11, term: 'Term 3, 2025', size: '2.1 MB' }],
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveParentAcademics />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveParentAcademics', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved Academics view from Go API and triggers report card download', async () => {
    const calls: string[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      const url = req.url;
      calls.push(url);
      if (url.includes('/report-cards/10/download/')) {
        return {
          ok: true,
          status: 200,
          text: async () => 'MAPLE ONLINE SCHOOL — OFFICIAL TERM REPORT CARD',
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => mockPayload,
      } as Response;
    });

    await renderLive();

    expect(await screen.findByText('Term 1 Report Card')).toBeTruthy();
    expect(screen.getByText('Ms. Sarah N.')).toBeTruthy();
    expect(screen.getByText('86%')).toBeTruthy();

    fireEvent.press(screen.getByText('Download Report Card'));

    await waitFor(() => {
      expect(calls.some((u) => u.includes('/api/v1/family/academics/report-cards/10/download/'))).toBe(true);
    });
  });

  // Edwin, 17 Dec 2026: the child's Skill Tree is a tab after Report Cards, read for the selected child's account.
  it("opens the selected child's Skill Tree in a tab after Report Cards", async () => {
    mockFetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => mockPayload }) as Response);
    mockGet.mockResolvedValue({ data: undefined, error: { detail: 'That learner isn’t one of yours.' } });

    await renderLive();
    await screen.findByText('Term 1 Report Card');
    fireEvent.press(screen.getAllByText('Skill Tree').at(-1)!);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/v1/learners/{id}/progress/', { params: { path: { id: 5 } } });
    });
  });
});
