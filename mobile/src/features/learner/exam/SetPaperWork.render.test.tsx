/** Where a learner's set past paper opens from their assignments (acceptance audit PP08). */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { SetPaperWork } from './SetPaperWork';

const mockPush = jest.fn();
const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (href: unknown) => mockPush(href) },
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

const PAPER = { id: 2, timed: true, opens_at: '2027-01-02T06:00:00Z', name: 'UCE Mathematics 2025, Paper 1', minutes: 150, label: 'maple_practice' } as const;
const WORK = { paper: PAPER, closed: false, status: 'due', due_at: '2027-01-02T10:00:00Z', title: 'Mock' } as const;
const HERE = { pathname: '/learn/paper', params: { id: '2' } };

beforeEach(() => jest.clearAllMocks());

it('opens the paper itself while it can still be sat', async () => {
  await render(<SetPaperWork work={WORK} paper={PAPER} />);
  expect(mockRedirect).toHaveBeenCalledWith(HERE);
});

it('says a paper handed in is with the teacher once it has closed, and opens its answers', async () => {
  await render(<SetPaperWork work={{ ...WORK, closed: true, status: 'submitted' }} paper={PAPER} />);
  expect(mockRedirect).not.toHaveBeenCalled();
  expect(screen.getByText(/Your teacher marks what you wrote, then sends your result/)).toBeTruthy();
  await fireEvent.press(screen.getByText('See the answers'));
  expect(mockPush).toHaveBeenCalledWith(HERE);
});

it('says a paper nobody handed in has closed, and offers it as practice', async () => {
  await render(<SetPaperWork work={{ ...WORK, closed: true }} paper={PAPER} />);
  expect(screen.getByText(/You didn’t hand it in/)).toBeTruthy();
  expect(screen.getByText('Practise this paper')).toBeTruthy();
});
