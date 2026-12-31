/**
 * A teacher asks a learner into a study squad, and the learner says yes or no (acceptance audit SQ02, SQ03, SQ05;
 * approved by Edwin 30 December 2026: "build them"). Nobody joins without a yes, a no costs nothing, and one who chose
 * to be in a squad may leave it.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockReplace = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) }, session: { fetch: jest.fn() }, API_URL: 'http://api.test' }));
jest.mock('expo-router', () => ({ router: { replace: (to: unknown) => mockReplace(to), push: jest.fn() } }));

// eslint-disable-next-line import/first -- load after the mocks
import type { SquadInvitation } from './invitations';
// eslint-disable-next-line import/first -- load after the mocks
import { LeaveSquad } from './LeaveSquad';
// eslint-disable-next-line import/first -- load after the mocks
import { SquadInvitations } from './SquadInvitations';

const asked = (over: Partial<SquadInvitation> = {}): SquadInvitation => ({
  id: 9, status: 'open', squad: 'Audit Fractions', subject: 'Mathematics', class_title: 'Mathematics', level: 'S1', topic: 'Fractions', outcomes: [],
  purpose: 'Four weeks on fractions before the test', alternative: 'The same practice alone, on My Plan.', respond_by: '2027-01-06',
  starts_on: '', ends_on: '', teacher: 'Tessa Nakimuli', members: 4, full: false, ...over,
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
async function draw(invitations: readonly SquadInvitation[], phone = false) {
  mockGet.mockResolvedValue({ data: { invitations } });
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
      <SquadInvitations phone={phone} />
    </QueryClientProvider>,
  );
  await settle();
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-31T09:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'] });
  [mockGet, mockPost, mockReplace].forEach((m) => m.mockReset());
});
afterEach(() => jest.useRealTimers());

describe('the invitation to a study squad', () => {
  it('says who asks, how many are in it, until when, and what a no means', async () => {
    await draw([asked()]);
    expect(screen.getByText('You are invited to Audit Fractions')).toBeTruthy();
    expect(screen.getByText('From Tessa Nakimuli · S1 Mathematics · 4 learners · answer by Wed 6 Jan 2027')).toBeTruthy();
    expect(screen.getByText('Four weeks on fractions before the test.')).toBeTruthy();
    expect(screen.getByText('If you say no: The same practice alone, on My Plan. Saying no costs you nothing.')).toBeTruthy();
  });

  it('leaves the size out on a phone, as drawn', async () => {
    await draw([asked()], true);
    expect(screen.getByText('From Tessa Nakimuli · S1 Mathematics · answer by Wed 6 Jan 2027')).toBeTruthy();
  });

  it('joins on a yes and opens the squad', async () => {
    mockPost.mockResolvedValue({ data: { in_squad: true, squad: 'audit-fractions-14' } });
    await draw([asked()]);
    await fireEvent.press(screen.getByLabelText('Join the squad: Audit Fractions'));
    await settle();
    expect(mockPost).toHaveBeenCalledWith('/api/v1/learner/squads/invitations/{invitation}/', { params: { path: { invitation: 9 } }, body: { answer: 'accept' } });
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/learn/squads/[id]', params: { id: 'audit-fractions-14' } });
  });

  it('keeps the learner where they are on a no, and still lets them change their mind', async () => {
    mockPost.mockImplementation(async () => {
      mockGet.mockResolvedValue({ data: { invitations: [asked({ status: 'declined' })] } });
      return { data: { in_squad: false, squad: '' } };
    });
    await draw([asked()]);
    await fireEvent.press(screen.getByLabelText('No, thank you: Audit Fractions'));
    await settle();
    await waitFor(() => expect(screen.getByText('You said no to Audit Fractions')).toBeTruthy());
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByText('No, thank you')).toBeNull();
    expect(screen.getByLabelText('Join the squad: Audit Fractions')).toBeTruthy();
  });

  it('says why when the server refuses, and when the squad is full', async () => {
    mockPost.mockResolvedValue({ error: { detail: 'This squad is full. Ask your teacher for a place, or do what they suggest instead.' } });
    await draw([asked()]);
    await fireEvent.press(screen.getByLabelText('Join the squad: Audit Fractions'));
    await settle();
    expect(screen.getByText(/^This squad is full\./)).toBeTruthy();
  });

  it('does not offer a place there is no room for', async () => {
    await draw([asked({ full: true })]);
    expect(screen.getByText('The squad is full just now. Ask your teacher for a place.')).toBeTruthy();
    expect(screen.getByLabelText('Join the squad: Audit Fractions').props.accessibilityState?.disabled).toBe(true);
  });

  it('draws nothing where nobody asked', async () => {
    await draw([]);
    expect(screen.queryByText(/invited/)).toBeNull();
  });
});

describe('leaving a study squad', () => {
  it('says what changes, who is told and until when they may come back', async () => {
    const leave = jest.fn(async () => undefined);
    await render(<LeaveSquad name="Market Percentages" until="2027-01-06" onLeave={leave} onClose={jest.fn()} />);
    expect(screen.getByText('Leave Market Percentages?')).toBeTruthy();
    expect(screen.getByText('Your teacher is told. Your marks don’t change. You can join again until Wed 6 Jan 2027.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Leave the squad'));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('shows why it was refused, and stays open', async () => {
    const leave = jest.fn(async () => { throw new Error('Your teacher placed you in this squad.'); });
    await render(<LeaveSquad name="Market Percentages" until="" onLeave={leave} onClose={jest.fn()} />);
    expect(screen.getByText(/Ask your teacher if you want to come back\.$/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Leave the squad'));
    await settle();
    expect(screen.getByText('Your teacher placed you in this squad.')).toBeTruthy();
  });
});
