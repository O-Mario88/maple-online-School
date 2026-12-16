/**
 * The Subject Library on the learner's own records: with no class or set-up it asks them to set up their
 * learning; otherwise it shows their class, its counts and subjects as the API gives them, the subject's
 * books from the main library, its past papers from the past papers page's own list and its recorded lessons,
 * and every card opens on the page Maple already has for it (the reader, the exam simulator, the lesson
 * player, the past papers page and the Video Lessons page).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockGet = jest.fn();
jest.mock('@/lib/api/client', () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args), POST: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn(), PUT: jest.fn() },
  API_URL: '',
}));

const mockPush = jest.fn();
const mockSetParams = jest.fn();
const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), setParams: (...a: unknown[]) => mockSetParams(...a), canGoBack: () => false },
  useLocalSearchParams: () => mockParams,
}));

// eslint-disable-next-line import/first -- the screens must load after the mocks above
import { SubjectLibraryScreen } from './SubjectLibrary';
// eslint-disable-next-line import/first -- as above
import { SubjectPageScreen } from './SubjectPage';

const P5 = { id: 31, name: 'P5', board: 'uneb-ple' };
const MATHS = { key: 'class-12', name: 'Mathematics', slug: 'mathematics', subject: 4, class: 12, level: P5, topics: 2, resources: 1, kinds: { textbook: 1 }, lessons: 2, done: 1 };
const SCIENCE = { key: 'subject-6', name: 'Integrated Science', slug: 'integrated-science', subject: 6, class: null, level: P5, topics: 0, resources: 0, kinds: {}, lessons: 0, done: 0 };
const LIBRARY = {
  context: { ready: true, curriculum: 'UNEB', country: 'UG', levels: [P5], schools: ['Kampala Hill School'] },
  subjects: [MATHS, SCIENCE],
  totals: { subjects: 2, resources: 1, lessons: 2 },
};
const PAGE = {
  subject: MATHS,
  topics: [
    { id: 70, name: 'Fractions' },
    { id: 71, name: 'Decimals' },
  ],
  lessons: [
    { id: 501, title: 'Halves and Quarters', topic: 70, seconds: 600, done: true },
    { id: 502, title: 'Adding Decimals', topic: 71, seconds: 0, done: false },
  ],
  resources: [{ id: 'b-1', title: 'Fractions Made Easy', description: '', content_type: 'textbook', topic: 70, topic_name: 'Fractions', duration_seconds: null, cover: null, published_at: null }],
};
const paper = (id: number, board: string, subject: string) => ({ id, board, subject, year: 2023, paper: 'Paper 1', exam: 'PLE', subject_name: 'Mathematics', title: `PLE ${subject} ${2023 - id}`, section: '', minutes: 150, questions: 30, saved: false });
// One paper of the class's exam in Mathematics, one of another exam: only the first is the subject's.
const PAPERS = [paper(1, 'uneb-ple', 'mathematics'), paper(2, 'uneb-uce', 'mathematics')];

const ok = (data: unknown) => Promise.resolve({ data, error: undefined });
const list = (results: unknown[]) => ok({ count: results.length, next: null, previous: null, results });

function answer(library: unknown) {
  mockGet.mockImplementation((path: string) => {
    if (path === '/api/v1/learner/subjects/') return ok(library);
    if (path === '/api/v1/learner/subjects/{key}/') return ok(PAGE);
    if (path === '/api/v1/learner/practice-papers/') return ok({ papers: PAPERS });
    return list([]);
  });
}

const desk = (node: ReactNode) => <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{node}</ShellContext.Provider>;

async function show(node: React.ReactElement) {
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockParams)) delete mockParams[k];
});

test('a learner with no class or set-up is asked to set up their learning', async () => {
  answer({ context: { ready: false, curriculum: '', country: '', levels: [], schools: [] }, subjects: [], totals: { subjects: 0, resources: 0, lessons: 0 } });
  await show(<SubjectLibraryScreen />);
  expect(await screen.findByText("Let's personalize your learning")).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Set up my learning' }));
  expect(mockPush).toHaveBeenCalledWith('/get-started');
});

test("on a phone the library counts the class's resources, papers and lessons, and a subject opens on its page", async () => {
  answer(LIBRARY);
  await show(<SubjectLibraryScreen />);
  expect(await screen.findByText('YOUR CLASS • PRIMARY 5')).toBeTruthy();
  expect(await screen.findByLabelText('Past Papers: 1')).toBeTruthy();
  expect(screen.getByLabelText('Total Resources: 4')).toBeTruthy();
  expect(screen.getByLabelText('Video Lessons: 2')).toBeTruthy();
  expect(screen.getByLabelText('Digital Books: 1')).toBeTruthy();
  expect(screen.getByText('4 resources')).toBeTruthy();
  expect(screen.getByRole('progressbar', { name: '1 of 2 recorded lessons attended' })).toBeTruthy();
  // Each control is read by the words it shows (WCAG 2.5.3), so voice control finds it by what is on screen.
  await fireEvent.press(screen.getByRole('link', { name: 'Mathematics 4 resources' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/subjects/[key]', params: { key: 'class-12' } });
});

test('on a desk the first subject opens beside the list: its book opens in the reader and its past paper on the past papers page', async () => {
  answer(LIBRARY);
  await show(desk(<SubjectLibraryScreen />));
  expect(await screen.findByText('Digital Books (1)')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Book' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/library/[id]', params: { id: 'b-1' } });
  expect(screen.getByRole('button', { name: '1 Digital Book' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Past Papers' }));
  expect(mockSetParams).toHaveBeenCalledWith({ tab: 'papers', topic: undefined });
  await fireEvent.press(screen.getByRole('button', { name: /^Integrated Science 0 resources$/ }));
  expect(mockSetParams).toHaveBeenCalledWith({ subject: 'subject-6', tab: undefined, topic: undefined, q: undefined, page: undefined });
  await fireEvent.press(await screen.findByRole('button', { name: 'Start Lesson' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/lesson', params: { id: '502' } });
});

test("the Past Papers tab lists the subject's exam papers, each opening in the exam simulator", async () => {
  answer(LIBRARY);
  mockParams.tab = 'papers';
  await show(desk(<SubjectLibraryScreen />));
  expect(await screen.findByText('Past Papers (1)')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: /^PLE mathematics 2022 PLE 2023 · Paper 1 · 150 min · 30 questions/ }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/paper', params: { id: '1' } });
  expect(screen.queryByRole('link', { name: /^PLE mathematics 2021/ })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'All past papers' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/past-papers' });
});

test('a subject workspace plays its recorded lessons, opens the Video Lessons page and opens a topic from its curriculum tree', async () => {
  answer(LIBRARY);
  mockParams.tab = 'videos';
  await show(<SubjectPageScreen subjectKey="class-12" />);
  expect(await screen.findByText('Recorded Lessons (2)')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'Halves and Quarters Recorded lesson · Fractions · 10 min Attended' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/lesson', params: { id: '501' } });
  await fireEvent.press(screen.getByRole('button', { name: 'Open Video Lessons' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/lessons', params: { subject: 'Mathematics' } });
  mockParams.tab = 'topics';
  await show(<SubjectPageScreen subjectKey="class-12" />);
  // On a phone the workspace's curriculum tree opens in a sheet; picking a topic opens it.
  await fireEvent.press(await screen.findByRole('button', { name: 'Open Curriculum Structure' }));
  await fireEvent.press(await screen.findByRole('link', { name: /^Topic 1: Fractions, / }));
  expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({ topic: '70' }));
});
