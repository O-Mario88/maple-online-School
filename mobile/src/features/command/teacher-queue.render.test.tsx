/**
 * Maple Command's Teacher Verification Queue on real applications: the tabs and their counts, each row's
 * documents, the search, the applicant opened in the side panel, and the decision (approve, or decline
 * with a reason the teacher sees). On a phone the list opens the review.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import type { components } from '@/lib/api/schema';

type Summary = components['schemas']['TeacherApplicationSummary'];
type Full = components['schemas']['TeacherApplication'];

const mockApprove = jest.fn();
const mockDecline = jest.fn();
let mockLists: Record<string, Summary[] | undefined> = {};
let mockDetails: Record<number, Full> = {};
const done = () => Promise.resolve({ status: 'done', value: null });

jest.mock('./teacher-applications-api', () => ({
  useApplicationQueue: (status: string) => ({ data: mockLists[status], isError: false }),
  useApplicationDetail: (user: number | null) => ({ data: user === null ? undefined : mockDetails[user], isError: false }),
  useApproveApplication: () => ({ submit: mockApprove, busy: false, error: null }),
  useDeclineApplication: () => ({ submit: mockDecline, busy: false, error: null }),
}));

// eslint-disable-next-line import/first -- the views must load after the mock above
import { TeacherQueueDesk, TeacherQueuePhone } from './TeacherQueue';

const PATRICK: Summary = {
  user: 7,
  full_name: 'Patrick Okello',
  email: 'patrick@example.com',
  status: 'submitted',
  subjects: ['Mathematics', 'Physics'],
  levels: ['a_level'],
  country: 'UG',
  photo_url: null,
  documents: ['academic', 'government_id'],
  submitted_at: '2026-12-05T10:00:00Z',
  decided_at: null,
};
const RUTH: Summary = { ...PATRICK, user: 8, full_name: 'Ruth Kato', email: 'ruth@example.com', subjects: ['Biology'], country: 'KE', status: 'approved', decided_at: '2026-12-04T10:00:00Z' };

const full = (s: Summary, patch: Partial<Full> = {}): Full => ({
  user: s.user,
  full_name: s.full_name,
  email: s.email,
  status: s.status,
  answers: { bio: 'Passionate mathematics teacher.', subjects: s.subjects, country: s.country, phone: '772345678', dial_code: '+256' },
  documents: [{ id: 'd1', kind: 'government_id', file_name: 'national-id.pdf', content_type: 'application/pdf', size: 2048, uploaded_at: '2026-12-05T09:00:00Z', url: '/x/d1/file/?sig=a' }],
  photo_url: null,
  missing: [],
  submitted_at: s.submitted_at,
  decided_at: s.decided_at,
  decline_reason: '',
  ...patch,
});

const draw = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

describe('the Teacher Verification Queue', () => {
  beforeEach(() => {
    mockLists = { submitted: [PATRICK], approved: [RUTH], declined: [] };
    mockDetails = { 7: full(PATRICK), 8: full(RUTH) };
    mockApprove.mockReset().mockImplementation(done);
    mockDecline.mockReset().mockImplementation(done);
  });

  it('counts the applications on its cards and tabs, and lists them with their documents', async () => {
    await draw(<TeacherQueueDesk />);
    expect(screen.getByLabelText('Total Applications: 2')).toBeTruthy();
    expect(screen.getByLabelText(/^Waiting for Review: 1,/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Waiting for Review/ })).toBeTruthy();
    expect(screen.getAllByText('Patrick Okello').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Government ID').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No teaching license').length).toBeGreaterThan(0);
  });

  it('shows no invented scores or AI checks', async () => {
    await draw(<TeacherQueueDesk />);
    expect(screen.queryByText(/AI Verification/)).toBeNull();
    expect(screen.queryByText(/Quality Score/)).toBeNull();
    expect(screen.queryByText(/Safeguarding/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Export/ })).toBeNull();
  });

  it('opens the waiting application in the panel and approves it', async () => {
    await draw(<TeacherQueueDesk />);
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: /Waiting for Review/ })));
    expect(screen.getByText('Passionate mathematics teacher.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open national-id.pdf' })).toBeTruthy();
    await press('Approve & Verify');
    expect(mockApprove).toHaveBeenCalledWith(7);
  });

  it('declines only with a reason the teacher will see, and sends it', async () => {
    await draw(<TeacherQueueDesk />);
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: /Waiting for Review/ })));
    await press('Decline');
    expect(screen.getByRole('button', { name: 'Decline Application' }).props.accessibilityState.disabled).toBe(true);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Your ID copy was not readable.'));
    await press('Decline Application');
    expect(mockDecline).toHaveBeenCalledWith({ user: 7, reason: 'Your ID copy was not readable.' });
  });

  it('says why a decision failed', async () => {
    mockApprove.mockImplementation(() => Promise.resolve({ status: 'failed', error: new Error('Could not approve that application. Please try again.') }));
    await draw(<TeacherQueueDesk />);
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: /Waiting for Review/ })));
    await press('Approve & Verify');
    expect(screen.getByText('Could not approve that application. Please try again.')).toBeTruthy();
  });

  it('shows a decided application with its decision and no buttons', async () => {
    await draw(<TeacherQueueDesk />);
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: /Approved/ })));
    expect(screen.getAllByText('Ruth Kato').length).toBeGreaterThan(0);
    expect(screen.getByText(/Approved on 4 Dec 2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve & Verify' })).toBeNull();
  });

  it('finds an applicant by subject and says so when none match', async () => {
    await draw(<TeacherQueueDesk />);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search by name, email, country or subject'), 'biology'));
    expect(screen.queryByRole('button', { name: /Review Patrick Okello/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Review Ruth Kato/ })).toBeTruthy();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search by name, email, country or subject'), 'chemistry'));
    expect(screen.getByText('No applications here')).toBeTruthy();
  });

  it('on a phone, lists the applications and opens one to review', async () => {
    await draw(<TeacherQueuePhone />);
    await press(/Review Patrick Okello/);
    expect(screen.getByText('Passionate mathematics teacher.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve & Verify' })).toBeTruthy();
    await press('Back');
    expect(screen.getByRole('button', { name: /Review Ruth Kato/ })).toBeTruthy();
  });
});
