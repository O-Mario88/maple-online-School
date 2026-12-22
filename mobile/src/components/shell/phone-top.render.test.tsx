/**
 * The signed-in phone bar (Dec 2026 reference): every signed-in phone page shows the same bar, the menu,
 * the logo, search, messages and notifications with their unread counts, the language and the profile.
 * A count is said in its button's name, so the red badge that draws it is hidden from screen readers:
 * "9+" is not in "Messages, 11 unread", which axe reports as a label that leaves out what it shows.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SwitcherContext } from '@/lib/switcher-context';

import { labelsMissingTheirWords } from '../../../test/label-in-name';

let mockWidth = 390;
let mockMessages = 3;
let mockNotifications = 5;
let mockPortal = 'learner';
const mockPush = jest.fn();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 844, scale: 1, fontScale: 1 }),
}));
// Screens read the window through the app's hydration-safe hook (lib/window-size).
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 844, scale: 1, fontScale: 1 }) }));
jest.mock('@/lib/messages/unread', () => ({ useUnreadMessages: () => mockMessages }));
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: mockNotifications }) }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useMe: () => ({ data: { full_name: 'Amina Akello' } }) }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: mockPortal }) }));
jest.mock('./LearnerChrome', () => {
  const { createElement } = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  return { NavDrawer: ({ open }: { open: boolean }) => (open ? createElement(RN.Text, null, 'The menu drawer') : null) };
});
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn() } }));

// eslint-disable-next-line import/first -- the bar must load after the mocks above
import { SignedInPhoneTop } from './PhoneTop';

const open = jest.fn();
const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SwitcherContext.Provider value={{ open, label: 'Learner' }}>
        <SignedInPhoneTop />
      </SwitcherContext.Provider>
    </SafeAreaProvider>,
  );

describe('the signed-in phone bar', () => {
  beforeEach(() => {
    mockWidth = 390;
    mockMessages = 3;
    mockNotifications = 5;
    mockPortal = 'learner';
    mockPush.mockClear();
    open.mockClear();
  });

  it('shows the menu, logo, search, messages, notifications, language and profile', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Maple Online School/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Messages, 3 unread' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications, 5 unread' })).toBeTruthy();
    expect(screen.getByText('3', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('5', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Language/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Amina Akello, Learner. Account and mode' })).toBeTruthy();
  });

  it('shows no count when nothing is unread, and 9+ past nine', async () => {
    mockMessages = 0;
    mockNotifications = 14;
    await draw();
    expect(screen.getByRole('button', { name: 'Messages' })).toBeTruthy();
    expect(screen.queryByText('0', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('9+', { includeHiddenElements: true })).toBeTruthy();
  });

  it('says the badge’s count, capped as drawn, in the button’s name and hides the badge that repeats it', async () => {
    mockMessages = 11;
    await draw();
    expect(screen.getByRole('button', { name: 'Messages, 9+ unread' })).toBeTruthy();
    expect(screen.queryByText('9+')).toBeNull();
    expect(screen.queryByText('5')).toBeNull();
    expect(labelsMissingTheirWords()).toEqual([]);
  });

  it('opens the full menu, messages, notifications, search and the account menu', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByText('The menu drawer')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Messages, 3 unread' }));
    expect(mockPush).toHaveBeenLastCalledWith('/messages');
    await fireEvent.press(screen.getByRole('button', { name: 'Notifications, 5 unread' }));
    expect(mockPush).toHaveBeenLastCalledWith('/inbox');
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(mockPush).toHaveBeenLastCalledWith('/learn/explore');
    await fireEvent.press(screen.getByRole('button', { name: /Account and mode/ }));
    expect(open).toHaveBeenCalled();
  });

  it('searches the catalogue for roles without a learner search', async () => {
    mockPortal = 'teacher';
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(mockPush).toHaveBeenLastCalledWith('/explore');
  });
});
