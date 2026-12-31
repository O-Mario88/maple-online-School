/**
 * The free plan: what opens once the free month is over and nothing is paid, and what every
 * paid plan includes too. Five video lessons and ten past papers a month, two live classes a week
 * (Monday to Sunday, as api/internal/access counts them), whichever the learner chooses; and every
 * book in the Digital Library, with no limit. Something already opened in the period opens again.
 * People on the free plan see ads.
 */

/** How many of each the free plan opens in its period. */
export const FREE_LIMITS = { lesson: 5, live: 2, paper: 10 } as const;
export type FreeKind = keyof typeof FREE_LIMITS;

/** Live classes count by the week; the rest by the month. */
const WEEKLY: ReadonlySet<FreeKind> = new Set(['live']);

/** What a learner has opened on the free plan this period, by id. */
export interface FreeUse {
  /** YYYY-MM. */
  month: string;
  /** The week's Monday, YYYY-MM-DD. */
  week: string;
  lesson: readonly string[];
  live: readonly string[];
  paper: readonly string[];
  /** Papers a teacher set: school work, open whatever the plan and never counted. */
  setPapers?: readonly string[];
}

const BOOK = '/learn/library/';
const KINDS: Readonly<Record<string, FreeKind>> = { '/learn/lesson': 'lesson', '/learn/live-room': 'live', '/learn/paper': 'paper' };
const DAY_MS = 86_400_000;

/** The month a day falls in ("2026-11-03" → "2026-11"). */
export const monthOf = (day: string) => day.slice(0, 7);

/** The Monday of the week a day falls in ("2026-11-18" → "2026-11-16"). */
export function weekOf(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  const back = (at.getUTCDay() + 6) % 7;
  return new Date(at.getTime() - back * DAY_MS).toISOString().slice(0, 10);
}

/** Nothing opened yet, on the given day (YYYY-MM-DD). */
export const noFreeUse = (day: string): FreeUse => ({ month: monthOf(day), week: weekOf(day), lesson: [], live: [], paper: [] });

/** The use as it stands on a day: a new week starts live classes again, a new month the rest. */
function current(use: FreeUse, day: string): FreeUse {
  const now = noFreeUse(day);
  const keep = (kind: FreeKind) => (WEEKLY.has(kind) ? use.week === now.week : use.month === now.month);
  return { ...now, setPapers: use.setPapers, lesson: keep('lesson') ? use.lesson : [], live: keep('live') ? use.live : [], paper: keep('paper') ? use.paper : [] };
}

/** Whether this is a paper a teacher set the learner. */
export const isSetPaper = (kind: FreeKind, id: string | undefined, use: FreeUse) => kind === 'paper' && id !== undefined && (use.setPapers?.includes(id) ?? false);

/** The kind of thing a page opens on the free plan, or null. */
export const freeKindOf = (path: string): FreeKind | null => KINDS[path] ?? null;

/** A page that names nothing counts as one item of its kind. */
const keyOf = (kind: FreeKind, id: string | undefined) => id ?? `${kind}:default`;

export function freeLeft(kind: FreeKind, use: FreeUse, day: string): number {
  return Math.max(0, FREE_LIMITS[kind] - current(use, day)[kind].length);
}

/** Whether the free plan opens this page (with the id it opens, if any) on this day. */
export function freeAllows(path: string, id: string | undefined, use: FreeUse, day: string): boolean {
  if (path.startsWith(BOOK)) return true;
  const kind = KINDS[path];
  if (!kind) return false;
  if (isSetPaper(kind, id, use)) return true;
  const now = current(use, day);
  return now[kind].includes(keyOf(kind, id)) || now[kind].length < FREE_LIMITS[kind];
}

/** The use after opening a page: it counts once, and only while the allowance lasts. */
export function recordFree(path: string, id: string | undefined, use: FreeUse, day: string): FreeUse {
  const kind = KINDS[path];
  const now = current(use, day);
  if (!kind || isSetPaper(kind, id, use)) return now;
  const key = keyOf(kind, id);
  if (now[kind].includes(key) || now[kind].length >= FREE_LIMITS[kind]) return now;
  return { ...now, [kind]: [...now[kind], key] };
}
