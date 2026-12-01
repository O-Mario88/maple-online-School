import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

/** A bundled image (`require`) or one the API serves ({ uri }). */
type Photo = Picture;

export interface Curriculum {
  code: string;
  region: string;
  badge: Photo;
}

export interface TrustPoint {
  label: string;
  icon: IconName;
  color: string;
}

export interface HeroStat {
  value: string;
  label: string;
  icon: IconName;
  color: string;
}

export type LiveStatus = 'live' | 'soon';

/** A class in "Live Classes Happening Now". Real classes have no photo, face or head count yet. */
export interface LiveClass {
  id: string;
  photo?: Photo;
  face?: Photo;
  subject: string;
  board: string;
  level: string;
  teacher: string;
  learners?: number;
  status: LiveStatus;
  startsIn: string;
}

export interface QuizQuestion {
  text: string;
  options: readonly string[];
  answer: number;
}

/** What "Try before you sign up" says, where a real build must say less than the design. */
export interface LessonCopy {
  heading: string;
  intro: string;
  points: readonly { label: string; icon: IconName; color: string }[];
  perfect: string;
  partial: string;
  finish: string;
}

export interface SampleLesson {
  title: string;
  /** The lesson's video poster, and the video it opens; the design build plays its sample film instead. */
  photo?: Photo;
  videoUrl?: string;
  questions: readonly QuizQuestion[];
  trophy: Photo;
  results: readonly string[];
  /** The design shows the first answer already picked. */
  firstPicked?: boolean;
  copy: LessonCopy;
}

/** The public homepage's content: the design's sample data, or the real content module. */
export interface Landing {
  eyebrow: string;
  heroPhoto: Photo;
  /** The photo in the 1536 px reference: its size, where it starts, and the part phones show. */
  heroFrame: { w: number; h: number; left: number; phoneX: number; phoneW: number };
  headline: { lead: string; pre: string; accent: string };
  sub: string;
  curricula: readonly Curriculum[];
  trust: readonly TrustPoint[];
  /** Platform figures; empty until they are measured (S6). */
  stats: readonly HeroStat[];
  stickyNote: Photo;
  /** The design's "Watch our story" film; absent when there is none. */
  story?: boolean;
  liveClasses: readonly LiveClass[];
  sampleLesson: SampleLesson;
}

/** The reference homepage was drawn at this width; desktop layouts use its pixels. */
export const REF_WIDTH = 1536;
