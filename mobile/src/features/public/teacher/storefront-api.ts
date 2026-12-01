/**
 * A teacher's storefront from the API (GET /api/v1/storefronts/{handle}/), drawn with the design's
 * components. Its figures, rating and reviews are counted from the database; what the platform has
 * not got (presence, an intro video, following, messages, time slots, shorts) is left out so the
 * page hides it. The design database seeds the sample teacher, so a local real build looks like it.
 */
import { useQuery } from '@tanstack/react-query';

import { figure } from '@/features/public/home/site-home';
import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { TeacherPage, TeacherStat } from './types';

type Storefront = components['schemas']['Storefront'];

function stats(f: Storefront['figures']): TeacherStat[] {
  const taught: TeacherStat = { value: figure(f.students), label: 'Students taught', icon: 'people' };
  if (f.reviews === 0) return [taught];
  return [taught, { value: f.rating.toFixed(1), label: `${f.reviews.toLocaleString('en-US')} ${f.reviews === 1 ? 'review' : 'reviews'}`, icon: 'star' }];
}

/** The API's storefront as the designed page's content. */
export function pageFromStorefront(s: Storefront, base: string = API_URL): TeacherPage {
  const image = (url: string | null) => (url ? { uri: `${base}${url}` } : undefined);
  const tutoring = s.tutoring;
  const tabs = ['Overview', ...(s.courses.length > 0 ? [`Subjects (${s.courses.length})`] : []), ...(s.figures.reviews > 0 ? [`Reviews (${s.figures.reviews})`] : [])];
  return {
    handle: s.handle,
    name: s.name,
    title: s.title,
    bannerPhoto: image(s.banner_url),
    avatar: image(s.avatar_url),
    online: false,
    quotes: s.quotes,
    badges: s.badges.map((b) => ({ label: b.label, icon: b.icon as IconName })),
    tags: s.tags,
    stats: stats(s.figures),
    tabs,
    about: s.about,
    highlights: s.highlights,
    credentials: s.credentials.map((c) => ({ title: c.title, detail: c.detail, icon: c.icon as IconName })),
    booking: {
      modes: tutoring ? [{ key: 'one', label: '1:1 Tutoring', title: '1:1 Online Tutoring', priceUGX: tutoring.price_minor, minutes: tutoring.minutes }] : [],
      available: tutoring?.available ?? false,
    },
    courses: s.courses.map((c) => {
      const photo = image(c.photo_url);
      return {
        title: c.title,
        meta: c.meta,
        priceUGX: c.price_ugx,
        href: `/courses/${c.slug}` as const,
        ...(photo ? { photo } : {}),
        ...(c.was_ugx != null ? { wasUGX: c.was_ugx } : {}),
      };
    }),
    shorts: [],
    reviews: s.reviews.map((r) => ({ name: r.learner, text: r.text, stars: r.rating })),
    rating: s.figures.rating,
    reviewCount: s.figures.reviews,
    canFollow: false,
    canMessage: false,
  };
}

export type StorefrontState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; page: TeacherPage };

/** The storefront for a handle: loading, missing (no such teacher), failed to load (with a retry), or ready. */
export function useStorefront(handle: string | null, enabled = true): StorefrontState {
  const query = useQuery({
    enabled: enabled && handle != null,
    queryKey: ['storefront', handle],
    queryFn: async (): Promise<TeacherPage | null> => {
      const { data, error, response } = await api.GET('/api/v1/storefronts/{handle}/', { params: { path: { handle: handle ?? '' } } });
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load this teacher.');
      return pageFromStorefront(data);
    },
    staleTime: 60_000,
    retry: 1,
  });
  if (handle == null || query.data === null) return { status: 'missing' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', page: query.data };
}
