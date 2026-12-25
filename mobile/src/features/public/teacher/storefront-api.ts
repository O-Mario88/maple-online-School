/**
 * A teacher's storefront from the API (GET /api/v1/storefronts/{handle}/), drawn with the design's
 * components. Its figures, rating and reviews are counted from the database, visitors follow and message the
 * teacher and book times through the API, and Online now shows while the teacher has Maple open; what the
 * platform has not got yet (shorts) is left out so the page hides it. The design database seeds the sample teacher, so a local real build looks like it.
 */
import { useQuery } from '@tanstack/react-query';

import { figure } from '@/features/public/home/site-home';
import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { BookingMode, TeacherPage, TeacherStat } from './types';

type Storefront = components['schemas']['Storefront'];

/** Countries are shown rounded down to five past ten (15 and a plus), as the design does. */
const COUNTRY_STEP = 5;
const COUNTRY_ROUNDED = 10;

function countries(n: number): string {
  return n < COUNTRY_ROUNDED ? String(n) : `${Math.floor(n / COUNTRY_STEP) * COUNTRY_STEP}+`;
}

/** A tab's count: "2.3K" past a thousand. */
function tabCount(n: number): string {
  return n < 1000 ? String(n) : `${(Math.floor(n / 100) / 10).toString()}K`;
}

function stats(f: Storefront['figures']): TeacherStat[] {
  const out: TeacherStat[] = [{ value: figure(f.students), label: 'students taught', icon: 'people' }];
  if (f.pass_rate != null) out.push({ value: `${f.pass_rate}%`, label: 'exam pass rate', icon: 'chart' });
  if (f.reviews > 0) out.push({ value: `${f.rating.toFixed(1)} / 5`, label: `(${f.reviews.toLocaleString('en-US')} ${f.reviews === 1 ? 'review' : 'reviews'})`, icon: 'star' });
  if (f.countries > 0) out.push({ value: countries(f.countries), label: f.countries === 1 ? 'country' : 'countries', icon: 'globe' });
  return out;
}

const counted = (label: string, n: number): string[] => (n > 0 ? [`${label} (${tabCount(n)})`] : []);

/** The mockup's tabs, each with its count; a tab with nothing behind it is left out. */
function tabs(s: Storefront, upcoming: number, modes: number): string[] {
  return [
    'Overview',
    ...counted('Live Classes', upcoming),
    ...counted('Tutoring', modes),
    ...counted('Courses', s.figures.courses),
    ...counted('Reviews', s.figures.reviews),
    ...counted('Achievements', s.credentials.length),
    'About',
  ];
}

/** The API's storefront as the designed page's content. */
export function pageFromStorefront(s: Storefront, base: string = API_URL): TeacherPage {
  const image = (url: string | null) => (url ? { uri: `${base}${url}` } : undefined);
  const tutoring = s.tutoring;
  const book = booking(tutoring);
  const upcoming = (s.upcoming ?? []).map((u) => ({
    key: `${u.kind}-${u.id}`,
    kind: u.kind,
    id: u.id,
    title: u.title,
    startsAt: u.starts_at,
    minutes: u.minutes,
    priceUGX: u.price_minor,
  }));
  return {
    handle: s.handle,
    name: s.name,
    title: s.title,
    bannerPhoto: image(s.banner_url),
    avatar: image(s.avatar_url),
    online: s.online,
    ...(s.intro_video_url ? { introUrl: s.intro_video_url } : {}),
    quotes: s.quotes,
    badges: s.badges.map((b) => ({ label: b.label, icon: b.icon as IconName })),
    tags: s.tags,
    stats: stats(s.figures),
    tabs: tabs(s, upcoming.length, book.modes.length),
    about: s.about,
    highlights: s.highlights,
    credentials: s.credentials.map((c) => ({ title: c.title, detail: c.detail, icon: c.icon as IconName })),
    booking: book,
    upcoming,
    courses: s.courses.map((c) => {
      const photo = image(c.photo_url);
      return {
        title: c.title,
        meta: c.meta,
        priceUGX: c.price_ugx,
        ...(c.lessons > 0 ? { lessons: c.lessons } : {}),
        href: `/courses/${c.slug}` as const,
        ...(photo ? { photo } : {}),
        ...(c.was_ugx != null ? { wasUGX: c.was_ugx } : {}),
      };
    }),
    shorts: [],
    reviews: s.reviews.map((r) => ({ name: r.learner, text: r.text, stars: r.rating })),
    rating: s.figures.rating,
    reviewCount: s.figures.reviews,
    canFollow: true,
    canMessage: true,
  };
}

type Tutoring = NonNullable<Storefront['tutoring']>;

/** The 1:1 and the group class the teacher offers, and the times from their tutoring hours still open for each. */
function booking(tutoring: Storefront['tutoring']): TeacherPage['booking'] {
  if (!tutoring) return { modes: [], available: false };
  const modes: BookingMode[] = [{ key: 'one', label: '1-on-1', title: '1-on-1 tutoring', priceUGX: tutoring.price_minor, minutes: tutoring.minutes }];
  const g = tutoring.group;
  const times = (tutoring.days ?? []).flatMap((d) => d.times);
  // A teacher who runs no group class of their own still offers the group sessions they created.
  const groupSession = times.find((x) => x.session && x.group_seats_left > 0)?.session;
  if (g) modes.push({ key: 'group', label: 'Group tutoring', title: `Group tutoring (up to ${g.seats})`, priceUGX: g.price_minor, minutes: g.minutes });
  else if (groupSession) modes.push({ key: 'group', label: 'Group tutoring', title: 'Group tutoring', priceUGX: groupSession.price_minor, minutes: groupSession.minutes });
  const days = tutoring.days?.map((d: NonNullable<Tutoring['days']>[number]) => {
    const sessions = d.times.flatMap((x) => (x.session ? [[x.time, { title: x.session.title, priceUGX: x.session.price_minor, minutes: x.session.minutes }] as const] : []));
    return {
      key: d.date,
      day: d.day,
      date: d.label,
      slots: d.times.filter((x) => x.one).map((x) => x.time),
      groupSlots: d.times.filter((x) => x.group_seats_left > 0).map((x) => x.time),
      startsAt: Object.fromEntries(d.times.map((x) => [x.time, x.starts_at])),
      ...(sessions.length > 0 ? { sessions: Object.fromEntries(sessions) } : {}),
    };
  });
  return { tutor: tutoring.tutor_id, modes, available: tutoring.available, ...(days ? { days } : {}) };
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
