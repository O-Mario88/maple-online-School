/**
 * A sidebar's links are menu items, and a screen reader only reads a menu item as one inside a menu. The parent's
 * sidebar and the sidebar Maple staff get on the shared pages (Inbox, Live Classes, Library, More) put theirs straight
 * into the navigation landmark, which an accessibility scan of the real build reported as 9 and 39 critical findings a
 * page. Each sidebar's items now sit in a menu inside the landmark.
 */
import { render, screen, within } from '@testing-library/react-native';

import { SideNav } from '@/features/portal/PortalFrame';

import { Sidebar } from './Sidebar';

const mockItems = [
  { key: 'home', label: 'Home', icon: 'home', href: '/' },
  { key: 'inbox', label: 'Inbox', icon: 'bell', href: '/inbox' },
  { key: 'more', label: 'More', icon: 'more', href: '/more' },
];

jest.mock('expo-router', () => ({ usePathname: () => '/inbox', useGlobalSearchParams: () => ({}), router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ signOut: jest.fn() }), useMe: () => ({ data: null }) }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'admin' }) }));
jest.mock('@/lib/access/use-role', () => ({ useCanOpen: () => () => true, useOptionalCanOpen: () => () => true }));
jest.mock('./use-teacher-menu', () => ({ usePortalMenu: () => mockItems, useOptionalPortalMenu: () => mockItems }));
jest.mock('./InboxBell', () => ({ InboxBell: () => null }));
jest.mock('@/components/ui', () => ({ Avatar: () => null, ModeButton: () => null }));
jest.mock('@/features/school/navigation/SchoolSidebar', () => ({ UnifiedSchoolSidebar: () => null }));

function expectEveryItemInAMenu() {
  const all = screen.getAllByRole('menuitem');
  const menu = screen.getByTestId('side-menu');
  expect(menu.props.role).toBe('menu');
  expect(within(menu).getAllByRole('menuitem')).toHaveLength(all.length);
  expect(all).toHaveLength(mockItems.length);
}

describe('a sidebar keeps its menu items in a menu', () => {
  it("on the shared pages' sidebar", async () => {
    await render(<Sidebar />);
    expectEveryItemInAMenu();
  });

  it("on the parent's sidebar", async () => {
    await render(<SideNav heading="Parent" items={mockItems as never} active="Inbox" />);
    expectEveryItemInAMenu();
  });
});
