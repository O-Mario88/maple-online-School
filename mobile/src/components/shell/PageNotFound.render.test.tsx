import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text as MockText } from 'react-native';

import { PageNotFound } from './PageNotFound';

const mockReplace = jest.fn();
let mockStatus = 'signedIn';
const mockPass = ({ children }: { children: ReactNode }) => children;

jest.mock('expo-router', () => ({ usePathname: () => '/nowhere', router: { replace: (to: string) => mockReplace(to), push: jest.fn() } }));
jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ status: mockStatus }) }));
jest.mock('@/lib/portal-context', () => ({ PortalProvider: (p: { children: ReactNode }) => mockPass(p) }));
jest.mock('@/lib/access/access-context', () => ({ AccessProvider: (p: { children: ReactNode }) => mockPass(p) }));
jest.mock('@/components/shell/ContextSwitcher', () => ({ SwitcherProvider: (p: { children: ReactNode }) => mockPass(p) }));
jest.mock('@/components/shell/PortalScreen', () => ({ PortalScreen: (p: { children: ReactNode }) => mockPass(p) }));
jest.mock('@/components/shell/AppShell', () => ({
  AppShell: ({ children }: { children: ReactNode }) => (
    <>
      <MockText>Their own menu</MockText>
      {children}
    </>
  ),
}));
jest.mock('@/features/public/HomeNav', () => ({ HomeNav: () => <MockText>The public menu</MockText> }));

test('someone signed in keeps their own menu and can go to their home page', async () => {
  mockStatus = 'signedIn';
  await render(<PageNotFound />);
  expect(screen.getByText('Their own menu')).toBeTruthy();
  expect(screen.getAllByText('Page not found').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Go to my home page' }));
  expect(mockReplace).toHaveBeenCalledWith('/');
});

test('a visitor gets the public menu', async () => {
  mockStatus = 'signedOut';
  await render(<PageNotFound />);
  expect(screen.getByText('The public menu')).toBeTruthy();
  expect(screen.queryByText('Their own menu')).toBeNull();
});
