/**
 * The exam simulator in a real build, on a phone: it draws the design's exam on a practice paper from the
 * API, marks an answer as it is chosen, and offers the worked solution without a walkthrough video, since
 * Maple keeps none. With no practice papers it says so.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { components } from '@/lib/api/schema';

type ApiPaper = components['schemas']['PracticePaper'];

const mockPaper: ApiPaper = {
  id: 7,
  board: 'uneb-uce',
  subject: 'mathematics',
  year: 2023,
  paper: 'Paper 1',
  exam: 'UCE',
  subject_name: 'Mathematics',
  subject_short: 'Math',
  title: 'UCE Mathematics - 2023 Paper 1',
  short_title: 'UCE Math - 2023 Paper 1',
  section: 'Section A',
  sub: '',
  minutes: 90,
  questions: [1, 2].map((n) => ({
    n,
    text: `Question ${n}: find AC.`,
    figure_url: null,
    figure_label: '',
    options: ['7 cm', '8 cm', '10 cm', '12 cm'],
    answer: 2,
    domain: 'skills' as const,
    summary: 'The length of AC is 10 cm.',
    steps: [{ label: 'Use Pythagoras’ theorem:', math: 'AC² = AB² + BC²' }],
    scheme: { award: 'B1', answer: 'AC = 10 cm', notes: ['Units required.'] },
    topic: { title: 'Pythagoras’ Theorem', meta: 'S2 Mathematics' },
  })),
};

let mockPapers: { id: number }[] = [{ id: 7 }];

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ hasFeature: () => true }) }));
jest.mock('@/lib/learning/queries', () => ({
  usePracticePapers: () => ({ data: mockPapers, isSuccess: true, error: null }),
  usePracticePaper: (id: number | null) => ({ data: id === 7 ? mockPaper : undefined, error: null }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import PaperScreen from '@/app/(app)/learn/paper';

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <PaperScreen />
    </SafeAreaProvider>,
  );

describe('the exam simulator on a practice paper from the API', () => {
  beforeEach(() => {
    mockPapers = [{ id: 7 }];
  });

  it('opens the newest paper on its first question', async () => {
    await draw();
    expect(screen.getByText('UCE Math - 2023 Paper 1')).toBeTruthy();
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    expect(screen.getByText('Question 1: find AC.')).toBeTruthy();
  });

  it('marks an answer as it is chosen', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    expect(screen.getByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
    expect(screen.getByText('1 of 2 answered • 1 correct • 0 incorrect')).toBeTruthy();
  });

  it('offers the worked solution, with no walkthrough video to watch', async () => {
    await draw();
    expect(screen.queryByText(/Teacher Walkthrough/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'See the Worked Solution' }));
    expect(screen.getByText('Question 1')).toBeTruthy();
    expect(screen.getByText('AC² = AB² + BC²')).toBeTruthy();
  });

  it('says so when Maple has no practice papers yet', async () => {
    mockPapers = [];
    await draw();
    expect(screen.getByText('No practice papers yet')).toBeTruthy();
  });
});
