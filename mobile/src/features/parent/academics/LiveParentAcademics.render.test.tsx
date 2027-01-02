import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();
const mockGet = jest.fn();
// A child with no class yet has no promotion card, so these tests are about the rest of the page.
const mockNoClass = { data: undefined, error: { code: 'no_class' } };

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
  api: { GET: (path: string, ...rest: unknown[]) => (path.endsWith('/promotion/') ? Promise.resolve(mockNoClass) : mockGet(path, ...rest)) },
}));
const mockSave = jest.fn();
jest.mock('@/lib/files/save-file', () => ({ saveFile: (...args: unknown[]) => mockSave(...args) }));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, didJustFinish: false }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/family/academics',
  useIsFocused: () => true,
}));

// eslint-disable-next-line import/first -- load after mocks
import { router } from 'expo-router';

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
    { id: 1, title: 'Maths Worksheet', topic: 'Algebra – Fractions', subject: 'Mathematics', due: 'Today', date: 'Today', status: 'Due Today', tone: 'blue', icon: 'doc', teacher: '', instructions: '' },
  ],
  grades: [
    { id: 2, assessment: 'Mathematics Test 1', title: 'Mathematics Test', topic: 'Algebra', subject: 'Mathematics', score: 92, grade: 'A', date: '24 Oct', tone: 'blue', icon: 'doc', teacher: '', comment: 'Good understanding of fractions.', paper: '', voice: '', voice_seconds: 0 },
  ],
  teacher_notes: [
    { id: 3, teacher: 'Ms. Sarah N.', role: 'Mathematics Teacher', avatar: '/api/v1/site/assets/parent/pp-sarah.png', duration: '0:20', text: 'Great work on the algebra test!', date: '24 Oct' },
  ],
  feedback: {
    grade_id: 2,
    title: 'Mathematics Test 1',
    topic: 'Algebra – Fractions',
    status: 'Graded',
    score: '92%',
    date: '24 Oct',
    duration: '0:20',
    text: 'Good understanding of fractions.',
    paper: '/api/v1/site/assets/parent/pp-paper.png',
    voice: '',
    voice_seconds: 0,
  },
  report_card: { id: 10, title: 'Term 1 Report Card', year: 'Academic Year 2026', status: 'Published', date: '15 Sept 2026', size: '2.0 MB', file: '/api/v1/family/report-cards/10.pdf' },
  past_reports: [{ id: 11, term: 'Term 3, 2025', size: '2.1 MB', file: '/api/v1/family/report-cards/11.pdf' }],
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
    mockGet.mockReset().mockResolvedValue({ data: { child: 'Daniel', results: [] } });
    mockSave.mockReset();
    (router.push as jest.Mock).mockClear();
  });

  it('renders approved Academics view from Go API and triggers report card download', async () => {
    const calls: string[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      const url = req.url;
      calls.push(url);
      if (url.includes('/report-cards/10.pdf')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(4),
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

    await fireEvent.press(screen.getByText('Download Report Card'));

    await waitFor(() => {
      expect(calls.some((u) => u.includes('/api/v1/family/report-cards/10.pdf'))).toBe(true);
    });
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith('term-1-report-card.pdf', expect.anything(), 'application/pdf'));
  });

  // Fault A25: what the teachers set, and how to help with it, was shown on no page.
  it('shows how to help with what was set on the Overview, for the child who is open', async () => {
    mockFetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => mockPayload }) as Response);
    const set = { id: 7, subject: 'Mathematics', skill: 'Profit', resource_kind: 'exercise', resource_title: 'Profit and Loss Exercise', effort_minutes: 10, due_on: '2030-01-01', home_action: '', parent_prompt: 'Ask about one thing you sold.', topic: 'Profit', review_on: '', before_percent: null, set_together: 'a', state: 'assigned', teacher: 'Tessa Nakimuli', actions: [] };
    mockGet.mockResolvedValue({ data: { child: 'Daniel', results: [set], improved: [] } });
    await renderLive();

    expect(await screen.findByText('Helping Daniel with Mathematics')).toBeTruthy();
    expect(screen.getByText('Ask about one thing you sold.')).toBeTruthy();
    expect(mockGet).toHaveBeenCalledWith('/api/v1/parent/children/{id}/study-support/', { params: { path: { id: 5 } } });
    await fireEvent.press(screen.getByRole('tab', { name: 'Assignments' }));
    expect(screen.queryByText('Helping Daniel with Mathematics')).toBeNull();
  });

  // Audit finding F-015: the page opens the child's own work, and never a learner's page a parent can't use.
  it('opens a real child’s mark and homework, and says what isn’t there', async () => {
    const real: ApiParentAcademicsResponse = {
      ...mockPayload,
      term: 'Term 3, 2026',
      available_terms: ['Term 3, 2026'],
      subjects: [{ subject: 'Mathematics', score: 60, delta: null, tone: 'blue', icon: 'calculator' }],
      homework: [{ ...mockPayload.homework[0], title: 'Next worksheet', teacher: 'Ms. Achieng', instructions: 'Show your working.' }],
      grades: [{ ...mockPayload.grades[0], id: 9, assessment: 'Algebra test', teacher: 'Ms. Achieng', comment: 'Check question 4.', voice: '/media/v', voice_seconds: 75 }],
      teacher_notes: [],
      feedback: { ...mockPayload.feedback, grade_id: 9, title: 'Algebra test', paper: '', duration: '1:15', text: 'Check question 4.', voice: '/media/v', voice_seconds: 75 },
      report_card: { id: 0, title: 'Term 3, 2026 Report Card', year: 'Academic Year 2026', status: 'Not published yet', date: '', size: '', file: '' },
      past_reports: [],
    };
    mockFetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => real }) as Response);
    await renderLive();

    expect(await screen.findByText('No earlier report cards on Maple.')).toBeTruthy();
    expect(screen.getByText('No teacher has written yet.')).toBeTruthy();
    expect(screen.getByText('60%')).toBeTruthy();
    expect(screen.queryByLabelText('Marked script with the teacher\'s notes')).toBeNull();
    await fireEvent.press(screen.getByText('Download Report Card'));
    expect(mockSave).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('View Full Feedback'));
    expect(await screen.findByText('What the teacher said')).toBeTruthy();
    expect(screen.getByText('Marked by')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close'));
    await fireEvent.press(screen.getByText('Next worksheet'));
    expect(await screen.findByText('Show your working.')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  // Edwin, 17 Dec 2026: the child's Skill Tree is a tab after Report Cards, read for the selected child's account.
  it("opens the selected child's Skill Tree in a tab after Report Cards", async () => {
    mockFetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => mockPayload }) as Response);
    mockGet.mockResolvedValue({ data: undefined, error: { detail: 'That learner isn’t one of yours.' } });

    await renderLive();
    await screen.findByText('Term 1 Report Card');
    await fireEvent.press(screen.getAllByText('Skill Tree').at(-1)!);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/v1/learners/{id}/progress/', { params: { path: { id: 5 } } });
    });
  });
});
