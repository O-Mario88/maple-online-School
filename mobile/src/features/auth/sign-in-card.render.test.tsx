/**
 * The sign-in card in a real build: it offers only the ways to sign in that exist (T-07, SP-011).
 * Email and password is the only one today, so the card opens on that form, with no WhatsApp,
 * phone, Google, Apple or passkey rows that could only say "coming soon".
 */
import { act, render, screen } from '@testing-library/react-native';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockApi: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ signIn: jest.fn() }),
  useStartFree: () => null,
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a jest.mock factory can't use imports
  Link: ({ children }: { children: string }) => require('react').createElement(require('react-native').Text, null, children),
}));

// eslint-disable-next-line import/first -- the card must load after the mocks above
import { SignInCard } from './SignInCard';
// eslint-disable-next-line import/first -- the card must load after the mocks above
import { forgetAfterSignIn, namePage, pageOnScreen, signInRanOut } from '@/lib/auth/after-sign-in';

describe('sign-in card in a real build', () => {
  it('opens on email and password and offers no method that does not exist', async () => {
    await render(<SignInCard />);
    expect(screen.getByText('Email')).toBeTruthy();
    expect(screen.getByText('Password')).toBeTruthy();
    for (const missing of [/WhatsApp/, /Phone \+ PIN/, /Google/, /Apple/, /passkey/i, /Other ways to sign in/, /coming soon/i]) {
      expect(screen.queryByText(missing)).toBeNull();
    }
  });
});

describe('signing in again after the sign-in ran out', () => {
  afterEach(() => act(async () => forgetAfterSignIn()));

  it('says so, names the page and says what was written is kept', async () => {
    await render(<SignInCard />);
    expect(screen.queryByText(/ran out/)).toBeNull();
    pageOnScreen('/learn/assignments/201?tab=brief');
    namePage('/learn/assignments/201', 'Percentages from the worksheet');
    await act(async () => signInRanOut({ kept: true, person: 7 }));
    expect(screen.getByText('Your sign-in ran out. Sign in to go back to Percentages from the worksheet. What you wrote is kept on this device.')).toBeTruthy();
  });

  it('names a page by its address when it has no name of its own', async () => {
    pageOnScreen('/learn/past-papers');
    signInRanOut({ kept: false });
    await render(<SignInCard phone />);
    expect(screen.getByText('Your sign-in ran out. Sign in to go back to Past papers.')).toBeTruthy();
  });

  it('only asks them to carry on when it was their home', async () => {
    pageOnScreen('/');
    signInRanOut({ kept: false });
    await render(<SignInCard />);
    expect(screen.getByText('Your sign-in ran out. Sign in to carry on.')).toBeTruthy();
  });
});
