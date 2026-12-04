/**
 * Past papers in a real build, laid out as the past papers designs: the Exam Resources hero, exam chips,
 * search and filters, and each practice paper the API serves with its board, year, paper, time and
 * marks, opening in the exam simulator. Saved papers, downloads, practice history, recent practice and
 * progress have no record in Maple, so they stay out. With no papers it says so.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import type { components } from '@/lib/api/schema';

type ApiSummary = components['schemas']['PracticePaperList']['papers'][number];

const mockPaper = (id: number, exam: string, subject: string, year: number, paper = 'Paper 1'): ApiSummary => ({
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
});

let mockPapers: { data?: ApiSummary[]; isPending: boolean; error: Error | null } = { isPending: false, error: null };
const mockPush = jest.fn();

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/learning/queries', () => ({ usePracticePapers: () => mockPapers }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import PastPapersScreen from '@/app/(app)/learn/past-papers';

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const draw = (wrap: (page: ReactNode) => ReactNode = (page) => page) => render(<SafeAreaProvider initialMetrics={frame}>{wrap(<PastPapersScreen />)}</SafeAreaProvider>);
const desktop = (page: ReactNode) => <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{page}</ShellContext.Provider>;

describe('past papers on a phone', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockPapers = {
      data: [mockPaper(7, 'UCE', 'Mathematics', 2023), mockPaper(8, 'UCE', 'Physics', 2022), mockPaper(9, 'PLE', 'Integrated Science', 2022, 'Paper 2')],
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

  it('shows each paper with its subject, board, year, paper, time and marks, and nothing Maple has no record of', async () => {
    await draw();
    expect(screen.getByText('UCE Mathematics 2023')).toBeTruthy();
    expect(screen.getByText('Mathematics')).toBeTruthy();
    expect(screen.getAllByText('UNEB')).toHaveLength(3);
    expect(screen.getAllByText('2 h 30 min')).toHaveLength(3);
    expect(screen.getAllByText('40')).toHaveLength(3);
    expect(screen.queryByText(/Saved Papers|Download|Recent Practice|Your Progress|Practice History/)).toBeNull();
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
    mockPapers = { data: [mockPaper(7, 'UCE', 'Mathematics', 2023), mockPaper(8, 'UCE', 'Physics', 2022)], isPending: false, error: null };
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
