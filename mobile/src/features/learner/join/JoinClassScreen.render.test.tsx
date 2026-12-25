/** A join link must lead somewhere: to the class, to signing in first, or to a clear reason it can't. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { takeAfterSignIn } from '@/lib/auth/after-sign-in';

const mockGet = jest.fn();
const mockPost = jest.fn();
let mockStatus = 'signedIn';
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ status: mockStatus }) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/features/auth/AuthChrome', () => ({ AUTH_SKY: 'white', AuthPhoneTop: () => null, AuthTopBar: () => null }));

// eslint-disable-next-line import/first -- the screen must load after the mocks above
import { JoinClassScreen } from './JoinClassScreen';

const CLASS = { title: 'Evening Maths', teacher: 'Sarah N.', subject: 'Mathematics', grade_level: 'O-Level', term_title: 'Term 3 (2026)', joined: false, full: false };

const draw = (code?: string) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } } })}>
        <JoinClassScreen code={code} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockGet.mockResolvedValue({ data: CLASS });
});

it('shows the class before joining it, then says the learner is in', async () => {
  mockPost.mockResolvedValue({ data: { ...CLASS, joined: true } });
  await draw('482915');
  expect(await screen.findByText('Evening Maths')).toBeTruthy();
  expect(mockPost).not.toHaveBeenCalled();
  await press('Join class');
  await waitFor(() => expect(screen.getByText('You’re in the class')).toBeTruthy());
  await press('Open my assignments');
  expect(router.replace).toHaveBeenCalledWith('/learn/assignments');
});

it('says why when the code is wrong, and won’t offer a full class', async () => {
  mockGet.mockResolvedValue({ error: { detail: 'No class has that code. Check it with your teacher.' } });
  await draw('111111');
  expect(await screen.findByText('No class has that code. Check it with your teacher.')).toBeTruthy();
  await screen.unmount();
  mockGet.mockResolvedValue({ data: { ...CLASS, full: true } });
  await draw('482915');
  expect(await screen.findByText('This class is full. Ask your teacher to make room.')).toBeTruthy();
  await press('Join class');
  expect(mockPost).not.toHaveBeenCalled();
});

it('asks a visitor to sign in and brings them back to the class', async () => {
  mockStatus = 'signedOut';
  await draw('482915');
  await press('Sign in');
  expect(router.push).toHaveBeenCalledWith('/sign-in');
  expect(takeAfterSignIn()).toBe('/join/482915');
  expect(mockGet).not.toHaveBeenCalled();
});

it('takes a typed code', async () => {
  await draw();
  await act(async () => void fireEvent.changeText(screen.getByLabelText('Class code'), '482-915'));
  await press('Continue');
  expect(router.replace).toHaveBeenCalledWith('/join/482915');
});
