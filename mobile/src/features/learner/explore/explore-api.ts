/**
 * What the learner's Explore & Learn page reads in a real build: the catalogue for their curriculum and the curricula
 * they study (GET /api/v1/learner/catalogue/), their subject marks, their classes' live sessions and the home's
 * live-class picture. Only the catalogue is needed to draw the page; the rest adds to it when it loads.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useLearnerHome } from '@/features/learner/home/home-api';
import { api, API_URL } from '@/lib/api/client';
import { useLiveSessions } from '@/lib/lessons/queries';
import { mySubjects } from '@/lib/reports/marks';
import { useMySubjectMarks } from '@/lib/reports/queries';

import { type ExplorePage, exploreFromApi } from './explore-data';

const STALE_MS = 60_000;

export type ExploreState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: ExplorePage };

export function useExplorePage(): ExploreState {
  const now = useMemo(() => new Date(), []);
  const catalogue = useQuery({
    queryKey: ['learner', 'catalogue'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/catalogue/');
      if (error || !data) throw new Error('Could not load the catalogue.');
      return data;
    },
    staleTime: STALE_MS,
  });
  const marks = useMySubjectMarks();
  const sessions = useLiveSessions();
  const home = useLearnerHome();

  const livePhoto = home.data?.photos.live ?? null;
  const page = useMemo(
    () =>
      catalogue.data
        ? exploreFromApi({
            catalogue: catalogue.data.results,
            curricula: catalogue.data.curricula,
            marks: mySubjects(marks.data ?? []),
            sessions: sessions.data ?? [],
            livePhoto: livePhoto ? { uri: `${API_URL}${livePhoto}` } : null,
            now,
          })
        : null,
    [catalogue.data, marks.data, sessions.data, livePhoto, now],
  );
  if (catalogue.isError) return { status: 'failed', retry: () => void catalogue.refetch() };
  if (!page) return { status: 'loading' };
  return { status: 'ready', page };
}
