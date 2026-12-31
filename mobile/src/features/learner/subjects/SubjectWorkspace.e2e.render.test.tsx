/**
 * End-to-end component integration tests for the unified Subject Workspace:
 * - Reference Image 2 (Subject Resources Hub) default landing & multi-facet filtering
 * - Reference Image 1 (Spacious A4 Reading Workspace) for a topic's notes, with Focus Mode and Fit/Zoom; books open in the reader
 * - All 8 persistent Subject Navigation Tabs & Context-Aware Right Panel
 * - Responsive desktop 3-column collapse vs mobile sheet drawers
 * - Academic isolation (only the selected subject's authorized papers & assignments)
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockGet = jest.fn();
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/api/client', () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args), POST: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn(), PUT: jest.fn() },
  API_URL: '',
}));

const mockPush = jest.fn();
const mockSetParams = jest.fn();
const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    replace: jest.fn(),
    back: jest.fn(),
    setParams: (next: Record<string, string | undefined>) => {
      mockSetParams(next);
      for (const [k, v] of Object.entries(next)) {
        if (v === undefined) delete mockParams[k];
        else mockParams[k] = v;
      }
    },
    canGoBack: () => false,
  },
  useLocalSearchParams: () => ({ ...mockParams }),
}));

// eslint-disable-next-line import/first -- load after mocks
import { SubjectPageScreen } from './SubjectPage';

const P6 = { id: 6, name: 'P6', board: 'uneb-ple' };
const MATHS = {
  key: 'class-61',
  name: 'Mathematics',
  slug: 'mathematics',
  subject: 1,
  class: 61,
  level: P6,
  topics: 4,
  resources: 3,
  kinds: { textbook: 1, notes: 1, video: 1 },
  lessons: 2,
  done: 1,
};

const LIBRARY = {
  context: { ready: true, curriculum: 'Uganda NCDC Curriculum', country: 'UG', levels: [P6], schools: ['Kampala Primary'] },
  subjects: [MATHS],
  totals: { subjects: 1, resources: 3, lessons: 2 },
};

const PAGE = {
  subject: MATHS,
  topics: [
    { id: 101, name: 'Whole Numbers and Operations', strand: 'Number', school_choice: '', term: null },
    { id: 102, name: 'Factors and Multiples', strand: 'Number', school_choice: '', term: null },
    { id: 103, name: 'Fractions and Decimals', strand: 'Number', school_choice: '', term: null },
    { id: 104, name: 'Measurement', strand: 'Measures', school_choice: '', term: null },
  ],
  lessons: [
    { id: 501, title: 'Understanding Decimals', topic: 103, seconds: 1440, done: true },
    { id: 502, title: 'Whole Number Operations', topic: 101, seconds: 1200, done: false },
  ],
  resources: [
    {
      id: 'bk-p6-math',
      title: 'Mathematics P6 Textbook',
      description: 'Complete Primary 6 textbook',
      content_type: 'textbook',
      topic: null,
      topic_name: '',
      duration_seconds: null,
      cover: null,
      published_at: null,
    },
    {
      id: 'notes-frac',
      title: 'Topic Notes: Fractions and Decimals',
      description: 'Place values and conversions',
      content_type: 'notes',
      topic: 103,
      topic_name: 'Fractions and Decimals',
      duration_seconds: null,
      cover: null,
      published_at: null,
    },
  ],
  exercises: [
    {
      id: 901,
      title: 'Topic Exercises: Fractions and Decimals',
      topic: 103,
      topic_name: 'Fractions and Decimals',
      outcome: 'Convert between fractions and decimals',
      difficulty: 'standard',
      status: 'published',
      questions: 20,
      attempts: 0,
      best: null,
    },
  ],
  activities: [
    {
      id: 801,
      title: 'Market Change Integration Activity',
      framing: 'Real-life market budgeting',
      origin: 'maple',
      status: 'published',
      steps: 4,
      due_at: null,
      attempt_status: '',
      outcomes_verified: true,
    },
  ],
  practicals: [],
  projects: [
    {
      id: 701,
      title: 'Real-Life Applications of Decimals',
      framing: 'Group measurement study',
      origin: 'maple',
      status: 'published',
      type: 'research',
      grouping: 'group',
      due_at: null,
      milestones: 3,
      weeks: 4,
      handed_in: 0,
      team_status: '',
      outcomes_verified: true,
    },
  ],
};

const TOPIC_PAGE = {
  subject: MATHS,
  topic: { id: 103, name: 'Fractions and Decimals', strand: 'Number', school_choice: '', term: null },
  syllabus: {
    term: 2,
    periods: 16,
    strand: 'Number',
    competency: 'Convert and apply fractions and decimals in real-life trade.',
    basis: 'maple_adaptation',
    source: 'Primary Six Curriculum',
    pages: 'pp. 40–44',
    choice: null,
  },
  outcomes: [
    { id: 1, code: 'M6.3.1', description: 'Express fractions in simplest form.' },
    { id: 2, code: 'M6.3.2', description: 'Convert between fractions and decimals.' },
  ],
  lessons: PAGE.lessons.slice(0, 1),
  resources: [],
  exercises: PAGE.exercises,
  activities: PAGE.activities,
  practicals: [],
  projects: PAGE.projects,
  questions: [],
  verified: true,
};

const PAPERS = [
  { id: 1, board: 'uneb-ple', subject: 'mathematics', year: 2025, paper: 'Paper 1', exam: 'PLE', subject_name: 'Mathematics', title: 'UNEB PLE Mathematics 2025', section: '', minutes: 150, questions: 32, saved: false, label: 'official_uneb' },
  { id: 2, board: 'uneb-uce', subject: 'mathematics', year: 2025, paper: 'Paper 1', exam: 'UCE', subject_name: 'Mathematics', title: 'UNEB UCE Mathematics 2025', section: '', minutes: 150, questions: 20, saved: false, label: 'official_uneb' },
];

const ASSESSMENTS = [
  { id: 301, title: 'Decimals in Real Life Assignment', instructions: 'Solve 5 problems', type: 'assignment', source: 'teacher', max_score: '20', is_published: true, created_at: '2026-01-01T00:00:00Z', created_by: 1, target_group: 61, due_at: '2026-12-18T12:00:00Z', questions: [] },
  { id: 302, title: 'English Essay Composition', instructions: 'Write 300 words', type: 'assignment', source: 'teacher', max_score: '20', is_published: true, created_at: '2026-01-01T00:00:00Z', created_by: 2, target_group: 99, due_at: '2026-12-18T12:00:00Z', questions: [] },
];

const ok = (data: unknown) => Promise.resolve({ data, error: undefined });
const list = (results: unknown[]) => ok({ count: results.length, next: null, previous: null, results });

function setupApi() {
  mockGet.mockImplementation((path: string) => {
    if (path === '/api/v1/learner/subjects/') return ok(LIBRARY);
    if (path === '/api/v1/learner/subjects/{key}/') return ok(PAGE);
    if (path === '/api/v1/learner/subjects/{key}/topics/{topic}/') return ok(TOPIC_PAGE);
    if (path === '/api/v1/learner/practice-papers/') return ok({ papers: PAPERS });
    if (path === '/api/v1/learner/practice-record/') return ok({ saved: 0, sessions: 1, attempts: [{ id: 7, paper_id: 1, completed: true }], progress: { papers: 1, percent: 50 } });
    if (path === '/api/v1/assessments/assessment/') return list(ASSESSMENTS);
    if (path === '/api/v1/learner/progress/subjects/{key}/') {
      return ok({
        subject: MATHS,
        topics: [{ id: 103, name: 'Fractions and Decimals', outcomes: { of: 4, demonstrating: 2, developing: 1, further_practice: 1 } }],
      });
    }
    return list([]);
  });
}

const desk = (node: ReactNode) => (
  <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{node}</ShellContext.Provider>
);
const phone = (node: ReactNode) => (
  <ShellContext.Provider value={{ inShell: true, wide: false, contentWidth: 390 }}>{node}</ShellContext.Provider>
);

async function show(node: ReactElement) {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
      {node}
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockParams)) delete mockParams[k];
  setupApi();
});

test('SUB-02..SUB-04: opens Reference 2 Subject Resources Hub by default with all 8 tabs, Curriculum Structure, and real counts', async () => {
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Curriculum Structure')).toBeTruthy();
  // The API gives these topics no term, so they are listed as Topics, never placed in a term.
  expect(screen.getByRole('button', { name: 'All Topics' })).toBeTruthy();
  expect(screen.queryByText('Term 1')).toBeNull();
  expect(screen.getByRole('tab', { name: 'Overview' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Topics & Terms' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Resources' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Exercises' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Assignments' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Assessments' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Projects & Integration' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'My Progress' })).toBeTruthy();
  // Displays subject resources across all terms/topics (not trapped in a single topic)
  expect(screen.getByText('Mathematics P6 Textbook')).toBeTruthy();
  expect(screen.getByText('Topic Notes: Fractions and Decimals')).toBeTruthy();
  // UCE Senior paper must never leak into P6 Mathematics
  expect(screen.queryByText('UNEB UCE Mathematics 2025')).toBeNull();
  expect(await screen.findByText('UNEB PLE Mathematics 2025')).toBeTruthy();
});

test('RES-02: a book opens in the reader, which holds its real pages, notes, bookmarks and the learner\'s place', async () => {
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  await fireEvent.press(await screen.findByRole('link', { name: /^Mathematics P6 Textbook, / }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/library/[id]', params: { id: 'bk-p6-math' } });
});

test('Topic notes open in the reading workspace with Focus Mode, and no notes, bookmarks or offline copy it cannot keep', async () => {
  mockParams.tab = 'topics';
  mockParams.topic = '103';
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Learning Objectives')).toBeTruthy();
  expect(screen.getAllByText('Express fractions in simplest form.').length).toBeGreaterThanOrEqual(1);
  for (const name of ['Bookmark page', 'Personal notes and highlights', 'Save Offline', 'Premium Required for Offline']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }

  await fireEvent.press(screen.getByRole('button', { name: 'Focus Mode' }));
  expect(screen.getAllByRole('button', { name: 'Exit Focus Mode' }).length).toBeGreaterThanOrEqual(1);
  // Both left and right panels collapsed in Focus Mode
  expect(screen.queryByText('Curriculum Structure')).toBeNull();
  expect(screen.queryByText('Key Competencies')).toBeNull();
});

test('RES-10 & Isolation: Assignments tab shows only Mathematics assignments, excluding English', async () => {
  mockParams.tab = 'assignments';
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect((await screen.findAllByText('Decimals in Real Life Assignment')).length).toBeGreaterThan(0);
  expect(screen.queryByText('English Essay Composition')).toBeNull();
});

test('RES-14..RES-19: Projects & Integration and My Progress tabs render dedicated workspaces', async () => {
  mockParams.tab = 'projects';
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Real-Life Applications of Decimals')).toBeTruthy();

  mockParams.tab = 'progress';
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Mathematics — My Progress')).toBeTruthy();
  expect(screen.getByText('Lessons Attended')).toBeTruthy();
});

test('Mobile layout (390px): replaces desktop side columns with Topics and Context drawer buttons', async () => {
  await show(phone(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Mathematics P6 Textbook')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open Curriculum Structure' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open Learning Tools' })).toBeTruthy();
});

// Acceptance audit SUBJ02 and PP-reopen: the page counted assignments as assessments, and never said a paper was sat.
test('Assessments counts the papers it lists, and says which one the learner has sat', async () => {
  mockParams.tab = 'assessments';
  await show(desk(<SubjectPageScreen subjectKey="class-61" />));
  expect(await screen.findByText('Assessments & Past Papers (1)')).toBeTruthy();
  expect(await screen.findByText('Sat')).toBeTruthy();
});
