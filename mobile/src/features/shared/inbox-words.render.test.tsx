import { render, screen } from '@testing-library/react-native';

import InboxScreen from '@/app/(app)/inbox';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), back: jest.fn(), canGoBack: () => true }, useIsFocused: () => true, usePathname: () => '/inbox' }));
jest.mock('expo-router/head', () => () => null);
jest.mock('@/lib/inbox/queries', () => ({
  useInbox: () => ({ data: [], isPending: false, isError: false }),
  useMarkRead: () => ({ mutate: jest.fn(), isPending: false, error: null }),
}));

// Learners and teachers read this page too: theirs is about work, marks and messages.
test('the notifications page speaks to everyone, not only to those who pay', async () => {
  await render(<InboxScreen />);
  expect(screen.getByText('What has happened in your learning, classes, school and payments')).toBeTruthy();
  expect(screen.getByText('New work, marks, messages, invoices and school decisions will appear here.')).toBeTruthy();
});
