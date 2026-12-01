/**
 * The public homepage in a real build (Edwin's phase 1 choice): the design's page on real content.
 * Only what is true shows: no invented figures, no IB or Common Core, no film or lesson video,
 * and live classes only from the API.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { LiveClass } from './types';

let mockClasses: readonly LiveClass[] = [];

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('./live-classes', () => ({ usePublicLiveClasses: () => mockClasses }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: 'signedOut', user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/welcome',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import WelcomeScreen from '@/app/welcome';

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <WelcomeScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('the homepage in a real build', () => {
  it('shows the design on real content and nothing that is not true', async () => {
    mockClasses = [];
    await draw();
    expect(screen.getByText(/A global online school/)).toBeTruthy();
    for (const code of ['UNEB', 'KCSE', 'WAEC', 'IGCSE']) expect(screen.getByText(code)).toBeTruthy();
    for (const missing of [/1M\+/, /10K\+/, /500\+/, /150\+/, /World-class/i, /^IB$/, /Common Core/, /Watch our story/, /Certified teachers/, /Page not found/]) {
      expect(screen.queryByText(missing)).toBeNull();
    }
    expect(screen.getByText(/Try 3 questions/)).toBeTruthy();
    // No live classes this week: no empty strip.
    expect(screen.queryByText('Live Classes Happening Now')).toBeNull();
  });

  it('lists the live classes the API returns', async () => {
    mockClasses = [{ id: 'open-1', subject: 'Fractions in Real Life', board: 'Mathematics', level: 'Open class', teacher: 'Ms. Achieng', status: 'live', startsIn: '' }];
    await draw();
    expect(screen.getByText('Live Classes Happening Now')).toBeTruthy();
    expect(screen.getByText('Fractions in Real Life')).toBeTruthy();
    expect(screen.getByText('Ms. Achieng')).toBeTruthy();
  });
});
