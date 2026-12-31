/** A guardian with no Maple account answers a school's invitation to their child from the emailed link (audit A78). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) },
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { SchoolInvite } from './SchoolInvite';

const TOKEN = 'MCA5NtU2Yyga7KUe8L2vSoywPcevS9LaV7ZmYyU_F68';
const draw = (token = TOKEN) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SchoolInvite token={token} />
    </QueryClientProvider>,
  );
const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  mockGet.mockReset().mockResolvedValue({ data: { learner: 'Noah', school: 'Acceptance High School', class: 'S1' }, response: { status: 200 } });
  mockPost.mockReset();
});

it('says which school and class, and keeps the guardian’s yes', async () => {
  mockPost.mockResolvedValue({ data: { status: 'waiting' } });
  await draw();
  expect(await screen.findByText('Acceptance High School has invited Noah to join it')).toBeTruthy();
  await press('I agree, Noah can join');
  expect(mockPost).toHaveBeenCalledWith('/api/v1/learner-invitations/link/{token}/', { params: { path: { token: TOKEN } }, body: { accept: true } });
  expect(await screen.findByText('Noah joins Acceptance High School once they accept in Maple too.')).toBeTruthy();
});

it('keeps a no', async () => {
  mockPost.mockResolvedValue({ data: { status: 'declined' } });
  await draw();
  await screen.findByText('Acceptance High School has invited Noah to join it');
  await press('Decline');
  expect(await screen.findByText('Noah won’t be joining Acceptance High School. Nothing about their account changes.')).toBeTruthy();
});

it('says when a link was used, or isn’t one', async () => {
  mockGet.mockResolvedValue({ error: {}, response: { status: 410 } });
  await draw();
  expect(await screen.findByText('This link can’t be used')).toBeTruthy();
  await screen.unmount();
  await draw('short');
  expect(screen.getByText('This link isn’t recognised')).toBeTruthy();
});
