/**
 * Maple Shorts (/shorts) as the page draws it, from the design's sample or from the API
 * (GET /api/v1/site/shorts/). The API counts views, likes and comments; nothing counts shares, so only the
 * sample carries them.
 */
import type { components } from '@/lib/api/schema';
import type { ShortClip } from '@/lib/shorts';

type SiteShorts = components['schemas']['SiteShorts'];

/** A picture bundled with the app (a sample) or served by the API. */
export type ShortPhoto = number | { uri: string };

/** One clip as a card draws it. */
export interface ShortView extends ShortClip {
  photo?: ShortPhoto;
  meta: string;
  caption: { lead: string; highlight: string; tail: string };
  tint: string;
  emoji: string;
  desc: string;
  teacherTitle: string;
  tags: readonly string[];
  views: number;
  likes: number;
  comments: number;
  /** Only in the design's sample. */
  shares?: number;
}

export interface ShortsPage {
  /** The course the viewer's Full subject link opens; empty hides the link. */
  courseSlug: string;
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
    courseSlug: page.course_slug,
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
      views: c.views,
      likes: c.likes,
      comments: c.comments,
    })),
  };
}
