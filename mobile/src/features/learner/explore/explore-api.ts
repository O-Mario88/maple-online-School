/**
 * What the learner's Explore & Learn page reads in a real build: the catalogue (GET /api/v1/catalogue/),
 * their set-up's country (GET /api/v1/curriculum/setup/), their subject marks, their classes' live
 * sessions and the home's live-class picture. Only the catalogue is needed to draw the page; the rest
 * adds to it when it loads.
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
    queryKey: ['catalogue', 'items'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/catalogue/');
      if (error || !data) throw new Error('Could not load the catalogue.');
      return data.results;
    },
    staleTime: STALE_MS,
  });
  // The same key as the set-up page, so the two share what they read.
  const setup = useQuery({
    queryKey: ['curriculum', 'setup'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/curriculum/setup/');
      if (error || !data) throw new Error('Could not load your set-up.');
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
            catalogue: catalogue.data,
            country: setup.data?.setup?.country ?? null,
            marks: mySubjects(marks.data ?? []),
            sessions: sessions.data ?? [],
            livePhoto: livePhoto ? { uri: `${API_URL}${livePhoto}` } : null,
            now,
          })
        : null,
    [catalogue.data, setup.data, marks.data, sessions.data, livePhoto, now],
  );
  if (catalogue.isError) return { status: 'failed', retry: () => void catalogue.refetch() };
  if (!page) return { status: 'loading' };
  return { status: 'ready', page };
}
