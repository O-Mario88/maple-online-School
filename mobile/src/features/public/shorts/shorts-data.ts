/**
 * Maple Shorts (/shorts) as the page draws it, from the design's sample or from the API
 * (GET /api/v1/site/shorts/). The API keeps no views, likes, comments or shares, so its clips carry none.
 */
import type { components } from '@/lib/api/schema';
import type { ShortClip } from '@/lib/shorts';

type SiteShorts = components['schemas']['SiteShorts'];

/** A picture bundled with the app (a sample) or served by the API. */
export type ShortPhoto = number | { uri: string };

/** One clip as a card draws it; the counts are only in the design's sample. */
export interface ShortView extends ShortClip {
  photo?: ShortPhoto;
  meta: string;
  caption: { lead: string; highlight: string; tail: string };
  tint: string;
  emoji: string;
  desc: string;
  teacherTitle: string;
  tags: readonly string[];
  views?: number;
  likes?: number;
}

export interface ShortsPage {
  topics: readonly string[];
  promises: readonly string[];
  heroPhoto?: ShortPhoto;
  clips: readonly ShortView[];
}

function picture(url: string | null, base: string): ShortPhoto | undefined {
  return url ? { uri: `${base}${url}` } : undefined;
}

/** The API's Shorts, its pictures on the API's address. */
export function shortsFromApi(page: SiteShorts, base: string): ShortsPage {
  return {
    topics: page.topics,
    promises: page.promises,
    heroPhoto: picture(page.hero_photo_url, base),
    clips: page.clips.map((c) => ({
      id: c.id,
      title: c.title,
      topic: c.topic,
      board: c.board,
      level: c.level,
      subject: c.subject,
      type: c.type,
      language: c.language,
      teacher: c.teacher,
      teacherTitle: c.teacher_title,
      meta: c.meta,
      caption: c.caption,
      tint: c.tint,
      emoji: c.emoji,
      desc: c.description,
      tags: c.tags,
      photo: picture(c.photo_url, base),
    })),
  };
}
