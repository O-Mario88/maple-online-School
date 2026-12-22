/**
 * The homepage from the API (GET /api/v1/site/home/): Maple's own content and images, and figures
 * counted from the database, drawn with the design's components. The design database seeds it from
 * the sample homepage, so a local real build looks exactly like the design.
 */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { Landing } from './types';

type SiteHome = components['schemas']['SiteHome'];

const THOUSAND = 1000;
const MILLION = 1_000_000;

/** A count as the design writes figures: "35", "12K+", "1M+". */
export function figure(n: number): string {
  if (n < THOUSAND) return String(n);
  if (n < MILLION) return `${Math.floor(n / THOUSAND)}K+`;
  return `${Math.floor(n / MILLION)}M+`;
}

const HUNDRED = 100;

/** n rounded down to two significant figures: 52,340 is 52,000 and 523 is 520. */
export function twoFigures(n: number): number {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.floor(n / unit) * unit;
}

/** A homepage figure as its design writes them: 35, then hundreds rounded down to two figures with a plus, then 10K+ and 1M+. */
export function homeFigure(n: number): string {
  if (n < HUNDRED) return String(n);
  if (n < THOUSAND) return `${twoFigures(n)}+`;
  return figure(n);
}

/** The API's homepage as the designed page's content (its live classes come separately). */
export function landingFromSite(s: SiteHome, base: string = API_URL): Landing {
  const image = (url: string) => ({ uri: `${base}${url}` });
  const f = s.hero.frame;
  return {
    eyebrow: s.eyebrow,
    heroPhoto: image(s.hero.photo_url),
    heroFrame: { w: f.w, h: f.h, left: f.left, phoneX: f.phone_x, phoneW: f.phone_w },
    headline: s.headline,
    sub: s.sub,
    curricula: s.curricula.map((c) => ({ code: c.code, region: c.region, badge: image(c.badge_url) })),
    trust: s.trust.map((t) => ({ label: t.label, icon: t.icon as IconName, color: t.color })),
    stats: s.stats.map((x) => ({ value: homeFigure(x.value), label: x.label, icon: x.icon as IconName, color: x.color })),
    stickyNote: image(s.sticky_note_url),
    story: s.story_video_url != null,
    liveClasses: [],
    sampleLesson: {
      title: s.lesson.title,
      ...(s.lesson.poster_url ? { photo: image(s.lesson.poster_url) } : {}),
      ...(s.lesson.video_url ? { videoUrl: s.lesson.video_url } : {}),
      questions: s.lesson.questions,
      trophy: image(s.lesson.trophy_url),
      results: s.lesson.results,
      firstPicked: s.lesson.first_picked,
      copy: { ...s.lesson.copy, points: s.lesson.copy.points.map((p) => ({ label: p.label, icon: p.icon as IconName, color: p.color })) },
    },
  };
}

/**
 * The homepage's content: undefined while it loads, the API's when it has some, or null when it has
 * none yet (404) or can't be read, so the page falls back to its built-in content.
 */
export function useSiteHome(enabled = true): Landing | null | undefined {
  const query = useQuery({
    enabled,
    queryKey: ['site', 'home'],
    queryFn: async (): Promise<Landing | null> => {
      const { data, error, response } = await api.GET('/api/v1/site/home/');
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load the homepage.');
      return landingFromSite(data);
    },
    staleTime: 60_000,
    retry: 1,
  });
  if (query.isError) return null;
  return query.data;
}
