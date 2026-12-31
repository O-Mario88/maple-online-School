/** Moving learners up at the end of a year: the words and choices of the box, from the school's undecided learners. */
import type { components } from '@/lib/api/schema';

export type YearMove = components['schemas']['YearMove'];
export type MoveLevel = YearMove['levels'][number];
export type MoveLearner = MoveLevel['learners'][number];
export type YearMoveInput = components['schemas']['YearMoveInput'];

/** `up:` with the class they move to, or stay, or leave; '' while nothing can be chosen for them. */
export type Choice = `up:${number}` | 'stay' | 'leave' | '';
/** What was chosen for a learner, by their id, where it isn't what the box starts with. */
export type Choices = Readonly<Record<number, Choice>>;

export function undecided(y: YearMove | null | undefined): number {
  return (y?.levels ?? []).reduce((n, l) => n + l.learners.length, 0);
}

/** The highest class with learners still to decide: moving it first leaves its places free for the class below. */
export function firstLevel(y: YearMove): number {
  return ([...y.levels].reverse().find((l) => l.learners.length > 0) ?? y.levels[0])?.id ?? 0;
}

export function levelChip(l: MoveLevel): string {
  return `${l.next ? `${l.name} to ${l.next}` : `${l.name} leavers`} (${l.learners.length})`;
}

/** Up, unless the class is the last the school teaches, whose learners leave. */
export function startsWith(level: MoveLevel, x: MoveLearner): Choice {
  if (!level.next) return 'leave';
  return x.stream_id === null ? '' : `up:${x.stream_id}`;
}

export function choicesOf(level: MoveLevel): { key: Choice; label: string }[] {
  const up = level.streams.map((s) => ({ key: `up:${s.id}` as Choice, label: `Moves to ${level.streams.length === 1 ? level.next : s.name}` }));
  return [...up, { key: 'stay', label: `Stays in ${level.name}` }, { key: 'leave', label: 'Leaves the school' }];
}

function chosen(level: MoveLevel, choices: Choices): Choice[] {
  return level.learners.map((x) => choices[x.id] ?? startsWith(level, x));
}

const how = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 move up, 1 stays, 1 leaves", leaving out what happens to nobody. */
export function outcome(level: MoveLevel, choices: Choices): string {
  const all = chosen(level, choices);
  const up = all.filter((c) => c.startsWith('up:')).length;
  const stay = all.filter((c) => c === 'stay').length;
  const leave = all.filter((c) => c === 'leave').length;
  return [up && how(up, 'moves up', 'move up'), stay && how(stay, 'stays', 'stay'), leave && how(leave, 'leaves', 'leave')].filter(Boolean).join(', ');
}

/** What is sent for the class, or null while a learner has nothing chosen. */
export function sent(y: YearMove, level: MoveLevel, choices: Choices): YearMoveInput | null {
  const all = chosen(level, choices);
  if (all.length === 0 || all.includes('')) return null;
  return {
    year_id: y.year_id,
    learners: level.learners.map((x, i) => {
      const c = all[i];
      return c.startsWith('up:') ? { learner_id: x.id, next: 'up', stream_id: Number(c.slice(3)) } : { learner_id: x.id, next: c as 'stay' | 'leave' };
    }),
  };
}

export const averageWords = (x: MoveLearner) => (x.average === null ? 'Not assessed' : `${x.average}%`);

export const moveLabel = (level: MoveLevel) => `Move ${how(level.learners.length, 'learner', 'learners')}`;
