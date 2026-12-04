/**
 * Maple Command's teacher applications (in the Verification Queue): the submitted applications, each
 * opened to its answers and documents, then approved, or declined with a reason the teacher sees.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { components } from '@/lib/api/schema';

type Summary = components['schemas']['TeacherApplicationSummary'];
type Full = components['schemas']['TeacherApplication'];

const mockApprove = jest.fn();
const mockDecline = jest.fn();
let mockQueue: Summary[] | undefined = [];
let mockOpen: Full | undefined;
const done = () => Promise.resolve({ status: 'done', value: null });

jest.mock('./teacher-applications-api', () => ({
  useApplicationQueue: () => ({ data: mockQueue, isError: false, refetch: jest.fn() }),
  useApplicationDetail: () => ({ data: mockOpen, isError: false }),
  useApproveApplication: () => ({ submit: mockApprove, busy: false, error: null }),
  useDeclineApplication: () => ({ submit: mockDecline, busy: false, error: null }),
}));

// eslint-disable-next-line import/first -- the screen must load after the mock above
import { TeacherApplications } from './TeacherApplications';

const PATRICK: Summary = {
  user: 7,
  full_name: 'Patrick Okello',
  email: 'patrick@example.com',
  status: 'submitted',
  subjects: ['Mathematics', 'Physics'],
  country: 'UG',
  submitted_at: '2026-12-05T10:00:00Z',
  decided_at: null,
};

const FULL: Full = {
  user: 7,
  full_name: 'Patrick Okello',
  email: 'patrick@example.com',
  status: 'submitted',
  answers: { bio: 'Passionate mathematics teacher.', subjects: ['Mathematics', 'Physics'], country: 'UG' },
  documents: [{ id: 'd1', kind: 'government_id', file_name: 'national-id.pdf', content_type: 'application/pdf', size: 2048, uploaded_at: '2026-12-05T09:00:00Z', url: '/api/v1/teacher-application/documents/d1/file/?exp=1&sig=a' }],
  photo_url: null,
  missing: [],
  submitted_at: '2026-12-05T10:00:00Z',
  decided_at: null,
  decline_reason: '',
};

const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TeacherApplications />
    </QueryClientProvider>,
  );

describe("Maple Command's teacher applications", () => {
  beforeEach(() => {
    mockQueue = [PATRICK];
    mockOpen = FULL;
    mockApprove.mockReset().mockImplementation(done);
    mockDecline.mockReset().mockImplementation(done);
  });

  it('lists the submitted applications with who sent them and what they teach', async () => {
    await draw();
    expect(screen.getByText('Patrick Okello')).toBeTruthy();
    expect(screen.getByText(/Mathematics, Physics/)).toBeTruthy();
  });

  it('says so when no application is waiting', async () => {
    mockQueue = [];
    await draw();
    expect(screen.getByText('No applications here')).toBeTruthy();
  });

  it('opens an application to its answers and documents, and approves it', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: /Open Patrick Okello's application/ })));
    expect(screen.getByText('Passionate mathematics teacher.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open national-id.pdf' })).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Approve and verify' })));
    expect(mockApprove).toHaveBeenCalledWith(7);
  });

  it('declines only with a reason, and sends that reason', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: /Open Patrick Okello's application/ })));
    const decline = screen.getByRole('button', { name: 'Decline with this reason' });
    expect(decline.props.accessibilityState.disabled).toBe(true);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason the teacher will see'), 'Your ID was not readable.'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Decline with this reason' })));
    expect(mockDecline).toHaveBeenCalledWith({ user: 7, reason: 'Your ID was not readable.' });
  });
});
