/** The past paper page from the API (GET /api/v1/site/past-papers/{board}/{subject}/{year}/), for real builds. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import { type PaperPage, paperPageFromApi } from './paper';

const STALE_MS = 5 * 60_000;
const YEAR = /^\d{4}$/;

export type PaperState = { status: 'loading' } | { status: 'missing' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: PaperPage };

/** The paper at this address: loading, missing (no such published paper), failed (with a retry), or ready. */
export function usePastPaper(board: string | undefined, subject: string | undefined, year: string | undefined): PaperState {
  const valid = !!board && !!subject && !!year && YEAR.test(year);
  const query = useQuery({
    enabled: valid,
    queryKey: ['site', 'past-papers', board?.toLowerCase(), subject?.toLowerCase(), year],
    queryFn: async (): Promise<PaperPage | null> => {
      const { data, error, response } = await api.GET('/api/v1/site/past-papers/{board}/{subject}/{year}/', {
        params: { path: { board: board ?? '', subject: subject ?? '', year: Number(year) } },
      });
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load this past paper.');
      return paperPageFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (!valid || query.data === null) return { status: 'missing' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', page: query.data };
}
