/**
 * The parent's own pages follow the Accounting page, the design standard (Edwin, 23 Dec 2026): a 32 page title on a
 * laptop and 27 on a phone, 18 in from the phone's edge. Settings and Messages had a 34 title on a laptop and Fees & learning progress a 38 one; on a
 * phone the four pages had 28 (26 on Fees & learning progress), 20 in.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { mock } from '@/mock';

import { AcademicsPhone } from './academics/AcademicsViews';
import { FeesProgressDesk, FeesProgressPhone } from './fees/FeesProgressViews';
import { MessagesDesk, MessagesPhone } from './messages/MessagesViews';
import { SettingsDesk, SettingsPhone } from './settings/SettingsViews';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/family/settings',
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ state: { status: 'signedOut' }, signOut: jest.fn() }),
  useMe: () => ({ isPending: false, data: undefined }),
}));
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, didJustFinish: false }),
}));

const p = mock.portal.parent;

function titleStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole('header', { name }).props.style as never) as Record<string, unknown>;
}

describe("a parent page's title on a laptop", () => {
  it.each([
    ['Settings', <SettingsDesk key="s" p={p} />],
    ['Messages', <MessagesDesk key="m" p={p} />],
    ['Fees & learning progress', <FeesProgressDesk key="f" p={p} />],
  ])('%s is 32', async (name, page) => {
    await render(page);
    expect(titleStyle(name)).toMatchObject({ fontSize: 32, letterSpacing: -0.6 });
  });
});

describe("a parent page's title on a phone", () => {
  it.each([
    ['Settings', <SettingsPhone key="s" p={p} />],
    ['Messages', <MessagesPhone key="m" p={p} />],
    ['Academics', <AcademicsPhone key="a" p={p} />],
    ['Fees & learning progress', <FeesProgressPhone key="f" p={p} />],
  ])('%s is 27, 18 in', async (name, page) => {
    await render(page);
    expect(titleStyle(name)).toMatchObject({ fontSize: 27, paddingHorizontal: 18 });
  });
});
