/**
 * The marked result and the follow-up of a learner's activity, from the Go API: the teacher's assessment on the
 * attempt and the follow-ups the teacher scheduled (GET /api/v1/learner/subjects/{key}/follow-ups/). Nothing is
 * worked out here that the teacher did not record: a score is the sum of the marks given, and there is none where
 * the work was marked by level alone.
 */
import { type ActivityFollowUp, type ActivityLevel, LEVEL_LABELS, type LearnerActivity } from '@/features/learner/subjects/activity';
import { shortDayMonth } from '@/lib/format/dates';

import { activityPageHref, type FollowUp, type PlanItem, type Results } from './activity-page';

export type ApiFollowUp = ActivityFollowUp;

/** Asked after marking where the teacher wrote no question of their own. */
const REFLECTION_PROMPT = 'What would you do differently next time?';
const RANK: Readonly<Record<ActivityLevel, number>> = { further_practice: 0, developing: 1, demonstrating: 2 };
const HANDED_IN: readonly ApiFollowUp['status'][] = ['completed', 'completed_late'];

/** The follow-ups that follow this activity's work, the oldest first as the API lists them. */
function following(api: LearnerActivity, followUps: readonly ApiFollowUp[]): ApiFollowUp[] {
  return followUps.filter((f) => f.source.id === api.activity.id);
}

function metaOf(f: ApiFollowUp, now: Date): string {
  const when = HANDED_IN.includes(f.status) && f.completed_at ? `handed in ${shortDayMonth(f.completed_at, now)}` : `due ${shortDayMonth(f.due_at, now)}`;
  return `New scenario · ${when}`;
}

type Row = Results['breakdown'][number];

function breakdownOf(api: LearnerActivity): Row[] {
  const given = new Map((api.attempt?.assessment?.criteria ?? []).map((r) => [r.criterion_id, r]));
  return api.activity.rubric.criteria.flatMap((c): Row[] => {
    const r = given.get(c.id);
    if (!r) return [];
    return [{ name: c.name, marks: c.max_marks === null ? null : (r.marks ?? null), max: c.max_marks, level: LEVEL_LABELS[r.level], note: r.comment || c.descriptors[r.level] }];
  });
}

/** The marks given out of the marks carried, or nothing where any criterion that carries marks was given none. */
function scoreOf(rows: readonly Row[]): { score: number; max: number } | null {
  const carrying = rows.filter((r) => r.max !== null);
  if (carrying.length === 0 || carrying.some((r) => r.marks === null)) return null;
  return { score: carrying.reduce((sum, r) => sum + (r.marks ?? 0), 0), max: carrying.reduce((sum, r) => sum + (r.max ?? 0), 0) };
}

/** What the Results & Feedback tab draws, once the teacher has assessed the work or returned it. */
export function resultsOf(api: LearnerActivity, followUps: readonly ApiFollowUp[], now: Date): Results | null {
  const { attempt } = api;
  const assessment = attempt?.assessment;
  if (!attempt || !assessment) return null;
  const breakdown = breakdownOf(api);
  const total = scoreOf(breakdown);
  const next = attempt.status === 'assessed' ? following(api, followUps).find((f) => f.status === 'open') : undefined;
  return {
    score: total?.score ?? null,
    max: total?.max ?? null,
    breakdown,
    review: null,
    feedback: assessment.feedback,
    reflectionPrompt: api.guidance?.steps.find((s) => s.key === 'reflect')?.prompt || REFLECTION_PROMPT,
    reflection: attempt.reflection,
    upNext: next ? { title: next.activity.title, meta: metaOf(next, now) } : null,
  };
}

/**
 * A follow-up task (an Activity of Integration or a practical) is in no list on the subject's page, so it opens at
 * the activity page's address: drawn there, or done there in the workspace that takes its kind.
 */
function taskHref(key: string, task: ApiFollowUp['activity']): string {
  return activityPageHref(key, task.id);
}

function itemOf(key: string, f: ApiFollowUp, next: boolean, now: Date): PlanItem {
  const missed = f.status === 'missed';
  return {
    id: f.id,
    icon: 'clipboardCheck',
    thumb: null,
    title: f.activity.title,
    meta: metaOf(f, now),
    note: '',
    state: HANDED_IN.includes(f.status) ? 'completed' : missed ? 'locked' : next ? 'next' : 'open',
    action: 'Open task',
    lockedText: missed ? `Closed on ${shortDayMonth(f.due_at, now)}` : '',
    href: missed ? '' : taskHref(key, f.activity),
  };
}

/**
 * The criterion the assessed work was weakest on, where one fell short of the top level: the lowest level, among
 * those the one with the most marks still to gain, and then the smallest share of the marks it carries.
 */
function weakest(api: LearnerActivity) {
  const criteria = new Map(api.activity.rubric.criteria.map((c) => [c.id, c]));
  type Scored = { criterion_id: number; marks?: number | null };
  const share = (r: Scored): number => {
    const max = criteria.get(r.criterion_id)?.max_marks;
    return max && r.marks != null ? r.marks / max : 1;
  };
  const lost = (r: Scored): number => {
    const max = criteria.get(r.criterion_id)?.max_marks;
    return max && r.marks != null ? max - r.marks : 0;
  };
  /** Whether a is weaker than b at the same level. */
  const weaker = (a: Scored, b: Scored): boolean => lost(a) > lost(b) || (lost(a) === lost(b) && share(a) < share(b));
  const short = (api.attempt?.assessment?.criteria ?? []).filter((r) => r.level !== 'demonstrating' && criteria.has(r.criterion_id));
  if (short.length === 0) return null;
  const least = short.reduce((low, r) => (RANK[r.level] < RANK[low.level] || (RANK[r.level] === RANK[low.level] && weaker(r, low)) ? r : low));
  const criterion = criteria.get(least.criterion_id);
  return criterion ? { criterion, level: least.level } : null;
}

/** Whether the independent check is still to do, handed in, or assessed. */
function checkOf(mine: readonly ApiFollowUp[]): string {
  if (mine.some((f) => f.result !== null)) return 'Assessed';
  return mine.some((f) => HANDED_IN.includes(f.status)) ? 'Handed in' : 'Pending';
}

/**
 * What the Follow-up tab draws: the tasks the teacher scheduled to follow this work. There is none until the work
 * is assessed and the teacher has set one. The focus names the criterion the assessed work was weakest on; the
 * teacher's own guidance, the extra resources and the skill's standing have no source yet and are left empty.
 */
export function followUpOf(key: string, api: LearnerActivity, followUps: readonly ApiFollowUp[], now: Date): FollowUp | null {
  if (api.attempt?.status !== 'assessed') return null;
  const mine = following(api, followUps);
  if (mine.length === 0) return null;
  const firstOpen = mine.find((f) => f.status === 'open');
  const weak = weakest(api);
  return {
    focus: weak ? `Work on: ${weak.criterion.name}.` : '',
    items: mine.map((f) => itemOf(key, f, f === firstOpen, now)),
    extras: [],
    independentCheck: checkOf(mine),
    skill: null,
    guidance: '',
  };
}
