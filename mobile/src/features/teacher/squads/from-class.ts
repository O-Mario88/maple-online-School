/**
 * Squads made from a live class (Edwin, 31 December 2026; approved as drawn on 2 January 2027): who came, shared into squads
 * of up to twelve, which the teacher may change before opening them. Pure: no colours, no fetching.
 */
import { countOf } from '@/lib/plural';

/** The fewest and the most learners a squad may hold. */
const LEAST = 2;
const MOST = 12;
/** Names shown on a squad before the rest become a number. */
const NAMED = 4;

export interface CameToClass {
  readonly id: string;
  readonly name: string;
}

/** A live class that has ended, whose squads the teacher has not opened yet. */
export interface ClassOffer {
  readonly session: string;
  readonly title: string;
  /** "Today, 10:00 AM". */
  readonly when: string;
  /** Whether the lesson has a topic; the teacher chooses one where it has none. */
  readonly hasTopic: boolean;
  /** The questions put to the class, which start the chat. */
  readonly questions: readonly string[];
  readonly groups: readonly (readonly CameToClass[])[];
}

/** The offer's learners as the teacher has them now; `out` are in no squad. */
export interface Sharing {
  readonly squads: readonly (readonly CameToClass[])[];
  readonly out: readonly CameToClass[];
}

export const OUT = 'out';

export const cameTo = (offer: ClassOffer): number => offer.groups.reduce((n, g) => n + g.length, 0);

export const offerLine = (offer: ClassOffer): string => `${offer.when} · ${countOf(cameTo(offer), 'learner')} came · ${countOf(offer.groups.length, 'squad')} ready`;

/** One learner put in another squad, or in none. */
export function placed(now: Sharing, learner: CameToClass, to: string): Sharing {
  const without = (list: readonly CameToClass[]) => list.filter((l) => l.id !== learner.id);
  return {
    squads: now.squads.map((g, i) => (String(i) === to ? [...without(g), learner] : without(g))),
    out: to === OUT ? [...without(now.out), learner] : without(now.out),
  };
}

/** The squads that would be opened: one everybody was moved out of is not made. */
export const toOpen = (now: Sharing): readonly (readonly CameToClass[])[] => now.squads.filter((g) => g.length > 0);

export function sharingProblem(now: Sharing): string {
  if (toOpen(now).length === 0) return 'Put at least 2 learners in a squad.';
  const alone = now.squads.findIndex((g) => g.length > 0 && g.length < LEAST);
  if (alone >= 0) return `Squad ${alone + 1} needs at least ${LEAST} learners.`;
  const full = now.squads.findIndex((g) => g.length > MOST);
  return full >= 0 ? `Squad ${full + 1} has more than ${MOST} learners.` : '';
}

/** The first names on a squad, and how many more there are. */
export function named(squad: readonly CameToClass[]): readonly string[] {
  const more = squad.length - NAMED;
  return [...squad.slice(0, NAMED).map((l) => l.name), ...(more > 0 ? [`and ${more} more`] : [])];
}

export function moderates(squads: number): string {
  if (squads === 1) return 'You moderate the squad. Your class rules apply, and learners are told when you open it.';
  return `You moderate ${squads === 2 ? 'both' : `all ${squads}`} squads. Your class rules apply, and learners are told when you open them.`;
}
