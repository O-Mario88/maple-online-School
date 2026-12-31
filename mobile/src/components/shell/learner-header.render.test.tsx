/**
 * The learner's wide header marks notifications only when there are unread ones, and says how many, as the
 * phone bar does; with none it shows no dot.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Maple } from '@/constants/maple';

let mockNotifications = 0;

jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: mockNotifications }) }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useMe: () => ({ data: { full_name: 'Amina Akello', role: 'student', memberships: [], children: [] } }) }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

// eslint-disable-next-line import/first -- the header must load after the mocks above
import { LearnerHeader } from './LearnerChrome';

/** A rendered tree as toJSON gives it. */
interface Json {
  props?: { style?: unknown };
  children?: (Json | string)[] | null;
}

/** How many red dots the tree draws. */
function dots(node: Json | Json[] | string | null): number {
  if (node === null || typeof node === 'string') return 0;
  if (Array.isArray(node)) return node.reduce((n, c) => n + dots(c), 0);
  const style = StyleSheet.flatten(node.props?.style as never) as { backgroundColor?: string; position?: string } | undefined;
  const own = style?.backgroundColor === Maple.error && style.position === 'absolute' ? 1 : 0;
  return own + (node.children ?? []).reduce((n, c) => n + dots(c), 0);
}

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LearnerHeader mode="sidebar" />
    </SafeAreaProvider>,
  );

/** How many icons (drawn as SVG) the tree holds. */
function icons(node: Json | Json[] | string | null): number {
  if (node === null || typeof node === 'string') return 0;
  if (Array.isArray(node)) return node.reduce((n, c) => n + icons(c), 0);
  const own = (node as { type?: string }).type === 'RNSVGSvgView' ? 1 : 0;
  return own + (node.children ?? []).reduce((n, c) => n + icons(c), 0);
}

describe('the top menu (Edwin, 30 Dec 2026: icons only in side menus)', () => {
  it('shows its pages as words alone, with no icons', async () => {
    mockNotifications = 0;
    await render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <LearnerHeader mode="topbar" />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );
    const menu = screen.getByLabelText('Main menu');
    expect(screen.getByRole('tab', { name: 'Home' })).toBeTruthy();
    expect(icons(menu as unknown as Json)).toBe(0);
  });
});

describe('the learner’s header', () => {
  it('says how many notifications are unread and marks them', async () => {
    mockNotifications = 4;
    const view = await draw();
    expect(screen.getByRole('button', { name: 'Notifications, 4 unread' })).toBeTruthy();
    expect(dots(view.toJSON() as Json | Json[] | null)).toBe(1);
  });

  it('shows no dot when nothing is unread', async () => {
    mockNotifications = 0;
    const view = await draw();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
    expect(dots(view.toJSON() as Json | Json[] | null)).toBe(0);
  });
});
