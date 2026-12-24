/**
 * What a teacher fills in to create a squad or to group a class (Edwin's specification of 24 Dec 2026), and what is
 * still missing before it can be saved. A proposal only suggests groups: nothing is stored until the teacher confirms.
 */
import type { Person } from './squads-page';

export interface RosterLearner extends Person {
  readonly id: string;
}

export interface RosterTopic {
  readonly name: string;
  readonly outcomes: readonly string[];
}

/** The class a squad is made from: who may join, what it may study, and who may help moderate. */
export interface Roster {
  readonly teacher: string;
  readonly learners: readonly RosterLearner[];
  readonly topics: readonly RosterTopic[];
  readonly coModerators: readonly string[];
  /** The class's own rules, which a new squad starts with. */
  readonly rules: string;
}

export interface NewSquad {
  readonly name: string;
  readonly description: string;
  readonly topic: string;
  readonly outcomes: readonly string[];
  readonly objective: string;
  readonly max: number | null;
  readonly learners: readonly string[];
  /** YYYY-MM-DD; the end may be ''. */
  readonly start: string;
  readonly end: string;
  readonly coModerator: string;
  readonly rules: string;
  readonly video: boolean;
  readonly groupWork: boolean;
}

export const NAME_MAX = 80;
export const TEXT_MAX = 500;
export const RULES_MAX = 2000;
export const SQUAD_MIN = 2;
export const SQUAD_MAX = 12;
/** The size the forms open with: the mockup's squads have four or five learners. */
export const USUAL_SIZE = 5;

/** Whole learners a squad may hold, from two to twelve; null while the box is empty or wrong. */
export function sizeTyped(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= SQUAD_MIN && n <= SQUAD_MAX ? n : null;
}

/** The first thing still missing, in the order of the form; '' when the squad can be created. */
export function newSquadProblem(s: NewSquad, taken: readonly string[]): string {
  const name = s.name.trim();
  if (!name) return 'Give the squad a name.';
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return `There is already a squad called ${name}.`;
  if (!s.topic) return 'Choose the topic the squad studies.';
  if (s.outcomes.length === 0) return 'Choose at least one learning outcome.';
  if (!s.objective.trim()) return 'Say what the squad is for.';
  if (s.max === null) return `A squad has from ${SQUAD_MIN} to ${SQUAD_MAX} learners.`;
  if (s.learners.length < SQUAD_MIN) return `Choose at least ${SQUAD_MIN} learners.`;
  if (s.learners.length > s.max) return `Choose at most ${s.max} learners, or raise the maximum.`;
  if (!s.start) return 'Give the day the squad starts.';
  if (s.end && s.end <= s.start) return 'The squad ends after it starts.';
  if (!s.rules.trim()) return 'Write the discussion rules.';
  return '';
}

export const GROUP_METHODS = [
  { key: 'manual', label: 'Manual grouping', detail: 'You choose the members.' },
  { key: 'random', label: 'Random grouping', detail: 'Learners are shared out by chance.' },
  { key: 'mixed', label: 'Mixed proficiency', detail: 'Each squad has learners who can help one another.' },
  { key: 'gaps', label: 'Common learning gaps', detail: 'Learners with the same difficulty work on it together.' },
  { key: 'project', label: 'Project-based grouping', detail: 'Even squads for a collaborative project.' },
  { key: 'revision', label: 'Examination revision', detail: 'Learners revising the same topics.' },
  { key: 'recommended', label: 'Recommended by Maple', detail: 'Suggested from assessed work. You decide.' },
] as const;
export type GroupMethod = (typeof GROUP_METHODS)[number]['key'];

export interface ProposedGroup {
  readonly name: string;
  readonly topic: string;
  /** Why these learners, for the teacher alone; '' where chance chose. */
  readonly why: string;
  readonly learners: readonly string[];
}

/** How many learners go in each squad when a class is shared out: no squad is over the size, and none differs by more than one. */
export function sharesOf(learners: number, size: number): readonly number[] {
  if (learners === 0) return [];
  const squads = Math.ceil(learners / size);
  const least = Math.floor(learners / squads);
  const extra = learners % squads;
  return Array.from({ length: squads }, (_, i) => least + (i < extra ? 1 : 0));
}

/** The groups with one learner moved to another; nothing changes where the learner is already there. */
export function moved(groups: readonly ProposedGroup[], learner: string, to: number): readonly ProposedGroup[] {
  return groups.map((g, i) => (i === to ? (g.learners.includes(learner) ? g : { ...g, learners: [...g.learners, learner] }) : { ...g, learners: g.learners.filter((l) => l !== learner) }));
}

export function groupsProblem(groups: readonly ProposedGroup[], size: number, taken: readonly string[]): string {
  const names = groups.map((g) => g.name.trim().toLowerCase());
  if (names.some((n) => n === '')) return 'Give every squad a name.';
  const twice = groups.find((g, i) => names.indexOf(names[i]) !== i || taken.some((t) => t.toLowerCase() === names[i]));
  if (twice) return `There is already a squad called ${twice.name.trim()}.`;
  const small = groups.find((g) => g.learners.length < SQUAD_MIN);
  if (small) return `${small.name} needs at least ${SQUAD_MIN} learners.`;
  const full = groups.find((g) => g.learners.length > size);
  return full ? `${full.name} has more than ${size} learners.` : '';
}
