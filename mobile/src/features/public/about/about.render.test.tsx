/**
 * The About page in a real build: the design's page on the content Maple stored, its figures counted
 * by the API. Until Maple stores its page the built-in About claims no figures, partners or reach.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { type AboutPage, BUILT_IN_ABOUT } from './about';

let mockAbout: AboutPage | null | undefined = null;

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('./about-api', () => ({ useSiteAbout: () => mockAbout }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: 'signedOut', user: null, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/about',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import AboutScreen from '@/app/about';

const STORED: AboutPage = {
  ...BUILT_IN_ABOUT,
  photo: { uri: 'http://api.test/about-hero.png' },
  stats: [
    { metric: 'learners', value: '35', label: 'Learners', icon: 'cap' },
    { metric: 'countries', value: '3', label: 'Countries', icon: 'globe' },
  ],
  impact: { eyebrow: 'Our Impact & Reach', title: 'Expanding access to quality education', body: 'Across Africa.', map: { uri: 'http://api.test/globe.png' }, link: null },
  partners: {
    title: 'Trusted by leading education partners',
    items: [{ name: 'UNEB', detail: 'Uganda National Examinations Board', logo: { uri: 'http://api.test/uneb.png' }, wordmark: false }],
    link: null,
  },
};

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <AboutScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('the About page in a real build', () => {
  beforeEach(() => {
    mockAbout = null;
    jest.mocked(router.push).mockClear();
  });

  it("draws the page Maple stored, with the API's counted figures, its reach and its partners", async () => {
    mockAbout = STORED;
    await draw();
    expect(screen.getByText(/Quality education\./)).toBeTruthy();
    expect(screen.getByText('A brighter future.')).toBeTruthy();
    expect(screen.getByText('35')).toBeTruthy();
    expect(screen.getByText('Countries')).toBeTruthy();
    expect(screen.getByText('Our Mission')).toBeTruthy();
    expect(screen.getByText('Learner First')).toBeTruthy();
    expect(screen.getByText('Expanding access to quality education')).toBeTruthy();
    expect(screen.getByText('Flexible & Accessible')).toBeTruthy();
    expect(screen.getByText('Trusted by leading education partners')).toBeTruthy();
    expect(screen.getByText('UNEB')).toBeTruthy();
    expect(screen.getByText('Join a growing learning community')).toBeTruthy();
  });

  it('shows the built-in About until Maple stores its page, with no figures, partners or reach', async () => {
    await draw();
    expect(screen.getByText(/Quality education\./)).toBeTruthy();
    expect(screen.getByText('Our Vision')).toBeTruthy();
    for (const missing of [/50,000\+/, /Learner satisfaction/, /98%/, /Trusted by leading/, /Impact & Reach/i, /Global Reach/, /Our Partners/, /offline/i, /Page not found/]) {
      expect(screen.queryByText(missing)).toBeNull();
    }
  });

  it('opens sign-up and help from its buttons', async () => {
    await draw();
    fireEvent.press(screen.getByRole('link', { name: 'Get Started Today' }));
    expect(router.push).toHaveBeenLastCalledWith('/sign-up');
    fireEvent.press(screen.getByRole('link', { name: 'Contact Sales' }));
    expect(router.push).toHaveBeenLastCalledWith('/help');
  });

  it('waits for the API before drawing the page', async () => {
    mockAbout = undefined;
    await draw();
    expect(screen.queryByText(/Quality education\./)).toBeNull();
  });
});
