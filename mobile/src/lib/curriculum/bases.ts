/**
 * Bases of assessment for an S5–S6 Activity of Integration (docs/curriculum-ncdc.md section 11, N5c): the Advanced
 * Secondary Assessment Framework scores an item on two to eight bases, each 4 to 1 in the teacher's words for the task
 * (Table 2, NR2), totals them between the number of bases and four times it, and reads the total as one of five
 * performance levels (Tables 3 and 4, NR11). The builder, Marking and the learner's activity page word it the same way.
 * Maple's three formative levels stay the competency evidence; the score is the school's, reported to parents, and
 * never counts towards UNEB.
 */
import type { components } from '@/lib/api/schema';

import type { AssessmentConstruct, LevelAssessment, SubjectAssessment } from './sources';

export type Basis = components['schemas']['ActivityBasis'];
export type BasesResult = components['schemas']['ActivityBasesResult'];
export type PerformanceLevel = BasesResult['level'];

export const BASES_NAME = 'Bases of assessment';
export const MIN_BASES = 2;
export const MAX_BASES = 8;
const MAX_SCORE = 4;
const MAX_NAME = 120;
const MAX_TEXT = 500;

const SCORE_WORDS: readonly [Exclude<keyof Basis, 'name'>, number][] = [
  ['four', 4],
  ['three', 3],
  ['two', 2],
  ['one', 1],
];

/** The five levels, lowest first. */
export const PERFORMANCE_LEVELS: readonly PerformanceLevel[] = ['elementary', 'basic', 'satisfactory', 'outstanding', 'exceptional'];

export const LEVEL_LABELS: Readonly<Record<PerformanceLevel, string>> = {
  elementary: 'Elementary',
  basic: 'Basic',
  satisfactory: 'Satisfactory',
  outstanding: 'Outstanding',
  exceptional: 'Exceptional',
};

/** The line beside a score on bases, wherever it shows. */
export const BASES_NOTE = 'This score is a school Activity of Integration, reported to parents. It does not count towards UNEB.';

/** The bases as Table 2 names them, worded in Maple's own words for the teacher to adapt to the task. */
export function mapleBases(): Basis[] {
  return [
    {
      name: 'Interpreting the task',
      four: 'Sees every important part of the task and places it firmly in the situation, with a clear line of reasoning.',
      three: 'Sees most parts of the task and places it in the situation, missing little.',
      two: 'Sees some parts of the task, linked loosely to the situation.',
      one: 'Shows little grasp of the task and barely refers to the situation.',
    },
    {
      name: 'Generating ideas',
      four: 'Puts forward several ideas that meet the task and suit the situation.',
      three: 'Puts forward some suitable ideas, leaving parts of the task open.',
      two: 'Puts forward a few relevant ideas; others drift from the task.',
      one: 'Offers ideas with little bearing on the task.',
    },
    {
      name: 'Connecting ideas',
      four: 'Links the ideas to each other and to the situation clearly throughout.',
      three: 'Links most ideas, though not all the way through.',
      two: 'Makes some links without explaining them.',
      one: 'Leaves the ideas standing alone.',
    },
    {
      name: 'Presenting ideas coherently',
      four: 'Presents the work in a clear, logical order that flows smoothly.',
      three: 'Presents the work mostly clearly, with small lapses.',
      two: 'Presents work that can be followed but slips in places.',
      one: 'Presents work that is hard to follow and disjointed.',
    },
    {
      name: 'Making an informed judgement',
      four: 'Reaches a well-reasoned, insightful conclusion that draws fully on what the learner knows.',
      three: 'Reaches a clear, logical conclusion backed by evidence, with some evaluation.',
      two: 'Reaches a relevant conclusion with shallow reasoning.',
      one: 'Draws on little knowledge and reasons weakly.',
    },
  ];
}

export const emptyBasis = (): Basis => ({ name: '', four: '', three: '', two: '', one: '' });

/** What a set of bases still lacks, in the order the form shows it; empty when it is whole. */
export function basesProblems(bases: readonly Basis[]): string[] {
  if (bases.length < MIN_BASES || bases.length > MAX_BASES) return [`Give the activity ${MIN_BASES} to ${MAX_BASES} bases of assessment.`];
  const out: string[] = [];
  bases.forEach((b, i) => {
    const n = i + 1;
    const name = b.name.trim();
    if (!name) out.push(`Name basis ${n}.`);
    else if (name.length > MAX_NAME) out.push(`Keep basis ${n}’s name under ${MAX_NAME} characters.`);
    for (const [word, score] of SCORE_WORDS) {
      const text = b[word].trim();
      if (!text) out.push(`Say what scores ${score} for basis ${n}.`);
      else if (text.length > MAX_TEXT) out.push(`Keep what scores ${score} for basis ${n} under ${MAX_TEXT} characters.`);
    }
  });
  return out;
}

/** The bases as the API reads them: every word trimmed. */
export const trimBases = (bases: readonly Basis[]): Basis[] =>
  bases.map((b) => ({ name: b.name.trim(), four: b.four.trim(), three: b.three.trim(), two: b.two.trim(), one: b.one.trim() }));

/** What each score looks like on a basis, 4 first. */
export const basisBands = (b: Basis): { score: number; text: string }[] => SCORE_WORDS.map(([word, score]) => ({ score, text: b[word] }));

/**
 * The performance level of a total on a number of bases (NR11), as the API reads it: the range from one a basis to
 * four a basis split into five intervals, rounded to the nearest whole; Exceptional takes what is left at the top.
 */
export function basesLevel(total: number, bases: number): PerformanceLevel {
  const interval = Math.max(1, Math.round(((MAX_SCORE - 1) * bases) / PERFORMANCE_LEVELS.length));
  const step = Math.floor((total - bases) / interval);
  return PERFORMANCE_LEVELS[Math.min(Math.max(step, 0), PERFORMANCE_LEVELS.length - 1)];
}

/** "15 of 20 (from 5) · Outstanding" */
export const basesLine = (r: BasesResult): string => `${r.total} of ${r.max} (from ${r.min}) · ${LEVEL_LABELS[r.level]}`;

/** The subject as its level's end-of-cycle assessment holds it, when the level is offered and assesses it by constructs. */
export function subjectByConstructs(level: { assessment: LevelAssessment | null } | undefined, subjectId: number | null): SubjectAssessment | null {
  const a = level?.assessment;
  if (!a || subjectId === null || (a.status !== 'approved' && a.status !== 'active')) return null;
  return a.subjects.find((s) => s.id === subjectId) ?? null;
}

/** The constructs the chosen topics count towards, in the guidelines' order. */
export function constructsOfTopics(subject: SubjectAssessment | null, topicIds: readonly number[]): AssessmentConstruct[] {
  return (subject?.guideline?.constructs ?? []).filter((c) => c.topics.some((t) => topicIds.includes(t.id)));
}
