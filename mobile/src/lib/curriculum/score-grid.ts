/**
 * NCDC's grid for an Activity of Integration's output (docs/curriculum-ncdc.md section 10, N4a), as the 2022 Lower
 * Secondary sample items score an extended item: relevance, accuracy and coherence from 0 to 3 and excellence 0 or 1,
 * ten in all (the parts are lib/cbc's RACE). The builder, Marking and the learner's activity page word it the same way.
 * Maple's three formative levels stay the competency evidence; the score sits beside them and is never a national grade.
 */
import type { components } from '@/lib/api/schema';
import { RACE, raceTotal } from '@/lib/cbc';

export type ScoreGrid = components['schemas']['ActivityScoreGrid'];
export type ScoreBand = components['schemas']['ActivityScoreBand'];
export type GridScores = components['schemas']['ActivityGridScores'];
export type GridPartKey = (typeof RACE)[number]['key'];
type BandKey = Exclude<GridPartKey, 'excellence'>;

export const GRID_PARTS = RACE;

export const GRID_TOTAL = raceTotal({ relevance: 0, accuracy: 0, coherence: 0, excellence: 0 }).max;

export const GRID_NAME = 'NCDC score grid';

/** Maple's general guidance for scoring, in its own words. */
export const SCORING_GUIDANCE =
  'Mark positively: credit what the learner shows rather than hunting for faults. Within a score, place a response at the bottom, middle or top by how fully it meets it, and never take marks twice for one slip carried through a calculation.';

const BAND_KEYS: readonly BandKey[] = ['relevance', 'accuracy', 'coherence'];
const SCORE_WORDS: readonly [keyof ScoreBand, number][] = [
  ['three', 3],
  ['two', 2],
  ['one', 1],
];
const MAX_TEXT = 500;

/** Maple's general wording to start a grid from; the teacher adapts it to the task. */
export function mapleGrid(): ScoreGrid {
  return {
    relevance: {
      three: 'Every part of the response answers the task and uses the situation given.',
      two: 'Most of the response answers the task; some of it strays from the situation.',
      one: 'A little of the response answers the task.',
    },
    accuracy: {
      three: 'The facts, working and results are correct throughout.',
      two: 'Most facts and results are correct, with minor slips.',
      one: 'Some facts or results are correct.',
    },
    coherence: {
      three: 'The response is well organised: each step follows from the last and leads to a clear conclusion.',
      two: 'The response is mostly organised, with some gaps between steps.',
      one: 'The ideas are listed with little link between them.',
    },
    excellence: 'Adds something useful nobody asked for, such as a precaution, a check or a further application.',
  };
}

/** What a grid still lacks, in the order the form shows it; empty when it is whole. */
export function gridProblems(g: ScoreGrid): string[] {
  const out: string[] = [];
  for (const key of BAND_KEYS) {
    for (const [word, score] of SCORE_WORDS) {
      const text = g[key][word].trim();
      if (!text) out.push(`Say what scores ${score} for ${key}.`);
      else if (text.length > MAX_TEXT) out.push(`Keep what scores ${score} for ${key} under ${MAX_TEXT} characters.`);
    }
  }
  const excellence = g.excellence.trim();
  if (!excellence) out.push('Say what earns the excellence point.');
  else if (excellence.length > MAX_TEXT) out.push(`Keep what earns the excellence point under ${MAX_TEXT} characters.`);
  return out;
}

/** The grid as the API reads it: every description trimmed. */
export function trimGrid(g: ScoreGrid): ScoreGrid {
  const band = (b: ScoreBand): ScoreBand => ({ three: b.three.trim(), two: b.two.trim(), one: b.one.trim() });
  return { relevance: band(g.relevance), accuracy: band(g.accuracy), coherence: band(g.coherence), excellence: g.excellence.trim() };
}

/** The descriptions of one part, highest score first. */
export function partBands(g: ScoreGrid, key: GridPartKey): { score: number; text: string }[] {
  if (key === 'excellence') return [{ score: 1, text: g.excellence }];
  return SCORE_WORDS.map(([word, score]) => ({ score, text: g[key][word] }));
}

export const gridTotal = (s: GridScores): number => raceTotal(s).score;

/** "7 of 10: relevance 3, accuracy 2, coherence 2, excellence 0" */
export function scoreLine(s: GridScores): string {
  return `${gridTotal(s)} of ${GRID_TOTAL}: ${GRID_PARTS.map((p) => `${p.key} ${s[p.key]}`).join(', ')}`;
}

/** The line under a learner's rubric: neither Maple's levels nor the grid score is a national grade. */
export const rubricNote = (hasGrid: boolean): string =>
  hasGrid
    ? 'The levels are Maple’s formative levels, to guide your learning, and the score follows NCDC’s sample items. Neither is a national grade.'
    : 'These are Maple’s formative levels, to guide your learning. They are not a national grade.';
