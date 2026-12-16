/**
 * What the live class page (/live/:slug) draws. Sample builds pass the design's sample live class; real
 * builds pass the API's bootcamp page (live-api.ts), which leaves out what Maple can't show yet (an
 * introduction video, saving a class, a seat count where there is no limit) so the page hides it.
 */
import type { Picture } from '@/components/picture';
import type { LiveStatus } from '@/features/public/home/types';
import type { IconName } from '@/lib/icons';

/** A feature or syllabus line's icon colours. */
export interface LiveTint {
  fg: string;
  bg: string;
}

export interface LivePage {
  slug: string;
  /** The bootcamp to enrol in; sample builds have none and go to the sample checkout. */
  bootcampId?: number;
  photo?: Picture;
  badge: string;
  breadcrumb: readonly string[];
  title: { lead: string; accent: string };
  sub: string;
  startUTC: number;
  minutes: number;
  when: { day: string; time: string };
  where: { title: string; detail: string };
  level: { title: string; detail: string };
  booked: number;
  /** Seats in all; without one the seat counter is hidden. */
  capacity?: number;
  priceUGX: number;
  wasUGX: number;
  access: string;
  perks: readonly { label: string; short: string; icon: IconName }[];
  features: readonly ({ title: string; detail: string; icon: IconName } & LiveTint)[];
  about: string;
  aboutPoints: readonly string[];
  forWho: string;
  syllabus: readonly ({ title: string; detail: string; icon: IconName; minutes: number } & LiveTint)[];
  teacher: {
    name: string;
    handle?: string;
    photo?: Picture;
    title: string;
    badges: readonly string[];
    stats: readonly { value: string; label: string; icon: IconName; color: string }[];
    bio: string;
    /** Their average rating and how many reviews it comes from; none until they have reviews. */
    rating?: { value: string; reviews: string };
  };
  more: readonly { title: string; when: string; priceUGX: number; seats?: number; status: LiveStatus; photo?: Picture; slug?: string }[];
  /** False where there is no introduction video to play. */
  hasIntro?: boolean;
  /** The introduction video's length; two minutes when not given. */
  introSeconds?: number;
  /** False where saving a class isn't kept anywhere yet. */
  canSave?: boolean;
}
