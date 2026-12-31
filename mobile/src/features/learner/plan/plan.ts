/**
 * Rules behind My Personalized Learning Plan: where each phase of the journey stands, how
 * each subject is going and what to do next, and whether the learner is on track.
 */

export interface PlanPhase {
  title: string;
  /** The first and last week of the phase, inclusive. */
  from: number;
  to: number;
}

export type PhaseStatus = 'done' | 'current' | 'upcoming';

export function phaseStatus(p: PlanPhase, week: number): PhaseStatus {
  if (week > p.to) return 'done';
  return week >= p.from ? 'current' : 'upcoming';
}

/** Shown where nobody has marked anything of the learner's: no work is not weak work. */
export const NOT_ASSESSED = 'Not assessed yet';
export type SubjectLevel = 'Strong' | 'Good' | 'Developing' | typeof NOT_ASSESSED;

const STRONG = 0.85;
const GOOD = 0.65;

/**
 * What a subject's level is judged on (0 to 1): the learner's marked work, null while there is none. A plan that brought
 * its progress forward, as the sample does, is judged on that.
 */
export const standing = (x: { progress: number; evidence?: number | null }): number | null => (x.evidence === undefined ? x.progress : x.evidence);

/** How a subject is going, from what it is judged on. */
export const levelFor = (at: number | null): SubjectLevel =>
  at === null ? NOT_ASSESSED : at >= STRONG ? 'Strong' : at >= GOOD ? 'Good' : 'Developing';

/** A strong subject is reviewed; the rest carry on. */
export const subjectAction = (at: number | null): 'Review' | 'Continue' => (at !== null && at >= STRONG ? 'Review' : 'Continue');

/** The average progress across subjects, as a whole percent. */
export function overallProgress(progress: readonly number[]): number {
  return progress.length ? Math.round((progress.reduce((n, p) => n + p, 0) / progress.length) * 100) : 0;
}

/** On track while overall progress keeps up with the share of weeks gone. In the first none has gone, so nothing done is a plan not started. */
export function planStatus(overallPct: number, week: number, weeks: number): 'On track' | 'Behind' | 'Not started' {
  if (overallPct < Math.round(((week - 1) / weeks) * 100)) return 'Behind';
  return overallPct > 0 ? 'On track' : 'Not started';
}

/** The words on the plan's progress card. Praise is for a plan that is on track with something shown. */
export function planCheer(overallPct: number, status: ReturnType<typeof planStatus>): { title: string; body: string } {
  if (status === 'On track' && overallPct > 0) {
    return { title: 'You’re Doing Great!', body: `Keep your momentum. You’re ${overallPct}% closer to your goal.` };
  }
  return { title: 'Your Next Step Counts', body: `You’re ${overallPct}% of the way to your goal. Start with This Week’s Focus.` };
}

/** The phases for a plan of another length: each ends at the same share of the plan, starting the week after the last. */
export function scalePhases<T extends PlanPhase>(phases: readonly T[], weeks: number, length: number): readonly T[] {
  if (weeks === length) return phases;
  return phases.reduce<T[]>((out, p) => {
    const from = out.length ? out[out.length - 1].to + 1 : 1;
    return [...out, { ...p, from, to: Math.max(from, Math.round((p.to * length) / weeks)) }];
  }, []);
}

/** My Plan's tabs, in order. */
export const PLAN_TABS = ['plan', 'progress', 'career', 'subject', 'schedule', 'goals', 'recs'] as const;
export type PlanTab = (typeof PLAN_TABS)[number];

/** The tab a link's `?tab=` asks for, or null when it names none. */
export function planTabFromLink(param: unknown): PlanTab | null {
  return typeof param === 'string' && (PLAN_TABS as readonly string[]).includes(param) ? (param as PlanTab) : null;
}
