/** Moving learners up at the end of a year: the Headteacher's decisions in words and choices, from the undecided learners. */
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { decidedWords, goes, hasCondition, type Kind } from '@/features/promotion/promotion';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';

export type YearMove = components['schemas']['YearMove'];
export type MoveLevel = YearMove['levels'][number];
export type MoveLearner = MoveLevel['learners'][number];
export type YearMoveInput = components['schemas']['YearMoveInput'];

/** One of the eight decisions, or leaving the school; '' while nothing is chosen. */
export type Choice = Kind | 'leave' | '';
export interface Chosen {
  readonly decision: Choice;
  /** The class they move to, for a promotion. */
  readonly stream: number | null;
  /** What must be met and by when, for a conditional promotion or a remedial assessment. */
  readonly condition: string;
  readonly due: string;
}
/** What was chosen for a learner, by their id, where it isn't what the box starts with. */
export type Choices = Readonly<Record<number, Partial<Chosen>>>;

export function undecided(y: YearMove | null | undefined): number {
  return (y?.levels ?? []).reduce((n, l) => n + l.learners.length, 0);
}

/** The highest class with learners still to decide: moving it first leaves its places free for the class below. */
export function firstLevel(y: YearMove): number {
  return ([...y.levels].reverse().find((l) => l.learners.length > 0) ?? y.levels[0])?.id ?? 0;
}

export const levelChip = (l: MoveLevel): string => `${levelLabel(l.name)} · ${l.learners.length}`;

/** How long a learner is given to meet a condition, until the Headteacher chooses another day. */
const CONDITION_DAYS = 28;
const DAY_MS = 86_400_000;
const dayAhead = (days: number): string => schoolDay(new Date(Date.now() + days * DAY_MS));

const reviewOf = (level: MoveLevel, x: MoveLearner) => level.reviews.find((r) => r.class === x.class);
/** Whether the class teacher and the Director of Studies have both had their say on the learner's class. */
export const isAgreed = (level: MoveLevel, x: MoveLearner): boolean => reviewOf(level, x)?.status === 'agreed';

/** The last class the school teaches has no class after it, so its learners leave unless the school says otherwise. */
export function startsWith(level: MoveLevel, x: MoveLearner): Chosen {
  const said = (x.decided || x.recommended || x.suggested) as Kind | '';
  const decision: Choice = !level.next ? 'leave' : isAgreed(level, x) ? said : '';
  return { decision, stream: x.stream_id, condition: x.condition, due: x.due_on ?? dayAhead(CONDITION_DAYS) };
}

export const chosenFor = (level: MoveLevel, x: MoveLearner, choices: Choices): Chosen => ({ ...startsWith(level, x), ...choices[x.id] });

export function choicesOf(level: MoveLevel, x: MoveLearner): { key: Choice; label: string }[] {
  const leave = { key: 'leave' as const, label: 'Leaves the school' };
  if (!isAgreed(level, x)) return [leave];
  const all: readonly Kind[] = level.next ? ['promote', 'promote_enrichment', 'promote_support', 'conditional', 'remedial', 'academic_review', 'insufficient', 'repeat'] : ['repeat'];
  return [...all.map((key) => ({ key, label: decidedWords(key, level.name) })), leave];
}

/** Still waiting on the same thing as last time, so there is nothing new to approve or to tell the family. */
function unchanged(x: MoveLearner, c: Chosen): boolean {
  return c.decision !== '' && c.decision !== 'leave' && goes(c.decision) === 'wait' && c.decision === x.decided && c.condition.trim() === x.condition && (!hasCondition(c.decision) || c.due === (x.due_on ?? ''));
}

/** Who this press decides: everyone with a choice made that is new. */
export function deciding(level: MoveLevel, choices: Choices): { x: MoveLearner; c: Chosen }[] {
  return level.learners.map((x) => ({ x, c: chosenFor(level, x, choices) })).filter(({ x, c }) => c.decision !== '' && !unchanged(x, c));
}

const isUp = (c: Choice) => c !== '' && c !== 'leave' && goes(c) === 'up';

/** "25 promoted, 1 to repeat, 1 to be reassessed, 1 waiting for marks", leaving out what happens to nobody. */
export function outcome(level: MoveLevel, choices: Choices): string {
  const all = deciding(level, choices).map((d) => d.c.decision);
  const of = (k: Choice) => all.filter((c) => c === k).length;
  const said: [number, string][] = [
    [all.filter(isUp).length, 'promoted'], [of('repeat'), 'to repeat'], [of('remedial'), 'to be reassessed'], [of('academic_review'), 'to be reviewed'],
    [of('insufficient'), 'waiting for marks'], [of('leave'), 'leaving the school'],
  ];
  return said.filter(([n]) => n > 0).map(([n, words]) => `${n} ${words}`).join(', ');
}

/** What is missing before the class can be approved, or null. */
export function missing(level: MoveLevel, choices: Choices): string | null {
  for (const { x, c } of deciding(level, choices)) {
    if (isUp(c.decision) && c.stream === null) return `Choose the class ${x.name} moves to.`;
    if (hasCondition(c.decision) && !c.condition.trim()) return `Say what ${x.name} must do.`;
    if (hasCondition(c.decision) && !c.due) return `Choose the day ${x.name} must meet it by.`;
  }
  return null;
}

/** What is sent for the class, or null while nothing is ready to approve. */
export function sent(y: YearMove, level: MoveLevel, choices: Choices): YearMoveInput | null {
  const all = deciding(level, choices);
  if (all.length === 0 || missing(level, choices)) return null;
  return {
    year_id: y.year_id,
    learners: all.map(({ x, c }) => ({
      learner_id: x.id,
      decision: c.decision as Kind | 'leave',
      ...(isUp(c.decision) && c.stream !== null ? { stream_id: c.stream } : {}),
      ...(hasCondition(c.decision) ? { condition: c.condition.trim(), due_on: c.due } : {}),
    })),
  };
}

/** What the Headteacher should know before approving: who repeats, who waits and on what, and whose class is not ready. */
export function cautions(level: MoveLevel, choices: Choices, day: (iso: string) => string): string[] {
  const out: string[] = [];
  for (const { x, c } of deciding(level, choices)) {
    if (c.decision === 'repeat') out.push(`${x.name} repeats ${levelLabel(level.name)} only if you approve it. The family gets the reason and the study list.`);
    if (c.decision === 'remedial') out.push(`${x.name} is decided after the remedial assessment${c.due ? ` on ${day(c.due)}` : ''}.`);
    if (c.decision === 'academic_review') out.push(`${x.name} isn’t moved until the review ends.`);
    if (c.decision === 'insufficient') out.push(`${x.name} isn’t moved: marks are missing.`);
  }
  const waiting = level.learners.filter((x) => level.next && !isAgreed(level, x)).length;
  if (waiting) out.push(`${countOf(waiting, 'learner')} can’t be decided until their class’s review is agreed.`);
  return out;
}

export const averageWords = (x: MoveLearner) => (x.average === null ? 'Not yet' : `${x.average}%`);
