/**
 * The sign-up card in a real build offers only sign-up methods that exist (T-07, SP-011): the email
 * form, with no Google, Apple or Microsoft buttons that could only say "coming soon".
 *
 * Its class list is the classes Maple teaches, Primary 4 to Senior 6 (docs/curriculum-ncdc.md, N1).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the card must load after the mocks above
import { SignUpCard } from './SignUpCard';

describe('sign-up card in a real build', () => {
  it('shows the email form and no sign-up method that does not exist', async () => {
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SignUpCard />
      </QueryClientProvider>,
    );
    expect(screen.getAllByText('Create Account', { exact: false }).length).toBeGreaterThan(0);
    for (const missing of [/or sign up with/i, /^Google$/, /^Apple$/, /^Microsoft$/, /coming soon/i]) {
      expect(screen.queryByText(missing)).toBeNull();
    }
  });

  it('offers the classes Maple teaches, Primary 4 to Senior 6, and not Primary 1 to 3', async () => {
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SignUpCard />
      </QueryClientProvider>,
    );
    await fireEvent.press(screen.getByText('Select your class/grade'));
    expect(screen.getAllByText(/^(Primary|Senior) \d$/)).toHaveLength(10);
    for (const level of ['Primary 4', 'Primary 7', 'Senior 1', 'Senior 6']) expect(screen.getByText(level)).toBeTruthy();
    for (const level of ['Primary 1', 'Primary 2', 'Primary 3']) expect(screen.queryByText(level)).toBeNull();
  });
});
