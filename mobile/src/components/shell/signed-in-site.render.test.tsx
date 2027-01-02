/// <reference types="node" />
/**
 * Search, Help and the privacy policy are pages of the website. In the phone apps they showed a signed-in person the
 * website's bar: a menu button, "Sign in" and "Get started", and no bottom bar (1 Jan 2027).
 */
import fs from 'fs';
import path from 'path';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { HomeNav } from '@/features/public/HomeNav';
import { SITE_PAGES } from '@/lib/signed-in-site';

import { SignedInSite } from './SignedInSite';

let mockStatus = 'signedIn';
let mockPhoneApp = true;
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: mockStatus }),
  useMe: () => ({ data: undefined, isLoading: false }),
}));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null, mockApi: () => null }));
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 390, height: 844 }) }));
jest.mock('@/lib/phone-app', () => ({ usePhoneApp: () => mockPhoneApp }));
jest.mock('./PhoneTop', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { SignedInPhoneTop: () => <T>The app’s top bar</T> };
});
jest.mock('./PortalTabs', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { PortalTabs: ({ path: at }: { path: string }) => <T>{`Bottom bar on ${at}`}</T> };
});
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), usePathname: () => '/explore' }));

const draw = (page: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <SignedInSite page={page}>
          <HomeNav />
          <Text>The page</Text>
        </SignedInSite>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

const appBars = () => [screen.queryByText('The app’s top bar'), screen.queryByText('Bottom bar on /explore')].filter(Boolean).length;
const siteBar = () => ['Menu', 'Sign in', 'Get started'].filter((name) => screen.queryByRole('button', { name }));

beforeEach(() => {
  mockStatus = 'signedIn';
  mockPhoneApp = true;
});

it('gives a signed-in person the app’s bars, and not the website’s, in the phone apps', async () => {
  await draw('explore');
  expect(screen.getByText('The page')).toBeTruthy();
  expect(appBars()).toBe(2);
  expect(siteBar()).toEqual([]);
});

it.each([
  ['a visitor', 'signedOut', true, 'explore'],
  ['mobile web and tablets', 'signedIn', false, 'explore'],
])('leaves the website’s bar for %s', async (_, status, phoneApp, page) => {
  mockStatus = status;
  mockPhoneApp = phoneApp;
  await draw(page);
  expect(appBars()).toBe(0);
  expect(siteBar()).toEqual(['Menu', 'Sign in', 'Get started']);
});

it('adds nothing to a page that isn’t the website’s', async () => {
  await draw('sign-in');
  expect(appBars()).toBe(0);
});

it('covers every page that draws the website’s bar', () => {
  const src = path.resolve(__dirname, '..', '..');
  const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  const drawsBar = (file: string, depth = 2): boolean => {
    const text = read(file);
    if (text.includes('<HomeNav')) return true;
    if (depth === 0) return false;
    return [...text.matchAll(/from '(@\/features\/public\/|\.\/)([^']+)'/g)].some(([, from, rest]) =>
      drawsBar(`${from === './' ? path.join(path.dirname(file), rest) : path.join(src, 'features/public', rest)}.tsx`, depth - 1),
    );
  };
  const app = path.join(src, 'app');
  const pages = (fs.readdirSync(app, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.startsWith('(app)') && !/^[_+]/.test(f));
  const missing = pages.filter((f) => drawsBar(path.join(app, f))).map((f) => f.replace(/\.tsx$/, '')).filter((name) => !SITE_PAGES.has(name) && !name.startsWith('universities/'));
  expect(missing).toEqual([]);
});
