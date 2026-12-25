/** A learner's marked assignment: its data and rules, apart from how it is drawn. */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { schoolDay, shortDate } from '@/lib/format/dates';

type ApiWork = components['schemas']['MarkedWork'];
export type Criterion = ApiWork['criteria'][number];
export type Practice = NonNullable<ApiWork['practice']>;
export type Question = Practice['questions'][number];
export type PracticeResult = components['schemas']['PracticeResult'];

export interface AnnotatedPage {
  readonly image: Picture | null;
  readonly note: string;
}

export interface MarkedPageData extends Omit<ApiWork, 'teacher' | 'pages' | 'video'> {
  readonly teacher: Omit<ApiWork['teacher'], 'photo'> & { readonly photo: Picture | null };
  readonly pages: readonly AnnotatedPage[];
  readonly video: (Omit<NonNullable<ApiWork['video']>, 'frame'> & { readonly frame: Picture | null }) | null;
}

/** What the page can do: on the API in the real app, on the sample in the design build. */
export interface MarkedActions {
  /** Keeps a try at the practice and gives it back marked. */
  readonly practise: (picks: number[]) => Promise<PracticeResult>;
  /** Writes to the teacher and gives the conversation, when there is one to open. */
  readonly message: (body: string) => Promise<number | null>;
  readonly download: () => Promise<void>;
  /** Keeps the learner's look back, apart from the marked work. */
  readonly reflect: (reflection: string) => Promise<void>;
}

export type MarkedTab = 'overview' | 'detail' | 'pages' | 'media' | 'practice';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = 7;
const PERCENT = 100;

/** "Marked Wed" within the last week, "Marked Wed 9 Dec" before that. */
export function dayText(said: string, at: string, now: Date = new Date()): string {
  const days = Math.round((Date.parse(schoolDay(now)) - Date.parse(schoolDay(at))) / DAY_MS);
  if (days === 0) return `${said} today`;
  const date = shortDate(at, now);
  return `${said} ${days > 0 && days < WEEK ? date.split(' ')[0] : date}`;
}

/** A formula such as F = ma, or a unit with a power such as m/s². */
const FORMULA = /[A-Za-z]+ = [\p{L}\p{N}/·²³]+|[\p{L}/·]+[²³]/gu;

/** The teacher's words with each formula and unit set apart, as the design prints them in bold. */
export function boldParts(text: string): { text: string; bold: boolean }[] {
  const parts: { text: string; bold: boolean }[] = [];
  let from = 0;
  for (const found of text.matchAll(FORMULA)) {
    if (found.index > from) parts.push({ text: text.slice(from, found.index), bold: false });
    parts.push({ text: found[0], bold: true });
    from = found.index + found[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), bold: false });
  return parts;
}

export const sharePercent = (score: number, max: number): number => (max > 0 ? Math.round((score / max) * PERCENT) : 0);

export const lostMarks = (criteria: readonly Criterion[]): (Criterion & { lost: number })[] => criteria.filter((c) => c.score < c.max).map((c) => ({ ...c, lost: c.max - c.score }));

export const practiceScore = (questions: readonly Pick<Question, 'answer'>[], picks: readonly number[]): number => questions.filter((q, i) => q.answer === picks[i]).length;

/** The sizes a marked page is read at, in percent. */
export const ZOOMS = [50, 75, 100, 125, 150, 200] as const;

export function zoomStep(zoom: number, by: 1 | -1): number {
  const at = ZOOMS.findIndex((z) => z === zoom);
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, at + by))];
}
