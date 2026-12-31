/** The phone's menu gives way to a page opened from outside it, such as a tapped notification (25 Dec 2026). */
import { render } from '@testing-library/react-native';

let mockPath = '/learn';
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: 0 }) }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useMe: () => ({ data: { full_name: 'Amina Akello' } }) }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('./use-teacher-menu', () => ({
  useChosenWorkspace: () => null,
  usePortalMenu: () => [],
  useSavedMoreGroup: () => [null, () => undefined],
  useTeacherWorkspaces: () => [],
}));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), usePathname: () => mockPath, useGlobalSearchParams: () => ({}), router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

// eslint-disable-next-line import/first -- the menu must load after the mocks above
import { NavDrawer } from './LearnerChrome';

test('the open menu closes when another page opens under it', async () => {
  const close = jest.fn();
  const view = await render(<NavDrawer open onClose={close} />);
  expect(close).not.toHaveBeenCalled();
  mockPath = '/learn/plan';
  await view.rerender(<NavDrawer open onClose={close} />);
  expect(close).toHaveBeenCalledTimes(1);
});

test('a closed menu says nothing when the page changes', async () => {
  const close = jest.fn();
  const view = await render(<NavDrawer open={false} onClose={close} />);
  mockPath = '/learn/subjects';
  await view.rerender(<NavDrawer open={false} onClose={close} />);
  expect(close).not.toHaveBeenCalled();
});
