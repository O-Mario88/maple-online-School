/**
 * The phone menu along the bottom. On a phone, More opens the full More page, not the side drawer (Edwin's answer to
 * F-008, 22 Dec 2026), so one place lists the pages the tab bar has no room for.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockOpen = jest.fn();
const mockItems = ['Home', 'Classes', 'Assignments', 'Library', 'Progress', 'Messages', 'Settings'].map((label) => ({
  key: label.toLowerCase(),
  label,
  href: `/${label.toLowerCase()}`,
  icon: 'home' as const,
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
}));
// Screens read the window through the app's hydration-safe hook (lib/window-size).
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), usePathname: () => '/home' }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('@/lib/menu-nav', () => ({ openMenuPage: (...a: unknown[]) => mockOpen(...a) }));
jest.mock('./use-teacher-menu', () => ({ usePortalMenu: () => mockItems }));
jest.mock('./LearnerChrome', () => {
  const { createElement } = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  return { NavDrawer: ({ open }: { open: boolean }) => (open ? createElement(RN.Text, null, 'The menu drawer') : null) };
});

// eslint-disable-next-line import/first -- the bar must load after the mocks above
import { TabBar } from './TabBar';

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <TabBar />
    </SafeAreaProvider>,
  );

describe('the phone tab bar', () => {
  beforeEach(() => mockOpen.mockClear());

  it('opens the full More page when More is tapped, not the side drawer', async () => {
    await draw();
    fireEvent.press(screen.getByRole('tab', { name: 'More' }));
    expect(mockOpen).toHaveBeenCalledWith('/more');
    expect(screen.queryByText('The menu drawer')).toBeNull();
  });

  it('still opens a section from its own tab', async () => {
    await draw();
    fireEvent.press(screen.getByRole('tab', { name: 'Classes' }));
    expect(mockOpen).toHaveBeenCalledWith('/classes');
  });
});
