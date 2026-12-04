/**
 * The teacher's own Verification page shows where their application to teach stands, and opens it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { ApplicationState } from './application-api';
import { type Application, EMPTY_ANSWERS } from './application';

let mockState: ApplicationState = { status: 'loading' };

jest.mock('./application-api', () => ({ useTeacherApplication: () => mockState }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));

// eslint-disable-next-line import/first -- the card must load after the mocks above
import { ApplicationStatusCard } from './ApplicationStatusCard';

const APP: Application = {
  status: 'draft',
  fullName: 'Patrick Okello',
  email: 'patrick@example.com',
  answers: EMPTY_ANSWERS,
  documents: [],
  photo: null,
  missing: ['your phone number', 'a profile photo'],
  submittedAt: null,
  declineReason: '',
};

describe("the teacher's application on their Verification page", () => {
  beforeEach(() => jest.mocked(router.push).mockClear());

  it('asks a teacher with a draft to finish it, and opens the form', async () => {
    mockState = { status: 'ready', application: APP };
    await render(<ApplicationStatusCard />);
    expect(screen.getByText('Not sent yet')).toBeTruthy();
    expect(screen.getByText(/2 things still needed/)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Continue your application' })));
    expect(router.push).toHaveBeenCalledWith('/teachers/apply');
  });

  it("shows Maple's reason when it declined the application", async () => {
    mockState = { status: 'ready', application: { ...APP, status: 'declined', declineReason: 'Your ID was not readable.' } };
    await render(<ApplicationStatusCard />);
    expect(screen.getByText('Declined')).toBeTruthy();
    expect(screen.getByText(/Your ID was not readable\./)).toBeTruthy();
  });

  it('shows nothing for an account that is not a teacher account', async () => {
    mockState = { status: 'not_teacher' };
    await render(<ApplicationStatusCard />);
    expect(screen.queryByText('Teaching application')).toBeNull();
  });
});
