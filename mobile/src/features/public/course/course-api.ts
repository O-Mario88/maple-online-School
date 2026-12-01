/**
 * A course page from the API (GET /api/v1/catalogue/{slug}/), drawn with the design's components: what
 * Maple wrote about the course, its teacher (with their counted figures and storefront), and the rating bars,
 * reviews and related courses counted from learners' reviews and the catalogue. What Maple doesn't record
 * yet (a learner count, a trailer video, writing a review) is left out so the page hides it.
 */
import { useQuery } from '@tanstack/react-query';

import { BOARD_LABELS } from '@/features/public/explore/catalogue-api';
import { figure } from '@/features/public/home/site-home';
import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { shortDate } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import type { OutlineItemKind } from '@/mock/public';

import type { CoursePage, CoursePoint } from './types';

type CourseDetail = components['schemas']['CourseDetail'];

const point = (p: { title: string; detail: string; icon: string }): CoursePoint => ({ title: p.title, detail: p.detail, icon: p.icon as IconName });

/** The API's course as the designed page, or null when Maple hasn't written a page for it. */
export function pageFromCourse(c: CourseDetail, base: string = API_URL): CoursePage | null {
  const p = c.page;
  if (!p) return null;
  const image = (url: string | null) => (url ? { uri: `${base}${url}` } : undefined);
  const item = c.item;
  const t = c.teacher;
  const stats = t
    ? [
        ...(t.students > 0 ? [{ value: figure(t.students), label: 'Learners taught' }] : []),
        ...(t.rating > 0 ? [{ value: `${t.rating}★`, label: 'Tutoring rating' }] : []),
      ]
    : [];
  return {
    slug: item.slug,
    breadcrumb: ['Explore', item.level, BOARD_LABELS[item.board] ?? item.board, item.subject].filter(Boolean),
    badge: p.badge,
    title: item.title,
    sub: p.sub,
    rating: item.rating,
    reviews: item.reviews,
    hours: p.hours,
    tags: p.tags,
    trailer: { photo: image(p.trailer_url), board: [] },
    includes: p.includes,
    features: p.features.map(point),
    outcomes: p.outcomes.map(point),
    outline: p.outline.map((m) => ({
      title: m.title,
      hours: m.hours,
      lessonCount: m.lesson_count,
      lessons: m.lessons.map((l) => ({ title: l.title, items: l.items.map((i) => ({ title: i.title, kind: i.kind as OutlineItemKind, mins: i.mins })) })),
    })),
    totals: p.totals,
    teacher: t
      ? { name: t.name, photo: image(t.photo_url), title: t.title, verified: t.verified, bio: t.bio, handle: t.handle || undefined, stats }
      : { name: item.teacher, photo: image(item.teacher_photo_url), title: '', verified: false, bio: '', stats: [] },
    ratingBars: c.rating_bars,
    reviewList: c.review_list.map((r) => ({ name: r.learner, when: shortDate(r.at), stars: r.stars, text: r.text })),
    sample: p.sample,
    related: c.related.map((r) => ({
      title: r.title,
      photo: image(r.photo_url),
      meta: r.meta,
      rating: r.rating,
      reviews: String(r.reviews),
      priceUGX: r.price_ugx,
      slug: r.slug,
    })),
    canReview: false,
  };
}

export type CourseState = { status: 'loading' } | { status: 'missing' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: CoursePage };

/** The course page for a slug: loading, missing (no such course or no page yet), failed (with a retry), or ready. */
export function useCourse(slug: string | undefined, enabled = true): CourseState {
  const query = useQuery({
    enabled: enabled && !!slug,
    queryKey: ['catalogue', 'course', slug],
    queryFn: async (): Promise<CoursePage | null> => {
      const { data, error, response } = await api.GET('/api/v1/catalogue/{slug}/', { params: { path: { slug: slug ?? '' } } });
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load this subject.');
      return pageFromCourse(data);
    },
    staleTime: 60_000,
    retry: 1,
  });
  if (!slug || query.data === null) return { status: 'missing' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', page: query.data };
}
