/**
 * The Apply to Teach page (/teachers/apply) in a real build: a signed-out visitor is asked to create a
 * teacher account or sign in; a teacher fills the five steps, which are saved as a draft, and submits
 * once both confirmations are ticked. There is no video step: Maple keeps no video.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ApplicationState } from './application-api';
import { type Application, EMPTY_ANSWERS } from './application';

let mockAuth: 'signedIn' | 'signedOut' = 'signedIn';
let mockState: ApplicationState = { status: 'loading' };
const mockSave = jest.fn();
const mockSubmit = jest.fn();
const done = (value: unknown) => Promise.resolve({ status: 'done', value });

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('../teachers-api', () => ({ useSiteTeachers: () => null }));
jest.mock('./application-api', () => ({
  ...jest.requireActual('./application-api'),
  useTeacherApplication: () => mockState,
  useSaveAnswers: () => ({ submit: mockSave, busy: false, error: null }),
  useSubmitApplication: () => ({ submit: mockSubmit, busy: false, error: null }),
  useUploadDocument: () => ({ submit: jest.fn(), busy: false, error: null }),
  useRemoveDocument: () => ({ submit: jest.fn(), busy: false, error: null }),
  useUploadPhoto: () => ({ submit: jest.fn(), busy: false, error: null }),
  useSubjectNames: () => ['Mathematics', 'Physics'],
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: mockAuth, user: null, demo: false, signIn: jest.fn(), signOut: jest.fn() }),
  useStartFree: () => jest.fn(),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/teachers/apply',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import ApplyRoute from '@/app/teachers/apply';

const DRAFT: Application = {
  status: 'draft',
  fullName: 'Patrick Okello',
  email: 'patrick@example.com',
  answers: { ...EMPTY_ANSWERS, city: 'Kampala' },
  documents: [],
  photo: null,
  missing: ['your phone number'],
  submittedAt: null,
  declineReason: '',
};

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ApplyRoute />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('the Apply to Teach page', () => {
  beforeEach(() => {
    mockAuth = 'signedIn';
    mockState = { status: 'ready', application: DRAFT };
    mockSave.mockReset().mockImplementation(done);
    mockSubmit.mockReset().mockImplementation(done);
    jest.mocked(router.push).mockClear();
  });

  it('asks a signed-out visitor to create a teacher account or sign in first', async () => {
    mockAuth = 'signedOut';
    await draw();
    expect(screen.getByText('Apply to Teach on Maple')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Create a teacher account' })));
    expect(router.push).toHaveBeenCalledWith('/sign-up?role=teacher');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign in to apply' })));
    expect(router.push).toHaveBeenCalledWith('/sign-in');
  });

  it('tells an account that is not a teacher account that only teachers apply', async () => {
    mockState = { status: 'not_teacher' };
    await draw();
    expect(screen.getByText(/Only a teacher account can apply/)).toBeTruthy();
  });

  it("starts with the teacher's personal details, their name and email from the account", async () => {
    await draw();
    expect(screen.getByText('1. Personal Details')).toBeTruthy();
    expect(screen.getByDisplayValue('Patrick Okello')).toBeTruthy();
    expect(screen.getByDisplayValue('patrick@example.com')).toBeTruthy();
    expect(screen.getByDisplayValue('Kampala')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Male' })).toBeTruthy();
  });

  it('saves the answers as a draft, and saves them again before moving on', async () => {
    await draw();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Phone Number'), '772345678'));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Female' })));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save as Draft' })));
    expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ phone: '772345678', gender: 'female', city: 'Kampala' }));
    expect(screen.getByText('Draft saved.')).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Next: Teaching Profile' })));
    expect(mockSave).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Short Bio \(for your teacher profile\)/)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Back' })));
    expect(screen.getByText('1. Personal Details')).toBeTruthy();
  });

  it('stays on the step and shows why when the draft could not be saved', async () => {
    mockSave.mockImplementation(() => Promise.resolve({ status: 'failed', error: new Error('Choose your country from the list.') }));
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Next: Teaching Profile' })));
    expect(screen.getByText('Choose your country from the list.')).toBeTruthy();
    expect(screen.getByText('1. Personal Details')).toBeTruthy();
  });

  it('submits only once both confirmations are ticked, and asks for no video', async () => {
    mockState = { status: 'ready', application: { ...DRAFT, missing: [] } };
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Go to Review & Submit' })));
    expect(screen.getByText('Application Ready')).toBeTruthy();
    expect(screen.queryByText(/video/i)).toBeNull();

    const send = screen.getByRole('button', { name: 'Submit Application' });
    expect(send.props.accessibilityState.disabled).toBe(true);
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: /accurate and complete/ })));
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: /Terms of Service/ })));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Submit Application' })));
    expect(mockSubmit).toHaveBeenCalledWith({ confirm_accurate: true, accept_terms: true });
  });

  it('lists what is still needed instead of calling the application ready', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Go to Review & Submit' })));
    expect(screen.queryByText('Application Ready')).toBeNull();
    expect(screen.getByText('your phone number')).toBeTruthy();
  });

  it('shows a submitted application as being reviewed, without letting it change', async () => {
    mockState = { status: 'ready', application: { ...DRAFT, status: 'submitted', submittedAt: '2026-12-05T10:00:00Z' } };
    await draw();
    expect(screen.getByText('Maple is reviewing your application')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save as Draft' })).toBeNull();
  });

  it("shows why Maple declined an application, and lets the teacher change it and send it again", async () => {
    mockState = { status: 'ready', application: { ...DRAFT, status: 'declined', declineReason: 'Your ID was not readable.' } };
    await draw();
    expect(screen.getByText('Your ID was not readable.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save as Draft' })).toBeTruthy();
  });
});
