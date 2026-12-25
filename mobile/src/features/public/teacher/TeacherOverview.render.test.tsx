import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as rtlRender, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { router } from 'expo-router';

import { teacherPage } from '@/mock/public';

import { sessionWhen } from './sessions';
import type { TeacherPage } from './types';

let mockStatus = 'signedIn';
const mockPut = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 1400, height: 900, scale: 1, fontScale: 1 }),
}));
// Screens read the window through the app's hydration-safe hook (lib/window-size).
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 1400, height: 900, scale: 1, fontScale: 1 }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: mockStatus, user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useMe: () => ({ data: undefined }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/@sarahn',
  useLocalSearchParams: () => ({ handle: '@sarahn' }),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: { GET: jest.fn(async () => ({ data: undefined, error: undefined, response: { status: 500 } })), PUT: (...args: unknown[]) => mockPut(...args) },
}));
// The real build's page, with the mockup's teacher as the API's answer.
const mockLive = {
  ...teacherPage,
  upcoming: teacherPage.upcoming.map((u, i) => ({ ...u, id: 40 + i })),
} as unknown as TeacherPage;
jest.mock('./storefront-api', () => ({ useStorefront: () => ({ status: 'ready', page: mockLive }) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import TeacherStorefrontScreen from '@/app/[handle]';

// Presence asks again every 30 seconds; each test's client is cleared so the timers end with the test.
const clients: QueryClient[] = [];
const render = (ui: ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};
afterEach(() => clients.splice(0).forEach((c) => c.clear()));

beforeEach(() => {
  mockStatus = 'signedIn';
  mockPut.mockReset().mockResolvedValue({ data: { class: 41, saved: true }, error: undefined });
  jest.mocked(router.push).mockClear();
});

describe('the teacher page, as the mockup draws it', () => {
  it('shows each session’s date and time in East Africa Time', () => {
    expect(sessionWhen('2026-12-19T13:00:00Z')).toEqual({ month: 'DEC', day: '19', time: '4:00 PM EAT' });
    expect(sessionWhen('2026-12-21T10:00:00+03:00')).toEqual({ month: 'DEC', day: '21', time: '10:00 AM EAT' });
  });

  it('draws the hero, the tabs with their counts, About with topics, upcoming sessions and courses', async () => {
    await render(<TeacherStorefrontScreen />);
    expect(screen.getByText('Sarah N.')).toBeTruthy();
    expect(screen.getByText('Message Sarah')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Reviews, 128' })).toBeTruthy();
    expect(screen.getByText('About Sarah')).toBeTruthy();
    expect(screen.getByText('Geometry')).toBeTruthy();
    expect(screen.getByText('Group tutoring · 4:00 PM EAT · 60 min')).toBeTruthy();
    expect(screen.getByText('Free')).toBeTruthy();
    expect(screen.getByText('12 lessons')).toBeTruthy();
    expect(screen.getByText('Student reviews')).toBeTruthy();
    expect(screen.getByText('“Fractions finally make sense to me.”')).toBeTruthy();
  });

  it('registers for a group session through checkout and adds a live class to the learner’s calendar', async () => {
    await render(<TeacherStorefrontScreen />);
    await fireEvent.press(screen.getByLabelText('Register for Fractions clinic'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/checkout', params: { teacher: 'sarahn', mode: 'group', at: '2026-12-19T16:00:00+03:00' } });

    await fireEvent.press(screen.getByLabelText('Register for Solving linear equations'));
    expect(mockPut).toHaveBeenCalledWith('/api/v1/open-classes/{id}/save/', { params: { path: { id: 41 } } });
    expect(await screen.findByLabelText('Registered for Solving linear equations')).toBeTruthy();
  });

  it('asks a visitor to sign in before registering for a live class', async () => {
    mockStatus = 'signedOut';
    await render(<TeacherStorefrontScreen />);
    await fireEvent.press(screen.getByLabelText('Register for Solving linear equations'));
    expect(mockPut).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/sign-in');
  });

  it('opens a tab’s full list, and View all opens the tab it names', async () => {
    await render(<TeacherStorefrontScreen />);
    await fireEvent.press(screen.getByLabelText('View all courses'));
    expect(screen.getByRole('tab', { name: 'Courses, 4', selected: true })).toBeTruthy();
    expect(screen.getByText('Fractions made simple')).toBeTruthy();
    expect(screen.queryByText('About Sarah')).toBeNull();

    await fireEvent.press(screen.getByRole('tab', { name: 'Reviews, 128' }));
    expect(screen.getByText('“The worked examples really helped.”')).toBeTruthy();
  });
});
