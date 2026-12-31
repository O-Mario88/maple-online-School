/**
 * Past papers in a real build, laid out as the past papers designs: the Exam Resources hero, exam chips,
 * search and filters, and each practice paper the API serves with its board, year, paper, time and
 * marks, opening in the exam simulator. The learner saves papers with the bookmark and sees their own
 * record: saved papers, practice history, recent practice and progress. Downloads wait for Premium's
 * offline learning, so they stay out. With no papers it says so.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import type { components } from '@/lib/api/schema';

type ApiSummary = components['schemas']['PracticePaperList']['papers'][number];

type ApiRecord = components['schemas']['PracticeRecord'];

const mockPaper = (id: number, exam: string, subject: string, year: number, paper = 'Paper 1', saved = false): ApiSummary => ({
  id,
  board: `uneb-${exam.toLowerCase()}`,
  subject: subject.toLowerCase(),
  year,
  paper,
  exam,
  subject_name: subject,
  title: `${exam} ${subject} - ${year} ${paper}`,
  section: 'Section A',
  minutes: 150,
  questions: 40,
  marks: 40,
  saved,
  label: 'unclassified',
  source: '',
  permitted_use: 'unrecorded',
});

const attempt = (id: number, paperId: number, title: string, percent: number, completed: boolean, at: string) => ({ id, paper_id: paperId, mode: 'practice' as const, title, answered: 40, correct: 30, total: 40, percent, completed, at, score: 30, out_of: 40, written: 0, to_mark: false, withdrawn: false, withdrawn_at: null });
const RECORD: ApiRecord = {
  saved: 1,
  sessions: 3,
  attempts: [
    attempt(3, 7, 'UCE Mathematics - 2023 Paper 1', 76, true, '2026-03-24T10:24:00Z'),
    attempt(2, 8, 'UCE Physics - 2022 Paper 1', 42, false, '2026-03-23T16:15:00Z'),
    attempt(1, 8, 'UCE Physics - 2022 Paper 1', 60, true, '2026-03-20T09:00:00Z'),
  ],
  progress: { papers: 2, percent: 68 },
};
const NO_RECORD: ApiRecord = { saved: 0, sessions: 0, attempts: [], progress: { papers: 0, percent: null } };

let mockPapers: { data?: ApiSummary[]; isPending: boolean; error: Error | null } = { isPending: false, error: null };
let mockRecord: { data?: ApiRecord; isPending: boolean; error: Error | null } = { data: RECORD, isPending: false, error: null };
const mockPush = jest.fn();
const mockSave = jest.fn();

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
let mockUploaded: components['schemas']['SchoolPaper'][] = [];
const mockSaveUploaded = jest.fn();
const mockLink = jest.fn();
jest.mock('@/lib/learning/queries', () => ({
  useSchoolPapers: () => ({ data: mockUploaded, error: null }),
  useSaveSchoolPaper: () => ({ mutate: mockSaveUploaded }),
  schoolPaperLink: (id: number) => mockLink(id),
  usePracticePapers: () => mockPapers,
  usePracticeRecord: () => mockRecord,
  useSavePracticePaper: () => ({ mutate: mockSave, isPending: false, error: null }),
}));
let mockQuery: { subject?: string } = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockQuery,
  router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import PastPapersScreen from '@/app/(app)/learn/past-papers';

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const draw = (wrap: (page: ReactNode) => ReactNode = (page) => page) => render(<SafeAreaProvider initialMetrics={frame}>{wrap(<PastPapersScreen />)}</SafeAreaProvider>);
const desktop = (page: ReactNode) => <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{page}</ShellContext.Provider>;

describe('a paper the learner’s teacher uploaded', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockPapers = { data: [mockPaper(7, 'UCE', 'Mathematics', 2023)], isPending: false, error: null };
    mockUploaded = [{ id: 7, kind: 'mock', exam: 'Mock', board: 'School', subject_name: 'Physics', level: 'S4', year: 2025, paper: 'Paper 2', minutes: 90, marks: 80, school: 'Maple Practice School', teacher: 'Tessa Auma', added_at: '2026-12-31T08:00:00Z', file: 'PDF', saved: false }];
  });
  afterEach(() => {
    mockUploaded = [];
  });

  it('is listed with the rest as its teacher’s, and opens its file instead of the exam simulator', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockLink.mockResolvedValue('http://api.test/file?sig=1');
    await draw();
    expect(screen.getByText('Mock Physics 2025')).toBeTruthy();
    expect(screen.getByText('From Tessa Auma')).toBeTruthy();
    expect(screen.getAllByText('Start Practice')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Open Paper'));
    expect(mockLink).toHaveBeenCalledWith(7);
    expect(open).toHaveBeenCalledWith('http://api.test/file?sig=1');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('is saved on its own, never as Maple’s paper of the same number', async () => {
    mockSave.mockClear();
    await draw();
    await fireEvent.press(screen.getByLabelText('Save Mock Physics 2025'));
    expect(mockSaveUploaded.mock.calls[0][0]).toEqual({ id: 7, on: true });
    expect(mockSave).not.toHaveBeenCalled();
  });
});

describe('past papers asked for by subject', () => {
  beforeEach(() => {
    mockPapers = { data: [mockPaper(7, 'UCE', 'Mathematics', 2023), mockPaper(8, 'UCE', 'Physics', 2022)], isPending: false, error: null };
  });
  afterEach(() => {
    mockQuery = {};
  });

  it('lists that subject’s papers, and every paper when it has none', async () => {
    mockQuery = { subject: 'Physics' };
    const { unmount } = await draw();
    expect(screen.getAllByText('Start Practice')).toHaveLength(1);
    await unmount();
    mockQuery = { subject: 'Agriculture' };
    await draw();
    expect(screen.getAllByText('Start Practice')).toHaveLength(2);
  });
});

describe('past papers on a phone', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSave.mockClear();
    mockRecord = { data: RECORD, isPending: false, error: null };
    mockPapers = {
      data: [mockPaper(7, 'UCE', 'Mathematics', 2023, 'Paper 1', true), mockPaper(8, 'UCE', 'Physics', 2022), mockPaper(9, 'PLE', 'Integrated Science', 2022, 'Paper 2')],
      isPending: false,
      error: null,
    };
  });

  it('opens with the Exam Resources hero', async () => {
    await draw();
    expect(screen.getByText('Past Papers')).toBeTruthy();
    expect(screen.getByText('Real exam papers, marked as you go.')).toBeTruthy();
    expect(screen.getByText('Mark schemes')).toBeTruthy();
  });

  it("does not call the papers real where some are samples or Maple's own", async () => {
    mockPapers = { ...mockPapers, data: [{ ...mockPaper(7, 'UCE', 'Mathematics', 2023), label: 'sample' }] };
    await draw();
    expect(screen.getByText('Exam-style papers, marked as you go.')).toBeTruthy();
    expect(screen.queryByText('Real exam papers, marked as you go.')).toBeNull();
    expect(screen.getAllByText('Maple practice').length).toBeGreaterThan(0);
    expect(screen.queryByText('UNEB')).toBeNull();
  });

  it('shows each paper with its subject, board, year, and labelled paper, time and marks, and no downloads', async () => {
    await draw();
    expect(screen.getByText('UCE Mathematics 2023')).toBeTruthy();
    expect(screen.getAllByText('UNEB')).toHaveLength(3);
    expect(screen.getAllByText('Time')).toHaveLength(3);
    expect(screen.getAllByText('Marks')).toHaveLength(3);
    expect(screen.getAllByText('2 h 30 min')).toHaveLength(3);
    expect(screen.getAllByText('40')).toHaveLength(3);
    expect(screen.queryByText(/Download|Go Premium/)).toBeNull();
  });

  it('saves a paper from its bookmark, and unsaves a saved one', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Save UCE Physics 2022' }));
    expect(mockSave).toHaveBeenCalledWith({ id: 8, on: true }, expect.anything());
    await fireEvent.press(screen.getByRole('button', { name: 'Remove UCE Mathematics 2023 from saved papers' }));
    expect(mockSave).toHaveBeenCalledWith({ id: 7, on: false }, expect.anything());
  });

  it('narrows the list to the saved papers, and back', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'My Saved Papers (1)' }));
    expect(screen.getByText('UCE Mathematics 2023')).toBeTruthy();
    expect(screen.queryByText('UCE Physics 2022')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'My Saved Papers (1)' }));
    expect(screen.getByText('UCE Physics 2022')).toBeTruthy();
  });

  it('explores the papers by year from Explore More', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'By Year' }));
    await fireEvent.press(screen.getByRole('button', { name: '2023' }));
    expect(screen.getByText('UCE Mathematics 2023')).toBeTruthy();
    expect(screen.queryByText('UCE Physics 2022')).toBeNull();
  });

  it("shows the learner's own record: saved papers, history, recent practice and progress", async () => {
    await draw();
    expect(screen.getByText('Your Past Papers')).toBeTruthy();
    expect(screen.getByText('1 item')).toBeTruthy();
    expect(screen.getByText('3 sessions')).toBeTruthy();
    // Each entry is read by the words it shows (WCAG 2.5.3).
    expect(screen.getByRole('button', { name: 'Saved Papers 1 item' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Practice History 3 sessions' })).toBeTruthy();
    expect(screen.getByText('Recent Practice')).toBeTruthy();
    expect(screen.getByText('UCE Mathematics 2023 – P1')).toBeTruthy();
    expect(screen.getByText(/^Finished 24 Mar, .* · 30 of 40$/)).toBeTruthy();
    expect(screen.getByText(/^In progress · 23 Mar, /)).toBeTruthy();
    expect(screen.getByText('68%')).toBeTruthy();
    expect(screen.getByText('Past paper performance (last 2)')).toBeTruthy();
  });

  it('lists every attempt in Practice History, and opens a paper again from Recent Practice', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: /Practice History/ }));
    expect(screen.getByText(/^Finished 20 Mar, /)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continue: UCE Physics 2022 – P1' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/paper', params: { id: '8' } });
  });

  // Acceptance audit A45: a finished paper only offered a new sitting, and a withdrawn one said there was no such paper.
  it('opens the answers of a finished paper, and of one Maple has withdrawn', async () => {
    const [done, left] = RECORD.attempts;
    mockRecord = { data: { ...RECORD, attempts: [done, { ...left, withdrawn: true, withdrawn_at: '2026-03-29T09:00:00Z' }] }, isPending: false, error: null };
    await draw();
    expect(screen.getByText('Withdrawn by Maple on 29 Mar. Your answers are kept.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See Answers: UCE Mathematics 2023 – P1' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/paper', params: { id: '7', attempt: '3' } });
    await fireEvent.press(screen.getByRole('button', { name: 'See Answers: UCE Physics 2022 – P1' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/paper', params: { id: '8', attempt: '2' } });
  });

  it('leaves out recent practice and progress before the first attempt', async () => {
    mockRecord = { data: NO_RECORD, isPending: false, error: null };
    await draw();
    expect(screen.getByText('0 sessions')).toBeTruthy();
    expect(screen.queryByText('Recent Practice')).toBeNull();
    expect(screen.queryByText('Your Progress')).toBeNull();
  });

  it('starts a paper in the exam simulator', async () => {
    await draw();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Start Practice' })[0]);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/paper', params: { id: '7' } });
  });

  it('filters by exam with chips for the exams it has', async () => {
    await draw();
    expect(screen.queryByText('UACE')).toBeNull();
    await fireEvent.press(screen.getByText('Primary (PLE)'));
    expect(screen.queryByText('UCE Mathematics 2023')).toBeNull();
    expect(screen.getByText('PLE Integrated Science 2022')).toBeTruthy();
  });

  it('searches by subject, year or paper', async () => {
    await draw();
    await fireEvent.changeText(screen.getByLabelText('Search by subject, year or paper'), 'physics');
    expect(screen.queryByText('UCE Mathematics 2023')).toBeNull();
    expect(screen.getByText('UCE Physics 2022')).toBeTruthy();
  });

  it('filters by year from the filter button, and resets', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Filters' }));
    await fireEvent.press(screen.getByRole('button', { name: '2023' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('UCE Mathematics 2023')).toBeTruthy();
    expect(screen.queryByText('UCE Physics 2022')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search by subject, year or paper'), 'biology');
    expect(screen.getByText('No papers match')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByText('UCE Physics 2022')).toBeTruthy();
  });

  it('says so when Maple has no papers yet, and points to the Library', async () => {
    mockPapers = { data: [], isPending: false, error: null };
    await draw();
    expect(screen.getByText('No past papers yet')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the Library' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/library');
  });

  it('says when the papers could not load', async () => {
    mockPapers = { isPending: false, error: new Error('Could not load the practice papers.') };
    await draw();
    expect(screen.getByText('Could not load the practice papers.')).toBeTruthy();
  });
});

describe('past papers on a desktop', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSave.mockClear();
    mockRecord = { data: RECORD, isPending: false, error: null };
    mockPapers = { data: [mockPaper(7, 'UCE', 'Mathematics', 2023, 'Paper 1', true), mockPaper(8, 'UCE', 'Physics', 2022)], isPending: false, error: null };
  });

  it('has the Library side menu, with only the entries Maple has something behind', async () => {
    await draw(desktop);
    await fireEvent.press(screen.getByRole('link', { name: 'All Resources' }));
    expect(mockPush).toHaveBeenLastCalledWith('/learn/library');
    await fireEvent.press(screen.getByRole('link', { name: 'Textbooks & eBooks' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/library', params: { type: 'E-books' } });
    await fireEvent.press(screen.getByRole('link', { name: 'Practice & Quizzes' }));
    expect(mockPush).toHaveBeenLastCalledWith('/learn/paper');
    expect(screen.queryByText(/Mark Schemes|Revision Notes|Downloaded|Go Premium|Upgrade Now/)).toBeNull();
  });

  it('saves from the table and shows the record beside it, with no download or menu buttons', async () => {
    await draw(desktop);
    await fireEvent.press(screen.getByRole('button', { name: 'Save UCE Physics 2022' }));
    expect(mockSave).toHaveBeenCalledWith({ id: 8, on: true }, expect.anything());
    expect(screen.getByText('Your Past Papers')).toBeTruthy();
    expect(screen.getByText('Your Progress')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download|More actions/ })).toBeNull();
  });

  it('lays the papers out in the design table under the Library crumbs', async () => {
    await draw(desktop);
    for (const head of ['Past Paper', 'Board', 'Year', 'Duration', 'Marks', 'Actions']) expect(screen.getByText(head)).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Library' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/library');
  });

  it('filters by a year chosen from its menu', async () => {
    await draw(desktop);
    await fireEvent.press(screen.getByRole('button', { name: 'Year: All' }));
    await fireEvent.press(screen.getByRole('button', { name: '2022' }));
    expect(screen.queryByText('UCE Mathematics 2023')).toBeNull();
    expect(screen.getByRole('button', { name: 'Year: 2022' })).toBeTruthy();
  });

  it('keeps a study tip beside the list until it is closed', async () => {
    await draw(desktop);
    expect(screen.getByText('Study Tip')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close the study tip' }));
    expect(screen.queryByText('Study Tip')).toBeNull();
  });
});
