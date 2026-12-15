/**
 * A live class page from the API (GET /api/v1/bootcamps/{slug}/), drawn with the design's components:
 * what Maple wrote about the bootcamp, its time from its first session (in Kampala), seats booked counted
 * from enrolments, its teacher with their counted figures, and other live classes with pages of their own.
 * Its introduction video plays where Maple has one; anyone signed in saves the class with the heart.
 */
import { useQuery } from '@tanstack/react-query';

import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { figure } from '@/features/public/home/site-home';
import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { LivePage, LiveTint } from './types';

type BootcampPage = components['schemas']['BootcampPage'];
type Tone = 'blue' | 'green' | 'red' | 'orange';

const TONES: Readonly<Record<Tone, LiveTint>> = {
  blue: { fg: Maple.blue, bg: Maple.blueSoft },
  green: { fg: Maple.successText, bg: Maple.successSoft },
  red: { fg: Maple.error, bg: Maple.errorSoft },
  orange: { fg: Palette.orange500b, bg: Maple.warningSoft },
};

// Kampala keeps UTC+3 all year; the page shows its times there.
const KAMPALA_MS = 3 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Kampala's wall clock at an instant, read with getUTC*. */
const kampala = (ms: number) => new Date(ms + KAMPALA_MS);

function clock(ms: number): string {
  const d = kampala(ms);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Saturday, Dec 5, 2026" and "10:00 AM – 12:00 PM EAT". */
function when(start: number, minutes: number): LivePage['when'] {
  const d = kampala(start);
  return {
    day: `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`,
    time: `${clock(start)} – ${clock(start + minutes * MINUTE_MS)} EAT`,
  };
}

/** "Sat, Dec 12 • 10:00 AM". */
function shortWhen(start: number): string {
  const d = kampala(start);
  return `${DAYS[d.getUTCDay()].slice(0, 3)}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} • ${clock(start)}`;
}

const tint = (tone: string): LiveTint => TONES[tone as Tone] ?? TONES.blue;

/** The title split as the design draws it: the lead, then the accented end Maple names. */
function splitTitle(title: string, accent: string): LivePage['title'] {
  if (accent && title.endsWith(accent) && title.length > accent.length) return { lead: title.slice(0, -accent.length).trim(), accent };
  return { lead: title, accent: '' };
}

function teacherOf(t: BootcampPage['teacher'], image: (url: string | null) => { uri: string } | undefined): LivePage['teacher'] {
  const rated = t.rating > 0 && t.reviews > 0;
  return {
    name: t.name,
    handle: t.handle || undefined,
    photo: image(t.photo_url),
    title: t.title,
    badges: t.badges,
    bio: t.bio,
    stats: [
      ...(t.students > 0 ? [{ value: figure(t.students), label: 'Students Taught', icon: 'people' as const, color: Maple.blue }] : []),
      ...(rated ? [{ value: t.rating.toFixed(1), label: `(${t.reviews} reviews)`, icon: 'star' as const, color: Maple.warning }] : []),
    ],
    rating: rated ? { value: t.rating.toFixed(1), reviews: String(t.reviews) } : undefined,
  };
}

/** The API's bootcamp as the designed page, or null when Maple hasn't written a page for it. */
export function liveFromBootcamp(b: BootcampPage, base: string = API_URL): LivePage | null {
  const p = b.page;
  if (!p) return null;
  const image = (url: string | null) => (url ? { uri: `${base}${url}` } : undefined);
  const c = b.bootcamp;
  const start = Date.parse(c.starts_at);
  return {
    slug: c.slug,
    bootcampId: c.id,
    photo: image(p.photo_url),
    badge: p.badge,
    breadcrumb: ['Live Classes', p.level_detail, c.subject].filter(Boolean),
    title: splitTitle(c.title, p.title_accent),
    sub: p.sub,
    startUTC: start,
    minutes: c.minutes,
    when: when(start, c.minutes),
    where: { title: 'Live on Maple', detail: 'Interactive Classroom' },
    level: { title: p.level_title, detail: p.level_detail },
    booked: c.booked,
    capacity: p.capacity ?? undefined,
    priceUGX: c.price_minor,
    wasUGX: p.was_minor ?? 0,
    access: p.access,
    perks: p.perks.map((k) => ({ label: k.label, short: k.short, icon: k.icon as IconName })),
    features: p.features.map((f) => ({ title: f.title, detail: f.detail, icon: f.icon as IconName, ...tint(f.tone) })),
    about: p.about,
    aboutPoints: p.about_points,
    forWho: p.for_who,
    syllabus: p.syllabus.map((x) => ({ title: x.title, detail: x.detail, icon: x.icon as IconName, minutes: x.minutes, ...tint(x.tone) })),
    teacher: teacherOf(b.teacher, image),
    more: b.more.map((m) => {
      const at = Date.parse(m.starts_at);
      return {
        title: m.title,
        when: shortWhen(at),
        priceUGX: m.price_minor,
        seats: m.seats_left ?? undefined,
        status: m.status === 'ongoing' ? ('live' as const) : ('soon' as const),
        photo: image(m.photo_url),
        slug: m.slug,
      };
    }),
    hasIntro: p.intro_url !== '',
    introSeconds: p.intro_seconds || undefined,
    canSave: true,
  };
}

export type LiveState = { status: 'loading' } | { status: 'missing' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: LivePage };

/** The live class page for a slug: loading, missing (no such class or no page yet), failed (with a retry), or ready. */
export function useLiveClass(slug: string | undefined, enabled = true): LiveState {
  const query = useQuery({
    enabled: enabled && !!slug,
    queryKey: ['bootcamps', 'page', slug],
    queryFn: async (): Promise<LivePage | null> => {
      const { data, error, response } = await api.GET('/api/v1/bootcamps/{slug}/', { params: { path: { slug: slug ?? '' } } });
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load this live class.');
      return liveFromBootcamp(data);
    },
    staleTime: 30_000,
    retry: 1,
  });
  if (!slug || query.data === null) return { status: 'missing' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', page: query.data };
}

export type NextEventState = { status: 'loading' } | { status: 'none' } | { status: 'failed'; retry: () => void } | { status: 'ready'; slug: string };

/** The next live event Maple has published (GET /api/v1/bootcamps/next/): its page's slug, or none open. */
export function useNextLiveEvent(enabled = true): NextEventState {
  const query = useQuery({
    enabled,
    queryKey: ['bootcamps', 'next'],
    queryFn: async (): Promise<string | null> => {
      const { data, error, response } = await api.GET('/api/v1/bootcamps/next/');
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not find the next live event.');
      return data.slug;
    },
    staleTime: 30_000,
    retry: 1,
  });
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'none' };
  return { status: 'ready', slug: query.data };
}
