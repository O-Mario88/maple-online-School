/**
 * What the course page (/courses/:slug) draws. Sample builds pass the design's sample course; real builds
 * pass the API's course (course-api.ts), which leaves out what Maple can't show yet (a learner count, a
 * trailer video, writing a review) so the page hides it.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import type { OutlineItemKind } from '@/mock/public';

export interface CoursePoint {
  title: string;
  detail: string;
  icon: IconName;
}

export interface CourseModule {
  title: string;
  hours: number;
  lessonCount: number;
  lessons: readonly { title: string; items: readonly { title: string; kind: OutlineItemKind; mins: number }[] }[];
}

export interface CoursePage {
  slug: string;
  breadcrumb: readonly string[];
  badge: string;
  title: string;
  sub: string;
  rating: number;
  reviews: number;
  /** How many learners took it; unknown until Maple records enrolments. */
  learners?: number;
  hours: number;
  tags: readonly string[];
  /** The trailer's picture; it plays only when it has a length (a video to play). */
  trailer: { photo?: Picture; length?: string; board: readonly string[] };
  includes: readonly string[];
  features: readonly CoursePoint[];
  outcomes: readonly CoursePoint[];
  outline: readonly CourseModule[];
  totals: { modules: number; lessons: number; hours: number };
  teacher: { name: string; photo?: Picture; title: string; verified: boolean; stats: readonly { value: string; label: string }[]; bio: string; handle?: string };
  ratingBars: readonly number[];
  reviewList: readonly { name: string; when: string; stars: number; text: string }[];
  sample: { minutes: number; questions: readonly { text: string; options: readonly string[]; answer: number; why: string }[] };
  related: readonly { title: string; photo?: Picture; meta: string; rating: number; reviews: string; priceUGX: number; icon?: IconName; slug?: string }[];
  /** False where learners can't write reviews here yet. */
  canReview?: boolean;
}
