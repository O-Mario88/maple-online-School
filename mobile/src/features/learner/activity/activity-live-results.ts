/**
 * The marked result and the follow-up of a learner's activity, from the Go API: the teacher's assessment on the
 * attempt and the follow-ups the teacher scheduled (GET /api/v1/learner/subjects/{key}/follow-ups/). Nothing is
 * worked out here that the teacher did not record: a score is the sum of the marks given, and there is none where
 * the work was marked by level alone.
 */
import { type ActivityFollowUp, type ActivityLevel, LEVEL_LABELS, type LearnerActivity } from '@/features/learner/subjects/activity';
import { shortDayMonth } from '@/lib/format/dates';

import { planItemsOf, withNext } from './activity-live-plan';
import { activityPageHref, type FollowUp, type PlanItem, type Results } from './activity-page';

export type ApiFollowUp = ActivityFollowUp;

/** Asked after marking where the teacher wrote no question of their own. */
const REFLECTION_PROMPT = 'What would you do differently next time?';
const RANK: Readonly<Record<ActivityLevel, number>> = { further_practice: 0, developing: 1, demonstrating: 2 };
const HANDED_IN: readonly ApiFollowUp['status'][] = ['completed', 'completed_late'];

/** The follow-ups of this activity's work that have opened, the oldest first as the API lists them. */
function following(api: LearnerActivity, followUps: readonly ApiFollowUp[]): ApiFollowUp[] {
  return followUps.filter((f) => f.source.id === api.activity.id && f.status !== 'scheduled');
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
export function resultsOf(api: LearnerActivity, followUp: FollowUp | null): Results | null {
  const { attempt } = api;
  const assessment = attempt?.assessment;
  if (!attempt || !assessment) return null;
  const breakdown = breakdownOf(api);
  const total = scoreOf(breakdown);
  const next = followUp?.items.find((item) => item.state === 'next');
  return {
    score: total?.score ?? null,
    max: total?.max ?? null,
    breakdown,
    review: null,
    feedback: assessment.feedback,
    reflectionPrompt: api.guidance?.after_marking || api.guidance?.steps.find((s) => s.key === 'reflect' && s.availability !== 'always')?.prompt || REFLECTION_PROMPT,
    reflection: attempt.reflection,
    upNext: next ? { title: next.title, meta: next.meta } : null,
  };
}

/**
 * A follow-up task (an Activity of Integration or a practical) is in no list on the subject's page, so it opens at
 * the activity page's address: drawn there, or done there in the workspace that takes its kind.
 */
function taskHref(key: string, task: ApiFollowUp['activity']): string {
  return activityPageHref(key, task.id);
}

function itemOf(key: string, f: ApiFollowUp, now: Date): PlanItem {
  const missed = f.status === 'missed';
  return {
    id: f.id,
    icon: 'clipboardCheck',
    thumb: null,
    title: f.activity.title,
    meta: metaOf(f, now),
    note: '',
    state: HANDED_IN.includes(f.status) ? 'completed' : missed ? 'locked' : 'open',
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
 * What the Follow-up tab draws: the plan the teacher scheduled and the tasks that follow this work. There is none
 * until the work is assessed and the teacher has set something. The focus names the criterion the assessed work was
 * weakest on; the guidance is what the teacher wrote to the learner with the plan. A plan does not say which of its
 * resources are extra, so none is drawn as optional help.
 */
export function followUpOf(key: string, api: LearnerActivity, followUps: readonly ApiFollowUp[], now: Date): FollowUp | null {
  if (api.attempt?.status !== 'assessed') return null;
  const plan = api.follow_up_plan;
  const mine = following(api, followUps);
  const planned = planItemsOf(key, plan, now);
  const items = [...planned.filter((i) => i.state !== 'locked'), ...mine.map((f) => itemOf(key, f, now)), ...planned.filter((i) => i.state === 'locked')];
  if (items.length === 0) return null;
  const weak = weakest(api);
  return {
    focus: weak ? `Work on: ${weak.criterion.name}.` : '',
    items: withNext(items),
    extras: [],
    independentCheck: checkOf(mine),
    skill: plan?.skill ? { name: plan.skill.name, level: LEVEL_LABELS[plan.skill.level] } : null,
    guidance: plan?.message ?? '',
  };
}
