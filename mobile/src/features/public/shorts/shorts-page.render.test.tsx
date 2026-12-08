/**
 * Maple Shorts in a real build: the clips Maple stored, drawn as the design draws them, with nothing
 * that would need a video or a count Maple doesn't keep (no play, no views or likes, no trending list).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ShortsPage } from './shorts-data';

let mockWidth = 390;
let mockShorts: { data?: ShortsPage; isPending: boolean; isError: boolean; refetch: jest.Mock } = { isPending: true, isError: false, refetch: jest.fn() };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }),
}));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('./shorts-api', () => ({ useSiteShorts: () => mockShorts }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: 'signedOut', user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/shorts',
  useLocalSearchParams: () => ({}),
  useIsFocused: () => true,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import ShortsScreen from '@/app/shorts';

const base = {
  board: 'UNEB',
  level: 'Primary',
  type: 'Revision tip',
  language: 'English',
  teacherTitle: 'Teacher',
  meta: 'UNEB · P7',
  tint: '#223A58',
  emoji: '📘',
  desc: 'A short.',
  tags: [],
};

const FEED: ShortsPage = {
  topics: ['For You', 'Mathematics', 'Science'],
  promises: ['Bite-sized learning', 'Real teachers'],
  heroPhoto: undefined,
  clips: [
    { ...base, id: 's1', title: 'Multiply Fractions Easily', topic: 'Mathematics', subject: 'Mathematics', teacher: 'Mr. James Kato', caption: { lead: 'Multiply', highlight: 'Fractions', tail: 'in 60 Seconds' }, photo: { uri: 'http://api.test/s1.jpg' } },
    { ...base, id: 's3', title: 'Parts of a Human Cell', topic: 'Science', subject: 'Biology', teacher: 'Dr. Grace Njeri', caption: { lead: 'The', highlight: 'Human Cell', tail: 'in 60 Seconds' } },
  ],
};

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: mockWidth, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShortsScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('Maple Shorts in a real build', () => {
  beforeEach(() => {
    mockWidth = 390;
    mockShorts = { data: FEED, isPending: false, isError: false, refetch: jest.fn() };
  });

  it('draws the stored clips with their teachers, and the hero promises', async () => {
    await draw();
    expect(screen.getByText('Multiply Fractions Easily')).toBeTruthy();
    expect(screen.getByText('Mr. James Kato')).toBeTruthy();
    expect(screen.getByText('Parts of a Human Cell')).toBeTruthy();
    expect(screen.getByText('Real teachers')).toBeTruthy();
  });

  it('offers nothing that needs a video or a count Maple does not keep', async () => {
    await draw();
    expect(screen.queryByLabelText(/^Play /)).toBeNull();
    expect(screen.queryByText(/Trending This Week/)).toBeNull();
    expect(screen.queryByText(/views|♡|▷/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Play /i })).toBeNull();
  });

  it('keeps only the shelves that work, on a desk', async () => {
    mockWidth = 1280;
    await draw();
    expect(screen.getByText('Shorts Home')).toBeTruthy();
    expect(screen.getByText('My Learning')).toBeTruthy();
    for (const gone of ['Trending', 'New', 'My Bookmarks', 'Watched']) expect(screen.queryByText(gone)).toBeNull();
  });

  it('keeps the topic tabs in a tab list, for screen readers', async () => {
    await draw();
    const inTabList = (tab: ReturnType<typeof screen.getByRole>) => {
      for (let up = tab.parent; up; up = up.parent) if (up.props.accessibilityRole === 'tablist' || up.props.role === 'tablist') return true;
      return false;
    };
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBeGreaterThan(1);
    expect(tabs.filter((t) => !inTabList(t))).toEqual([]);
  });

  it('filters the clips by topic', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('tab', { name: 'Science' }));
    expect(screen.queryByText('Multiply Fractions Easily')).toBeNull();
    expect(screen.getByText('Parts of a Human Cell')).toBeTruthy();
  });

  it('says so when there are no shorts yet, and offers to try again when the API fails', async () => {
    mockShorts = { data: { ...FEED, clips: [] }, isPending: false, isError: false, refetch: jest.fn() };
    const first = await draw();
    expect(screen.getByText('No shorts yet')).toBeTruthy();
    first.unmount();

    mockShorts = { isPending: false, isError: true, refetch: jest.fn() };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockShorts.refetch).toHaveBeenCalled();
  });
});
