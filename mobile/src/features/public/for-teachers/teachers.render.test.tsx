/**
 * The For Teachers page in a real build: the design's page on the content Maple stored. Until Maple
 * stores its page the built-in one claims no teacher's words, earnings or video.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BUILT_IN_TEACHERS, type TeachersPage } from './teachers';

let mockTeachers: TeachersPage | null | undefined = null;

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('./teachers-api', () => ({ useSiteTeachers: () => mockTeachers }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: 'signedOut', user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/teachers',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import TeachersScreen from '@/app/teachers';

const STORED: TeachersPage = {
  ...BUILT_IN_TEACHERS,
  headline: { lead: 'Teach live, sell subjects', pre: 'and ', accent: 'get paid on Maple' },
  photo: { uri: 'http://api.test/teachers-hero.png' },
  highlights: ['Reach global learners'],
  features: [{ icon: 'building', title: 'Your Storefront', body: 'Showcase your expertise' }],
  why: { title: 'Why teach on Maple?', items: [{ icon: 'target', title: 'Bigger Reach', body: 'Uganda and beyond.' }] },
  steps: {
    title: 'How to get started',
    items: [
      { icon: 'userPlus', title: 'Apply', body: 'Tell us about your expertise.' },
      { icon: 'shield', title: 'Get Verified', body: 'We review your documents.' },
    ],
  },
  testimonial: { quote: 'Maple has given me a global classroom.', name: 'Mr. Patrick M.', role: 'Mathematics Teacher', photo: { uri: 'http://api.test/patrick.png' }, verified: true },
  join: { title: 'Join a global community of teachers', body: 'Educators together.', cta: { label: 'Apply to Teach Today', href: '/teachers/apply' } },
};

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <TeachersScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('the For Teachers page in a real build', () => {
  beforeEach(() => {
    mockTeachers = null;
    jest.mocked(router.push).mockClear();
  });

  it("draws the page Maple stored, with its steps and a teacher's words", async () => {
    mockTeachers = STORED;
    await draw();
    expect(screen.getByText(/Teach live, sell subjects/)).toBeTruthy();
    expect(screen.getByText('get paid on Maple')).toBeTruthy();
    expect(screen.getByText('Reach global learners')).toBeTruthy();
    expect(screen.getByText('Your Storefront')).toBeTruthy();
    expect(screen.getByText('Why teach on Maple?')).toBeTruthy();
    expect(screen.getByText('Bigger Reach')).toBeTruthy();
    expect(screen.getByText('Get Verified')).toBeTruthy();
    expect(screen.getByText(/Maple has given me a global classroom\./)).toBeTruthy();
    expect(screen.getByText('Mr. Patrick M.')).toBeTruthy();
    expect(screen.getByText('Verified Teacher')).toBeTruthy();
    expect(screen.getByText('Join a global community of teachers')).toBeTruthy();
  });

  it("shows the built-in page until Maple stores one, with no teacher's words, earnings or video", async () => {
    await draw();
    expect(screen.getByText(BUILT_IN_TEACHERS.steps.title)).toBeTruthy();
    for (const missing of [/UGX/, /Teacher Earnings/, /this month/, /Watch How It Works/, /Verified Teacher/, /Patrick/, /Page not found/]) {
      expect(screen.queryByText(missing)).toBeNull();
    }
  });

  it('opens the teacher application from its Apply to Teach buttons', async () => {
    mockTeachers = STORED;
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'Apply to Teach Today' })));
    expect(router.push).toHaveBeenLastCalledWith('/teachers/apply');
    await act(async () => fireEvent.press(screen.getByRole('link', { name: BUILT_IN_TEACHERS.cta?.label })));
    expect(router.push).toHaveBeenLastCalledWith('/teachers/apply');
  });

  it("opens the teacher application from the built-in page's buttons too", async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'Apply to Teach' })));
    expect(router.push).toHaveBeenLastCalledWith('/teachers/apply');
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'Apply to Teach Today' })));
    expect(router.push).toHaveBeenLastCalledWith('/teachers/apply');
  });

  it('waits for the API before drawing the page', async () => {
    mockTeachers = undefined;
    await draw();
    expect(screen.queryByText(/Teach live/)).toBeNull();
  });
});
