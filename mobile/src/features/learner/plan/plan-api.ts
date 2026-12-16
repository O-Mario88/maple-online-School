/**
 * The learning plan from the Go API (/api/v1/learner/plan/) in the shape the approved My Plan design draws
 * (learner.learnerPlan), and the learner's plan back into the body the API saves.
 */
import type { Href } from 'expo-router';

import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

import type { Session } from './schedule';

type Api = components['schemas']['LearnerPlan'];
type Body = components['schemas']['LearnerPlanMine'];
export type Plan = MockData['learner']['learnerPlan'];
type Focus = Plan['focus'][number];
type SubjectRow = Plan['subjects'][number];

/** What the page knows besides the plan: the API's address, the learner's level and their records. */
export interface PlanContext {
  base: string;
  level: string;
  look: (subject: string) => { icon: IconName; tint: string };
  /** Topics covered in each subject, from the learner's progress. */
  coverage: Readonly<Record<string, { done: number; of: number }>>;
  /** Next steps from the learner's records, shown until they keep their own focus. */
  focus: readonly Focus[];
}

const FIRST_LESSON = 'First lesson';

/** A link inside Maple as text, its route params filled in and the rest as a query. */
export function hrefText(href: Href): string {
  if (typeof href === 'string') return href;
  const { pathname, params = {} } = href as { pathname: string; params?: Record<string, string | number> };
  const rest: string[] = [];
  let path = pathname;
  for (const [key, value] of Object.entries(params)) {
    const slot = `[${key}]`;
    if (path.includes(slot)) path = path.replace(slot, encodeURIComponent(String(value)));
    else rest.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return rest.length ? `${path}?${rest.join('&')}` : path;
}

function subjectOf(row: Api['subjects'][number], ctx: PlanContext): SubjectRow {
  const covered = ctx.coverage[row.name];
  const recorded = covered && covered.of > 0 ? covered.done / covered.of : 0;
  const next = row.next || (covered && covered.of > 0 ? `${covered.done} of ${covered.of} topics covered` : FIRST_LESSON);
  return { name: row.name, ...ctx.look(row.name), progress: Math.max(row.progress_before, recorded), next };
}

export function planFromApi(api: Api, ctx: PlanContext): Plan {
  const { plan, mine } = api;
  return {
    hero: plan.hero ? { uri: `${ctx.base}${plan.hero}` } : undefined,
    goal: mine.goal,
    goals: plan.goals,
    level: ctx.level,
    target: mine.target,
    targets: plan.targets,
    week: api.week,
    weeks: mine.weeks,
    lengths: plan.lengths,
    style: mine.style,
    styles: plan.styles,
    phases: plan.phases,
    goalNote: plan.goal_note,
    focus: mine.focus.length ? mine.focus.map((f) => ({ ...f, href: f.href as Href })) : [...ctx.focus],
    subjects: api.subjects.map((s) => subjectOf(s, ctx)),
    recommended: plan.recommended,
    schedule: plan.schedule,
    milestones: mine.milestones,
    sessions: mine.sessions as Session[],
    tips: plan.tips.map((t) => ({ ...t, href: t.href as Href })),
    picks: plan.picks,
    addable: plan.addable,
  };
}

/** What the learner has in their plan, as usePlan keeps it. */
export interface Kept {
  goal: string;
  target: string;
  weeks: number;
  style: string;
  focus: readonly Focus[];
  milestones: Plan['milestones'];
  sessions: readonly Session[];
  subjects: readonly SubjectRow[];
}

/** The body PUT /api/v1/learner/plan/mine/ saves: the subjects are only those the learner added. */
export function mineOf(k: Kept, addable: readonly string[]): Body {
  return {
    goal: k.goal,
    target: k.target,
    weeks: k.weeks,
    style: k.style,
    focus: k.focus.map((f) => ({ id: f.id, text: f.text, done: f.done, href: hrefText(f.href) })),
    milestones: k.milestones.map(({ id, title, week, done, progress }) => ({ id, title, week, done, progress })),
    sessions: k.sessions.map(({ day, start, end, subject, topic, kind }) => ({ day: day as Body['sessions'][number]['day'], start, end, subject, topic, kind })),
    subjects: k.subjects.map((s) => s.name).filter((name) => addable.includes(name)),
  };
}
