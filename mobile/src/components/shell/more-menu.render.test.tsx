/**
 * The phone More page, in the look Edwin chose on 30 Dec 2026: a card with the person's name, role and email, then
 * every page of their menu in white cards, the ungrouped pages first and each group under its own small heading, each
 * row an icon, the page's name and a chevron; then Sign out at the foot. Groups are open, not folded away.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockNavigate = jest.fn();
const mockSignOut = jest.fn();
let mockPortal = 'learner';
const mockItems = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' as const },
  { key: 'classes', label: 'Classes', href: '/learn/live', icon: 'live' as const },
  { key: 'papers', label: 'Past Papers', href: '/learn/past-papers', icon: 'book' as const, group: 'Examinations & Schools' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'person' as const, group: 'More' },
];

jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/learn/live',
  router: { navigate: (...a: unknown[]) => mockNavigate(...a), push: jest.fn() },
}));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: mockPortal }) }));
jest.mock('@/components/shell/use-teacher-menu', () => ({ useOptionalPortalMenu: () => mockItems }));
jest.mock('@/lib/access/use-role', () => ({ useOptionalCanOpen: () => () => true }));
jest.mock('@/features/auth/quick/SignInAComputer', () => ({ SignInAComputer: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useOptionalMe: () => ({ full_name: 'Daniel Okello', email: 'daniel@example.test', role: 'student', memberships: [], children: [] }),
  useAuth: () => ({ signOut: mockSignOut }),
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import MoreScreen from '@/app/(app)/more';

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <MoreScreen />
    </SafeAreaProvider>,
  );

describe('the phone More page', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockSignOut.mockClear();
    mockPortal = 'learner';
  });

  it('starts with the person’s name, role and email', async () => {
    await draw();
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    expect(screen.getByText('Learner · daniel@example.test')).toBeTruthy();
  });

  it('lists every page of the menu, each group under its own heading, and opens a page from its row', async () => {
    await draw();
    for (const name of ['Home', 'Classes', 'Past Papers', 'Settings']) expect(screen.getByRole('link', { name })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Examinations & Schools' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'More' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Classes' }).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(screen.getByRole('link', { name: 'Home' }).props.accessibilityState).toEqual(expect.objectContaining({ selected: false }));
    fireEvent.press(screen.getByRole('link', { name: 'Past Papers' }));
    expect(mockNavigate).toHaveBeenCalledWith('/learn/past-papers');
  });

  it('signs out from the foot of the page', async () => {
    await draw();
    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('shows a school’s groups open, each under its heading, with no folding', async () => {
    mockPortal = 'school';
    await draw();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Finance' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /group$/ })).toBeNull();
    expect(screen.getByText('School admin · daniel@example.test')).toBeTruthy();
  });

  it('shows Maple Command’s groups open, each under its heading', async () => {
    mockPortal = 'command';
    await draw();
    expect(screen.queryByRole('button', { name: /group$/ })).toBeNull();
    expect(screen.getAllByRole('header').length).toBeGreaterThan(2);
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });
});
