/** What the Assignments page works out from the learner's work and subjects: its filters, banner and subject cards. */
import { OPENS, WAS_DUE, type WorkRow, type WorkState } from './work-data';

/** Which kinds of work the list shows: everything at first; the Filter leaves marked topic checks out, or shows only checks. */
export type KindFilter = 'assignments' | 'checks' | 'all';

export interface WorkFilter {
  readonly state: WorkState | 'all';
  /** One subject's name, or null for every subject. */
  readonly subject: string | null;
  readonly kind: KindFilter;
  readonly query: string;
}

/** One of the learner's subjects with the practice they may open in it. */
export interface SubjectPractice {
  readonly key: string;
  readonly name: string;
  readonly level: string;
  readonly topics: number;
  /** The topic its newest activity or exercise is on, or '' without one. */
  readonly topic: string;
  readonly activities: number;
  readonly exercises: number;
}

export interface SubjectCard {
  readonly key: string;
  readonly name: string;
  readonly detail: string;
  readonly activities: string;
  readonly exercises: string;
}

const CHECK = 'quiz';
const SEPARATOR = ' · ';

const isOpen = (w: WorkRow) => !w.closed && (w.state === 'due' || w.state === 'draft');
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The subject of "S3 · Mathematics · Quadratic equations". */
export function subjectOf(w: Pick<WorkRow, 'subject'>): string {
  const parts = w.subject.split(SEPARATOR);
  return parts[1] ?? parts[0];
}

function ofKind(w: WorkRow, kind: KindFilter): boolean {
  switch (kind) {
    case 'assignments':
      return w.kind !== CHECK || isOpen(w);
    case 'checks':
      return w.kind === CHECK;
    default:
      return true;
  }
}

function inState(w: WorkRow, state: WorkFilter['state']): boolean {
  if (state === 'all') return true;
  return state === 'due' ? isOpen(w) : w.state === state;
}

export function filterWork(rows: readonly WorkRow[], filter: WorkFilter): WorkRow[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter(
    (w) =>
      (query ? `${w.title} ${w.subject}`.toLowerCase().includes(query) : ofKind(w, filter.kind)) &&
      inState(w, filter.state) &&
      (filter.subject === null || subjectOf(w) === filter.subject),
  );
}

/** The piece of work to do next: the list has open work first, soonest due at the top. */
export function upNext(rows: readonly WorkRow[]): WorkRow | null {
  return rows.find(isOpen) ?? null;
}

/** "Today · 23:59" as the banner writes it: "Due today at 23:59". */
export function bannerDue(due: string): string {
  const [day, time] = due.split(SEPARATOR);
  if (!time) return due;
  if (day.startsWith(OPENS) || day.startsWith(WAS_DUE)) return `${day} at ${time}`;
  return `Due ${day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : day} at ${time}`;
}

/** The learner's subjects as cards: those with work first, in the list's order, then the rest as the library has them. */
export function subjectCards(subjects: readonly SubjectPractice[], rows: readonly WorkRow[]): SubjectCard[] {
  const order = [...new Set(rows.map(subjectOf))];
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  return [...subjects]
    .sort((a, b) => rank(a.name) - rank(b.name))
    .map((s) => ({
      key: s.key,
      name: s.name,
      detail: [s.level, s.topic || count(s.topics, 'topic', 'topics')].join(SEPARATOR),
      activities: count(s.activities, 'activity', 'activities'),
      exercises: count(s.exercises, 'exercise', 'exercises'),
    }));
}
