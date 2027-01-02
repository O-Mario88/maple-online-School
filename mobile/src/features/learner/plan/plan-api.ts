/**
 * The learning plan from the Go API (/api/v1/learner/plan/) in the shape the approved My Plan design draws
 * (learner.learnerPlan), and the learner's plan back into the body the API saves.
 */
import type { Href } from 'expo-router';

import type { components } from '@/lib/api/schema';
import { shortDayMonth } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

import type { Session } from './schedule';

type Api = components['schemas']['LearnerPlan'];
type Study = components['schemas']['StudyPlan'];
type StudyItem = components['schemas']['StudyPlanItem'];
type Body = components['schemas']['LearnerPlanMine'];
type Design = MockData['learner']['learnerPlan'];
/** A subject in the plan. `evidence` is what its level is judged on, null with nothing marked; the sample has none. */
type SubjectRow = Design['subjects'][number] & { evidence?: number | null };
export type Plan = Omit<Design, 'subjects'> & { subjects: SubjectRow[] };
type Focus = Plan['focus'][number];
type Tip = Plan['tips'][number];
export type Tag = NonNullable<Tip['tag']>;

/** What the page knows besides the plan: the API's address, the learner's level and their records. */
export interface PlanContext {
  base: string;
  level: string;
  look: (subject: string) => { icon: IconName; tint: string };
  /** Topics covered in each subject, from the learner's progress. */
  coverage: Readonly<Record<string, { done: number; of: number }>>;
  /** The share of a subject's assessed learning outcomes they have shown, for one with outcomes assessed. */
  shown?: Readonly<Record<string, number>>;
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
  const progress = Math.max(row.progress_before, recorded);
  const evidence = row.progress_before > 0 ? progress : (row.average ?? ctx.shown?.[row.name] ?? null);
  return { name: row.name, ...ctx.look(row.name), progress, evidence, next };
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
    // What to do next comes only from the learner's own list (withStudy).
    tips: [],
    notAssessed: [],
    picks: plan.picks,
    addable: plan.addable,
  };
}

const FOCUS_MAX = 20;
const FOCUS_TEXT_MAX = 200;
const TEACHER_TASK = 'rec-';
const LESSON_KINDS: readonly string[] = ['video', 'live_session', 'lesson', 'recording'];

function studyTitle(it: StudyItem): string {
  const { title, pages } = it.resource;
  if (!pages) return title;
  return `${title}, ${/^\d+$/.test(pages) ? 'page' : 'pages'} ${pages}`;
}

/** Why the study is set; where its resource no longer opens for the learner, what to do instead. */
function studyWhy(it: StudyItem): string {
  if (it.resource.available !== false) return it.why;
  const instead = it.fallback ? `Instead: ${it.fallback}` : `Ask ${it.teachers[0]?.name ?? 'your teacher'} what to use instead.`;
  return `This isn’t open to you now. ${instead}`;
}

/** Who the step is from or what it is for, where that isn't plain from its words. */
function tagOf(it: StudyItem): Tag | undefined {
  if (it.source === 'teacher') return 'From your teacher';
  if (it.purpose === 'retention') return 'Still know it?';
  return it.purpose === 'challenge' ? 'Ready for more' : undefined;
}

function actionOf(it: StudyItem): Tip['action'] {
  if (LESSON_KINDS.includes(it.resource.kind)) return 'lesson';
  if (it.resource.kind === 'topic') return 'topic';
  return it.purpose === 'consolidation' ? 'review' : 'practice';
}

function studyTip(it: StudyItem): Tip {
  const when = `About ${it.effort_minutes} min${it.due_on ? `, due ${shortDayMonth(it.due_on)}` : ''}.`;
  return { id: it.id, tag: tagOf(it), title: studyTitle(it), sub: `${studyWhy(it)} ${when}`, subject: it.subject, action: actionOf(it), href: (it.resource.link || '/learn/plan') as Href };
}

/**
 * The learner's one list of next steps (/api/v1/learner/study-recommendations/) in their plan: what teachers set and
 * what their own marked work suggests, in Maple's order, is What to Do Next, and required work always joins the
 * week's focus, even over a focus the learner saved, keeping their tick. A withdrawn task leaves the focus;
 * the learner's own items stay as they are.
 */
export function withStudy(plan: Plan, study: Study | undefined): Plan {
  if (!study) return plan;
  const ranked = [study.next_action, ...study.alternatives, ...study.week].filter((it): it is StudyItem => it != null);
  const byId = new Map<string, StudyItem>();
  for (const it of ranked) if (!byId.has(it.id)) byId.set(it.id, it);
  const items = [...byId.values()];
  const kept = plan.focus.filter((f) => !f.id.startsWith(TEACHER_TASK) || byId.has(f.id));
  const refreshed = kept.map((f) => {
    const it = byId.get(f.id);
    return it ? { ...f, text: `${it.subject} · ${studyTitle(it)}`.slice(0, FOCUS_TEXT_MAX), href: (it.resource.link || '/learn/plan') as Href } : f;
  });
  const missing = items
    .filter((it) => it.required && !kept.some((f) => f.id === it.id))
    .map((it) => ({ id: it.id, text: `${it.subject} · ${studyTitle(it)}`.slice(0, FOCUS_TEXT_MAX), done: false, href: (it.resource.link || '/learn/plan') as Href }));
  return { ...plan, tips: items.map(studyTip), notAssessed: study.not_assessed, focus: [...missing, ...refreshed].slice(0, FOCUS_MAX) };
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
