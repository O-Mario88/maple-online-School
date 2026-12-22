/**
 * Maple Shorts in a real build: the clips Maple stored, drawn as the design draws them, with their views, likes
 * and comments, opened full screen and swiped like YouTube Shorts or Facebook Reels (Edwin, 18 Dec 2026). The
 * design's trending strip is made up, so it stays in design builds.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ShortsPage } from './shorts-data';

let mockWidth = 390;
let mockId: string | undefined;
let mockStatus = 'signedOut';
const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();
let mockShorts: { data?: ShortsPage; isPending: boolean; isError: boolean; refetch: jest.Mock } = { isPending: true, isError: false, refetch: jest.fn() };

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }),
}));
// Screens read the window through the app's hydration-safe hook (lib/window-size).
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('./shorts-api', () => ({ useSiteShorts: () => mockShorts }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: mockStatus, user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/shorts',
  useLocalSearchParams: () => ({ id: mockId }),
  useIsFocused: () => true,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    PUT: (...args: unknown[]) => mockPut(...args),
    POST: (...args: unknown[]) => mockPost(...args),
  },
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
  courseSlug: 'complete-mathematics-primary-7',
  topics: ['For You', 'Mathematics', 'Science'],
  promises: ['Bite-sized learning', 'Real teachers'],
  heroPhoto: undefined,
  clips: [
    { ...base, id: 's1', title: 'Multiply Fractions Easily', topic: 'Mathematics', subject: 'Mathematics', teacher: 'Mr. James Kato', caption: { lead: 'Multiply', highlight: 'Fractions', tail: 'in 60 Seconds' }, photo: { uri: 'http://api.test/s1.jpg' }, views: 1200000, likes: 41, comments: 1200 },
    { ...base, id: 's3', title: 'Parts of a Human Cell', topic: 'Science', subject: 'Biology', teacher: 'Dr. Grace Njeri', caption: { lead: 'The', highlight: 'Human Cell', tail: 'in 60 Seconds' }, views: 980, likes: 7, comments: 0 },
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
    jest.clearAllMocks();
    mockWidth = 390;
    mockId = undefined;
    mockStatus = 'signedOut';
    mockPost.mockResolvedValue({ data: {}, error: undefined });
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/api/v1/shorts/reactions/') return { data: { liked: [], disliked: [] } };
      if (path === '/api/v1/site/shorts/{id}/comments/') {
        return { data: { count: 1201, comments: [{ id: 1, author: 'Daniel O.', body: 'This helped me a lot', at: '2026-12-18T09:00:00Z' }] } };
      }
      return { data: undefined, error: { detail: 'not found' } };
    });
    mockShorts = { data: FEED, isPending: false, isError: false, refetch: jest.fn() };
  });

  it('draws the stored clips with their teachers, and the hero promises', async () => {
    await draw();
    // A phone also plays the first short above the list, as the design does.
    expect(screen.getAllByText('Multiply Fractions Easily').length).toBe(2);
    expect(screen.getAllByText('Mr. James Kato').length).toBeGreaterThan(0);
    expect(screen.getByText('Parts of a Human Cell')).toBeTruthy();
    expect(screen.getByText('Real teachers')).toBeTruthy();
  });

  it('shows each short’s views and likes on its card, and keeps the made-up trending strip out', async () => {
    await draw();
    expect(screen.getAllByText('▷ 1.2M').length).toBeGreaterThan(0);
    expect(screen.getAllByText('♡ 41').length).toBeGreaterThan(0);
    expect(screen.getByText('▷ 980')).toBeTruthy();
    expect(screen.queryByText(/Trending This Week/)).toBeNull();
  });

  it('keeps the shelves that work, Trending by views among them, on a desk', async () => {
    mockWidth = 1280;
    await draw();
    for (const shelf of ['Shorts Home', 'Trending', 'My Learning']) expect(screen.getByText(shelf)).toBeTruthy();
    for (const gone of ['New', 'My Bookmarks', 'Watched']) expect(screen.queryByText(gone)).toBeNull();
  });

  it('opens a short full screen from its card', async () => {
    mockWidth = 1280;
    await draw();
    await fireEvent.press(screen.getByLabelText('Play Multiply Fractions Easily by Mr. James Kato'));
    expect(router.setParams).toHaveBeenCalledWith({ id: 's1' });
  });

  it('swipes through the shorts full screen, counting each view', async () => {
    mockWidth = 1280;
    mockId = 's1';
    await draw();
    expect(screen.getByLabelText('Next short')).toBeTruthy();
    expect(screen.getByLabelText('Close Shorts')).toBeTruthy();
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/api/v1/site/shorts/{id}/views/', { params: { path: { id: 's1' } } }));
  });

  it('asks a visitor to sign in before rating', async () => {
    mockWidth = 1280;
    mockId = 's1';
    await draw();
    await fireEvent.press(screen.getAllByLabelText('Like')[0]);
    expect(router.push).toHaveBeenCalledWith('/sign-in');
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('keeps a signed-in person’s like', async () => {
    mockWidth = 1280;
    mockId = 's1';
    mockStatus = 'signedIn';
    mockPut.mockResolvedValue({ data: { likes: 42, mine: 1 }, error: undefined });
    await draw();
    await fireEvent.press(screen.getAllByLabelText('Like')[0]);
    expect(mockPut).toHaveBeenCalledWith('/api/v1/shorts/{id}/reaction/', { params: { path: { id: 's1' } }, body: { value: 1 } });
    expect(await screen.findByText('42')).toBeTruthy();
    expect(screen.getByLabelText('Remove like')).toBeTruthy();
  });

  it('reads a short’s comments and lets a signed-in person add one, held to the safety check', async () => {
    mockWidth = 1280;
    mockId = 's1';
    mockStatus = 'signedIn';
    await draw();
    await fireEvent.press(screen.getAllByLabelText('1200 comments')[0]);
    expect(await screen.findByText('This helped me a lot')).toBeTruthy();
    expect(screen.getByText('Daniel O.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Your comment'), 'Call me on 0772 123 456');
    await fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByText(/Phone numbers and email addresses are hidden/)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalledWith('/api/v1/shorts/{id}/comments/', expect.anything());

    mockPost.mockResolvedValueOnce({ data: { id: 2, author: 'Test S.', body: 'Thank you, sir', at: '2026-12-18T10:00:00Z' }, error: undefined });
    await fireEvent.changeText(screen.getByLabelText('Your comment'), 'Thank you, sir');
    await fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/api/v1/shorts/{id}/comments/', { params: { path: { id: 's1' } }, body: { body: 'Thank you, sir' } }),
    );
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
    expect(screen.queryByLabelText('Play Multiply Fractions Easily by Mr. James Kato')).toBeNull();
    expect(screen.getByLabelText('Play Parts of a Human Cell by Dr. Grace Njeri')).toBeTruthy();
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
