/**
 * The iPhone and Android phone apps have no menu button (Edwin, 1 Jan 2027), so the bottom bar and its More page must open
 * every page the menu drawer opened, for every role and at every phone width.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MoreScreen from '@/app/(app)/more';
import { type ParentKind, navFor, type NavItem, parentMenu, type Portal } from '@/lib/navigation';

import { PortalTabs } from './PortalTabs';

let mockPortal: Portal = 'learner';
let mockKind: ParentKind | undefined;
let mockWidth = 390;
const mockOpened = new Set<string>();

jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null, DESIGN_DATA: false }));
jest.mock('@/lib/portal-context', () => ({ ...jest.requireActual('@/lib/portal-context'), usePortal: () => ({ portal: mockPortal }) }));
jest.mock('@/lib/access/use-role', () => ({ useCanOpen: () => () => true, useOptionalCanOpen: () => null, useIsLearnerAccount: () => false }));
jest.mock('@/features/parent/parent-menu', () => ({ useParentKind: () => mockKind, useParentMenu: () => ({ data: undefined }) }));
jest.mock('@/features/auth/quick/SignInAComputer', () => ({ SignInAComputer: () => null }));
jest.mock('expo-router/head', () => () => null);
jest.mock('expo-router', () => {
  const go = (href: string) => void mockOpened.add(href);
  return { ...jest.requireActual('expo-router'), usePathname: () => '/more', useGlobalSearchParams: () => ({}), useIsFocused: () => true, router: { push: go, navigate: go, replace: go, back: jest.fn(), canGoBack: () => false } };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const ROLES: readonly [string, Portal, ParentKind | undefined, readonly NavItem[]][] = [
  ['a learner', 'learner', undefined, navFor('learner')],
  ['a teacher or tutor', 'teacher', undefined, navFor('teacher')],
  ['a school learner’s parent', 'parent', 'school', parentMenu('school')],
  ['an independent learner’s parent', 'parent', 'independent', parentMenu('independent')],
  ['a school administrator', 'school', undefined, navFor('school')],
  ['a Maple administrator', 'command', undefined, navFor('command')],
];
const WIDTHS = [320, 360, 375, 390, 412, 430, 480, 600, 720];

const pressAll = async (role: 'button' | 'link' | 'tab', only?: RegExp) => {
  for (const found of screen.queryAllByRole(role, only ? { name: only } : undefined)) await act(async () => fireEvent.press(found));
};

describe.each(ROLES)('%s', (_who, portal, kind, menu) => {
  it.each(WIDTHS)('reaches every page of the menu from the bottom bar or More at %i px', async (width) => {
    [mockPortal, mockKind, mockWidth] = [portal, kind, width];
    mockOpened.clear();
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <MoreScreen />
        <PortalTabs path="/more" />
      </SafeAreaProvider>,
    );
    // Command's and the school's More keep their pages under group headings that open.
    for (const g of screen.queryAllByRole('button', { name: / group$/ })) if (!g.props.accessibilityState?.expanded) await act(async () => fireEvent.press(g));
    await pressAll('tab');
    await pressAll('link');
    for (const row of screen.queryAllByRole('button').filter((b) => !/ group$/.test(String(b.props.accessibilityLabel ?? '')))) await act(async () => fireEvent.press(row));
    expect(menu.length).toBeGreaterThan(5);
    expect(menu.filter((i) => !mockOpened.has(i.href)).map((i) => i.label)).toEqual([]);
  });
});
