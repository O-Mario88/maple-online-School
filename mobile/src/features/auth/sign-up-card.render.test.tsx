/**
 * The sign-up card in a real build offers only sign-up methods that exist (T-07, SP-011): the email
 * form, with no Google, Apple or Microsoft buttons that could only say "coming soon".
 *
 * Its class list is the classes Maple teaches, Primary 4 to Senior 6 (docs/curriculum-ncdc.md, N1).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
const mockPost = jest.fn();
let mockLink: { role?: string; code?: string } = {};
const mockPut = jest.fn((..._: unknown[]) => Promise.resolve({}));
jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), api: { POST: (...args: unknown[]) => mockPost(...args), PUT: (...args: unknown[]) => mockPut(...args) } }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockLink,
}));

// eslint-disable-next-line import/first -- the card must load after the mocks above
import { SignUpCard } from './SignUpCard';
// eslint-disable-next-line import/first -- as above
import { takeAfterSignIn } from '@/lib/auth/after-sign-in';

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

  it('signs a learner under 18 up and tells them a parent or guardian agrees next', async () => {
    mockPost.mockResolvedValue({ data: { id: 7, email: 'joseph@school.test', full_name: 'Joseph Nakato', role: 'student', country_code: 'UG', email_verified: false, guardian_status: 'pending' } });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SignUpCard />
      </QueryClientProvider>,
    );
    await fireEvent.changeText(screen.getByLabelText('First name'), 'Joseph');
    await fireEvent.changeText(screen.getByLabelText('Last name'), 'Nakato');
    await fireEvent.press(screen.getByText('Select your class/grade'));
    await fireEvent.press(screen.getByText('Primary 6'));
    const born = new Date().getFullYear() - 12;
    await fireEvent.changeText(screen.getByLabelText('Date of birth, day month year'), `0101${born}`);
    await fireEvent.changeText(screen.getByLabelText('Email address'), 'joseph@school.test');
    await fireEvent.changeText(screen.getByLabelText('Create password'), 'Kampala-Rains-2026');
    await fireEvent.press(screen.getAllByText('Create Account')[0]);
    await waitFor(() => expect(screen.getByText('Check your email')).toBeTruthy());
    expect(mockPost).toHaveBeenCalledWith('/api/v1/auth/register/', expect.objectContaining({ body: expect.objectContaining({ date_of_birth: `${born}-01-01` }) }));
    expect(screen.getByText(/parent or guardian/i)).toBeTruthy();
    const reports = mockPut.mock.calls.map(([, call]) => call as { params: { path: { journey: string } }; body: object });
    const visit = reports[0].params.path.journey;
    expect(mockPost).toHaveBeenCalledWith('/api/v1/auth/register/', expect.objectContaining({ body: expect.objectContaining({ journey: expect.any(String) }) }));
    expect(visit).toMatch(/^[0-9a-f-]{36}$/);
    expect(reports.some((c) => 'step' in c.body && c.body.step === 'class_choice')).toBe(true);
    expect(JSON.stringify(reports)).not.toMatch(/joseph/i);
  });

  it('says what is wrong under each field at once, marks it, and lets go as each is put right', async () => {
    mockPost.mockReset();
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SignUpCard />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('Enter your first name.')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Last name'), 'Nakato');
    await fireEvent.changeText(screen.getByLabelText('Email address'), 'joseph');
    await fireEvent.press(screen.getAllByText('Create Account')[0]);
    for (const why of ['Enter your first name.', 'Choose your class or grade.', /real date of birth/, 'Enter a valid email address.', 'Use at least 8 characters.']) {
      expect(screen.getByText(why)).toBeTruthy();
    }
    expect(screen.getByLabelText('First name').props['aria-invalid']).toBe(true);
    expect(screen.getByLabelText('Last name').props['aria-invalid']).toBeUndefined();
    expect(screen.getByLabelText('Last name').props.value).toBe('Nakato');
    await fireEvent.changeText(screen.getByLabelText('First name'), 'Joseph');
    expect(screen.queryByText('Enter your first name.')).toBeNull();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  describe('for a parent', () => {
    afterEach(() => {
      mockLink = {};
      mockPost.mockReset();
    });
    const card = () => (
      <QueryClientProvider client={new QueryClient()}>
        <SignUpCard />
      </QueryClientProvider>
    );

    it('asks for the claim code first when they come without one', async () => {
      mockLink = { role: 'parent' };
      await render(card());
      expect(screen.getByText('Claim your child')).toBeTruthy();
      expect(screen.queryByLabelText('Email address')).toBeNull();
    });

    it('makes their account with the code, then takes them back to link their child', async () => {
      mockLink = { role: 'parent', code: 'ABCD-EFG2' };
      mockPost.mockResolvedValue({ data: { id: 8, email: 'paula@home.test', full_name: 'Paula Achan', role: 'parent', country_code: 'UG', email_verified: false, guardian_status: 'not_required' } });
      await render(card());
      expect(screen.getByLabelText('Claim code').props.value).toBe('ABCDEFG2');
      expect(screen.queryByText('Claim your child')).toBeNull();
      await fireEvent.changeText(screen.getByLabelText('First name'), 'Paula');
      await fireEvent.changeText(screen.getByLabelText('Last name'), 'Achan');
      await fireEvent.changeText(screen.getByLabelText('Email address'), 'paula@home.test');
      await fireEvent.changeText(screen.getByLabelText('Create password'), 'Kampala-Rains-2026');
      await fireEvent.press(screen.getAllByText('Create Account')[0]);
      await waitFor(() => expect(screen.getByText('Check your email')).toBeTruthy());
      expect(mockPost).toHaveBeenCalledWith('/api/v1/auth/register/', expect.objectContaining({ body: expect.objectContaining({ role: 'parent', claim_code: 'ABCDEFG2' }) }));
      expect(screen.getByText(/link your child/i)).toBeTruthy();
      expect(takeAfterSignIn()).toBe('/claim-child?code=ABCDEFG2');
    });
  });
});
