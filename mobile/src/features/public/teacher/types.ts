/**
 * What the storefront page (/@handle) draws. Sample builds pass the design's sample teacher; real
 * builds pass the API's storefront (storefront-api.ts), which leaves out what the platform has not
 * got (an intro video, shorts) so the page hides it.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

export interface TeacherPoint {
  label: string;
  icon: IconName;
}

export interface TeacherStat extends TeacherPoint {
  value: string;
}

export interface TeacherCredential {
  title: string;
  detail: string;
  icon: IconName;
}

export interface BookingMode {
  key: string;
  label: string;
  title: string;
  priceUGX: number;
  minutes: number;
}

export interface BookingDay {
  key: string;
  day: string;
  date: string;
  slots: readonly string[];
  /** Times with group seats left, where they differ from the 1:1 times. */
  groupSlots?: readonly string[];
  /** In a real build, each time's instant, to book it. */
  startsAt?: Readonly<Record<string, string>>;
  /** Times that are sessions the teacher created, booked at their own title, price and length. */
  sessions?: Readonly<Record<string, SessionOffer>>;
}

export interface SessionOffer {
  title: string;
  priceUGX: number;
  minutes: number;
}

export interface TeacherCourse {
  title: string;
  photo?: Picture;
  meta: string;
  priceUGX: number;
  wasUGX?: number;
  tint?: string;
  rating?: number;
  reviews?: string;
  lessons?: number;
  hours?: number;
  badge?: string;
  /** Where the card opens; the sample opens its one course page (courseSlug). */
  href?: Href;
}

/** A session on the page a visitor can join: an open group tutoring session or a live class the teacher hosts. */
export interface UpcomingSession {
  key: string;
  kind: 'group' | 'live';
  /** In a real build, the tutoring session's or the open class's id. */
  id?: number;
  title: string;
  /** When it starts (ISO, with its offset); the page shows it in East Africa Time. */
  startsAt: string;
  minutes: number;
  /** 0 for a free live class. */
  priceUGX: number;
}

export interface TeacherShort {
  id: string;
  photo?: Picture;
  lead: string;
  highlight: string;
  tail: string;
  views: string;
  tint: string;
}

export interface TeacherReview {
  name: string;
  text: string;
  where?: string;
  stars?: number;
}

export interface TeacherPage {
  handle: string;
  name: string;
  title: string;
  bannerPhoto?: Picture;
  avatar?: Picture;
  online?: boolean;
  /** The intro video's length; without one there is no intro to watch. */
  introLength?: string;
  /** In a real build, the teacher's intro video, opened from Watch intro. */
  introUrl?: string;
  quotes: readonly string[];
  badges: readonly TeacherPoint[];
  tags: readonly string[];
  stats: readonly TeacherStat[];
  tabs: readonly string[];
  about: readonly string[];
  highlights: readonly string[];
  credentials: readonly TeacherCredential[];
  booking: {
    /** In a real build, who to book. */
    tutor?: number;
    modes: readonly BookingMode[];
    /** Open times to pick from; without them, booking starts in the Live hub. */
    days?: readonly BookingDay[];
    available?: boolean;
  };
  courses: readonly TeacherCourse[];
  /** What a visitor can join next, soonest first. */
  upcoming?: readonly UpcomingSession[];
  shorts: readonly TeacherShort[];
  reviews: readonly TeacherReview[];
  rating: number;
  reviewCount: number;
  courseSlug?: string;
  /** False where the platform can't follow or message a teacher yet. */
  canFollow?: boolean;
  canMessage?: boolean;
}
