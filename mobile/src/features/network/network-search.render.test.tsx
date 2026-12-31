import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { foundGroups, sampleFound } from '@/lib/network/search';

import { NetworkSearch } from './NetworkSearch';

const mockGet = jest.fn();
const mockPush = jest.fn();
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost', api: { GET: (path: string, o: unknown) => mockGet(path, o) } }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));

const LABEL = 'Search for schools, people, posts';
const EMPTY = { schools: [], teachers: [], posts: [], opportunities: [] };

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <NetworkSearch label={LABEL} />
    </QueryClientProvider>,
  );

// Acceptance audit A115: typing "Kampala" and pressing Enter changed nothing and asked the server nothing.
describe('the School Network search box', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists what it finds in groups and opens the one pressed', async () => {
    mockGet.mockResolvedValue({ data: sampleFound('Kampala') });
    await show();
    await fireEvent.changeText(screen.getByLabelText(LABEL), 'Kampala');
    await waitFor(() => expect(screen.getByText('Kampala Science Academy')).toBeTruthy());
    expect(mockGet).toHaveBeenCalledWith('/api/v1/network/search/', { params: { query: { q: 'Kampala' } } });
    for (const g of ['Schools', 'Teachers', 'Posts', 'Opportunities']) expect(screen.getByText(g)).toBeTruthy();
    expect(screen.getByText('Kampala · O-Level and A-Level')).toBeTruthy();
    await fireEvent.press(screen.getByText('Active Learning in Large Classes'));
    expect(mockPush).toHaveBeenCalledWith('/network?post=1');
    expect(screen.queryByText('Schools')).toBeNull();
  });

  it('says when nothing is found, and when the search failed', async () => {
    mockGet.mockResolvedValueOnce({ data: EMPTY }).mockResolvedValueOnce({ error: { detail: 'Too many searches. Wait a minute.' } });
    await show();
    await fireEvent.changeText(screen.getByLabelText(LABEL), 'zzz');
    await waitFor(() => expect(screen.getByText('Nothing found for “zzz”.')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText(LABEL), 'zzzz');
    await waitFor(() => expect(screen.getByText('Too many searches. Wait a minute.')).toBeTruthy());
  });

  it('opens each kind on its own page and leaves empty groups out', () => {
    const hrefs = foundGroups({ ...sampleFound('Kampala'), posts: [] }).map((g) => [g.title, g.rows[0].href]);
    expect(hrefs).toEqual([
      ['Schools', '/network/schools/kampala-hill-school'],
      ['Teachers', '/@sarah-kimani'],
      ['Opportunities', '/network/schools/kampala-hill-school'],
    ]);
  });
});
