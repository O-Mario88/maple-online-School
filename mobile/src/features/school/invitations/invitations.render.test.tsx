/**
 * Someone who already has a Maple account answers a school's invitation here (Edwin, 22 Dec 2026). The page lists
 * only their own invitations still waiting, and each can be accepted or declined.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useMe: () => ({ data: { id: 7, full_name: 'Grace Achieng' } }) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { InvitationsScreen } from './InvitationsScreen';

const row = (id: number, user: number, status: string, institution_name: string, role = 'class_teacher') => ({
  id, user, full_name: 'x', email: 'x@y.z', institution: id * 10, institution_name, role, status, joined_at: '2026-12-22T10:00:00Z',
});

const learner = (id: number, over: object = {}) => ({
  id, school: 'Acceptance High School', class: 'S1', message: 'Join us.', learner: 'Noah Kizza', yours: true, needs_parent: true, learner_agreed: false, parent_agreed: false, expires_at: '2027-01-14T10:00:00Z', ...over,
});
/** The API's two lists: staff memberships, and invitations to a learner. */
const api = (results: object[], invitations: object[] = []) =>
  mockGet.mockImplementation((path: string) => Promise.resolve({ data: path === '/api/v1/learner-invitations/' ? { invitations } : { results } }));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <InvitationsScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );

describe('the invitations page', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    api([
      row(1, 7, 'pending', 'Kampala Hill School'),
      row(2, 7, 'active', 'Mbale Parents School'),
      row(3, 9, 'pending', 'Someone Else School'),
      row(4, 7, 'pending', 'Gulu High School', 'dos'),
    ]);
  });

  it('lists only the signed-in person’s invitations that are still waiting', async () => {
    await draw();
    expect(await screen.findByText('Kampala Hill School')).toBeTruthy();
    expect(screen.getByText('Gulu High School')).toBeTruthy();
    expect(screen.getByText('Invited as Director of studies')).toBeTruthy();
    expect(screen.queryByText('Mbale Parents School')).toBeNull();
    expect(screen.queryByText('Someone Else School')).toBeNull();
  });

  it('accepts and declines through the API', async () => {
    mockPost.mockResolvedValue({ data: { id: 1 } });
    await draw();
    await screen.findByText('Kampala Hill School');
    fireEvent.press(screen.getByRole('button', { name: 'Accept the invitation from Kampala Hill School' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/api/v1/institution-memberships/{id}/accept/', { params: { path: { id: 1 } } }));
    fireEvent.press(screen.getByRole('button', { name: 'Decline the invitation from Gulu High School' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/api/v1/institution-memberships/{id}/decline/', { params: { path: { id: 4 } } }));
  });

  it('says so when nothing is waiting', async () => {
    api([row(2, 7, 'active', 'Mbale Parents School')]);
    await draw();
    expect(await screen.findByText('No invitations waiting')).toBeTruthy();
  });

  it('lets a learner under 18 accept, and says their parent has to agree too', async () => {
    api([], [learner(5)]);
    mockPost.mockResolvedValue({ data: { status: 'waiting' } });
    await draw();
    expect(await screen.findByText('To join as a learner in S1. Your parent has to agree too.')).toBeTruthy();
    expect(screen.getByText('“Join us.”')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Accept the invitation from Acceptance High School' }));
    expect(await screen.findByText('You join Acceptance High School once your parent agrees too.')).toBeTruthy();
    expect(mockPost).toHaveBeenCalledWith('/api/v1/learner-invitations/{invitation}/answer/', { params: { path: { invitation: 5 } }, body: { accept: true } });
  });

  it('lets a parent answer for their child', async () => {
    api([], [learner(5, { yours: false, learner_agreed: true })]);
    mockPost.mockResolvedValue({ data: { status: 'joined' } });
    await draw();
    expect(await screen.findByText('For Noah Kizza to join as a learner in S1.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Accept the invitation from Acceptance High School' }));
    expect(await screen.findByText('Noah Kizza has joined Acceptance High School.')).toBeTruthy();
  });

  it('says so when they have accepted and it still waits', async () => {
    api([], [learner(5, { learner_agreed: true })]);
    await draw();
    expect(await screen.findByText('You have accepted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept the invitation from Acceptance High School' })).toBeNull();
  });
});
