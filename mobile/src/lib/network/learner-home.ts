/**
 * The learner's School Network home: their level's questions from teachers, projects and classmates'
 * resources, their class and today's learning. Everything here is for the learner's own verified
 * level (the server decides what reaches them); nothing shows other learners' contact details or counts
 * followers.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import { schoolDay, shortDate, timeOfDay } from '@/lib/format/dates';
import { addDays, clock12 } from '@/lib/live-hub';

export type FeedTab = 'for-me' | 'questions' | 'projects' | 'resources';

export interface NetPerson {
  name: string;
  /** "Teacher" for staff; a learner shows their level instead. */
  badge?: string;
  /** The school, or the learner's level ("Primary 5"). */
  context: string;
  avatar: Picture;
}

/** What this learner has already done with a post (real builds; the sample starts with none). */
export interface MyMarks {
  answered: boolean;
  joined: boolean;
  helpful: boolean;
  saved: boolean;
}

interface FeedBase {
  id: string;
  author: NetPerson;
  ago: string;
  mine?: MyMarks;
}

export interface NetQuestion extends FeedBase {
  kind: 'question';
  /** "Question (P5 Science)". */
  tag: string;
  title: string;
  prompt: string;
  image?: Picture;
  answered: number;
  /** ISO time it closes, or null when open-ended. */
  due: string | null;
}

export interface NetProject extends FeedBase {
  kind: 'project';
  /** "P5 Project". */
  tag: string;
  title: string;
  body: string;
  image?: Picture;
}

export interface NetResource extends FeedBase {
  kind: 'resource';
  /** "From a Fellow Learner". */
  tag: string;
  body: string;
  file: { name: string; size: string };
  image?: Picture;
  helpful: number;
  comments: number;
}

export type FeedItem = NetQuestion | NetProject | NetResource;

export interface LearnerNetworkHome {
  learner: { name: string; short: string; level: string; avatar: Picture };
  school: string;
  hero: Picture;
  /** Open teacher questions for the learner (the menu's count) and those set for them directly. */
  openQuestions: number;
  questionsForMe: number;
  className: string;
  /** The class teacher, shown in place of classmates' faces when the learner can't see them. */
  teacher?: string;
  classmates: { faces: readonly Picture[]; more: number };
  feed: readonly FeedItem[];
  today: readonly { label: string; done: boolean }[];
  badges: readonly { label: string; icon: IconName; earned: boolean }[];
}

const KIND: Record<Exclude<FeedTab, 'for-me'>, FeedItem['kind']> = { questions: 'question', projects: 'project', resources: 'resource' };

export function feedFor(feed: readonly FeedItem[], tab: FeedTab): readonly FeedItem[] {
  return tab === 'for-me' ? feed : feed.filter((x) => x.kind === KIND[tab]);
}

export function answeredLine(n: number): string {
  if (n === 0) return 'Be the first to answer';
  return n === 1 ? '1 learner has answered' : `${n} learners have answered`;
}

/** "Due today, 6:00 PM" on the school's clock; "Closed" once past; null when it never closes. */
export function dueLine(due: string | null, now: Date = new Date()): string | null {
  if (!due) return null;
  if (new Date(due) <= now) return 'Closed';
  const day = schoolDay(due);
  const today = schoolDay(now);
  const when = day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : shortDate(due, now);
  return `Due ${when}, ${clock12(timeOfDay(due))}`;
}

export function todayProgress<T extends { done: boolean }>(items: readonly T[]): { done: number; total: number } {
  return { done: items.filter((x) => x.done).length, total: items.length };
}
