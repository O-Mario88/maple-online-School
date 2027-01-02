/**
 * The learner's Skill Tree on the mastery API (GET /api/v1/learner/mastery/), in the shape the designed tree draws
 * (lib/progress): for each subject with skills, the first of its drawn topics is the root and the other four are the
 * branches with their own skills as key skills; the branches lead down to feedback on the learner's progress with what to do next.
 */
import { iconArt } from '@/components/picture';
import type { SubjectProgressPage } from '@/lib/curriculum/progress';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { Progress } from '@/features/learner/progress/useProgress';
import { schoolDay } from '@/lib/format/dates';
import { subjectArt } from '@/lib/library/hub-from-api';
import type { ActivityDay, MasteryIntelligence, SkillMasteryNode, TopicHeatmapCell } from '@/lib/mastery/mastery';
import { bandOf, type CbcLevel, type Feedback, LEVEL_BAND, type Leaf, type Recommendation, type SkillTree, type Topic } from '@/lib/progress';

/** The design's tree has room for a root and four branches. */
const DRAWN = 5;

export interface TreeSubject {
  key: string;
  name: string;
  short: string;
  done: number;
  total: number;
  tree: SkillTree;
  feedback: Feedback;
}

/** A topic's learning outcomes by topic id, each with the CBC level last recorded ("" until assessed). */
export type TopicOutcomes = Readonly<Record<string, readonly { id: number; description: string; level: string }[]>>;

const LEVELS: readonly string[] = ['demonstrating', 'developing', 'further_practice'] satisfies CbcLevel[];
const isLevel = (level: string): level is CbcLevel => LEVELS.includes(level);

/** Every topic's learning outcomes from the subjects' progress pages loaded so far. */
export function topicOutcomes(pages: readonly (SubjectProgressPage | undefined)[]): TopicOutcomes {
  return Object.fromEntries(
    pages.flatMap((page) => page?.topics.map((t) => [String(t.id), t.learning_outcomes.map((o) => ({ id: o.id, description: o.description, level: o.level }))]) ?? []),
  );
}

function leafOf(s: SkillMasteryNode): Leaf {
  return { id: s.skill_id, name: s.title, percent: s.display_mastery_pct };
}

function outcomeLeaf(o: { id: number; description: string; level: string }): Leaf {
  return { id: `outcome-${o.id}`, name: o.description, percent: null, ...(isLevel(o.level) ? { level: o.level } : {}) };
}

/** A topic's skills mastered and in all: its outcomes at Demonstrating where it has outcomes, else its mastery skills. */
function counts(t: TopicHeatmapCell, outcomes: TopicOutcomes): { done: number; total: number } {
  const own = outcomes[t.topic_id] ?? [];
  if (!own.length) return { done: t.mastered_skills, total: t.total_skills };
  return { done: own.filter((o) => o.level === 'demonstrating').length, total: own.length };
}

/**
 * The percentage a topic shows. Edwin, 17 Dec 2026: every node shows its percentage. So a topic with marked work but too
 * little published for a score, or none of it at the standard yet, shows what the work was given: 15 out of 20 never
 * reads as 0%. A topic with nothing marked shows "–".
 */
const percentOf = (t: TopicHeatmapCell | undefined): number | null => t?.weighted_mastery_score || (t?.score_so_far ?? t?.weighted_mastery_score ?? null);

/** The tree's node for a topic. The curriculum records no order between a class's topics, so none locks another. */
function nodeOf(t: TopicHeatmapCell, outcomes: TopicOutcomes) {
  return { id: t.topic_id, name: t.topic_name, ...counts(t, outcomes), percent: percentOf(t), prereq: [] as string[] };
}

function branchOf(t: TopicHeatmapCell, skills: readonly SkillMasteryNode[], outcomes: TopicOutcomes): Topic {
  const own = outcomes[t.topic_id] ?? [];
  return {
    ...nodeOf(t, outcomes),
    // Its key skills are its learning outcomes where it has any; else its own skills, leaving out one that only
    // repeats the topic's name.
    leaves: own.length ? own.map(outcomeLeaf) : skills.filter((s) => s.topic_id === t.topic_id && s.title !== t.topic_name).map(leafOf),
  };
}

/**
 * The topics the tree has room for, in the syllabus's order: those with a next step, then those with marked work, the
 * latest first, then the first topics of the syllabus. So what a learner has shown is never left off their tree.
 */
function drawnOf(topics: readonly TopicHeatmapCell[], next: readonly string[]): TopicHeatmapCell[] {
  const marked = topics.filter((t) => percentOf(t) !== null).reverse();
  const wanted = [...topics.filter((t) => next.includes(t.topic_id)), ...marked, ...topics].map((t) => t.topic_id);
  const drawn = new Set([...new Set(wanted)].slice(0, DRAWN));
  return topics.filter((t) => drawn.has(t.topic_id));
}

function treeOf(topics: readonly TopicHeatmapCell[], skills: readonly SkillMasteryNode[], outcomes: TopicOutcomes): SkillTree {
  const branches = topics.slice(1).map((t) => branchOf(t, skills, outcomes));
  const { prereq: _none, ...root } = nodeOf(topics[0], outcomes);
  return { root, topics: branches };
}

/** The card shows at most three things to do next. */
const NEXT_STEPS = 3;
/**
 * Feedback on the learner's progress in a subject: what they have shown in marked work (one good piece of work is not
 * yet mastery, so it is not called that), the topic going best, and what to do next: the learner's one list of next
 * steps, as their plan and Progress show it, each on the outcome or topic it is about.
 */
function feedbackOf(
  api: MasteryIntelligence,
  name: string,
  topics: readonly TopicHeatmapCell[],
  outcomes: TopicOutcomes,
  done: number,
  total: number,
  learner?: string,
): Feedback {
  const inSubject = new Set(topics.map((t) => t.topic_id));
  const recommendations: Recommendation[] = [...(api.recommendations ?? [])]
    .filter((r) => inSubject.has(r.topic_id))
    .sort((a, b) => a.priority - b.priority)
    .slice(0, NEXT_STEPS)
    .map((r) => {
      const outcome = (outcomes[r.topic_id] ?? []).find((o) => o.id === r.outcome_id);
      return {
        id: outcome ? `outcome-${outcome.id}` : `topic-${r.topic_id}`,
        text: r.title ?? r.steps[r.steps.length - 1] ?? `Practise ${r.topic_name}`,
        detail: `${r.topic_name} · about ${r.estimated_minutes} min`,
        state: outcome && isLevel(outcome.level) ? LEVEL_BAND[outcome.level] : bandOf(percentOf(topics.find((t) => t.topic_id === r.topic_id))),
        pick: outcome ? { id: `outcome-${outcome.id}`, topic: r.topic_id } : { id: r.topic_id },
      };
    });
  const ratio = (t: TopicHeatmapCell) => {
    const c = counts(t, outcomes);
    return c.done > 0 && c.total > 0 ? c.done / c.total : 0;
  };
  const best = [...topics].sort((a, b) => ratio(b) - ratio(a))[0];
  const parts = [`${learner ? `${learner} has` : "You've"} shown ${done} of ${total} key skills in ${name} in marked work.`];
  if (best && ratio(best) >= 0.5) parts.push(`${best.topic_name} is going well.`);
  const next = recommendations[0]?.pick;
  const focus = next && topics.find((t) => t.topic_id === (next.topic ?? next.id))?.topic_name;
  if (focus) parts.push(`Focus next on ${focus}.`);
  else if (done === 0) parts.push(`Start with ${topics[0].topic_name}: ${learner ? `${learner}'s` : 'your'} first marked work will show here.`);
  else parts.push('Keep practising to keep these skills strong.');
  return { summary: parts.join(' '), recommendations };
}

/** The subjects the design's tabs lead with; the rest follow in the API's order. */
const LEAD = ['Mathematics', 'English'];
const leadRank = (name: string) => (LEAD.includes(name) ? LEAD.indexOf(name) : LEAD.length);

/**
 * The subjects the tree's tabs list, each with its tree; a subject needs two topics for a tree. With the learner's name
 * the feedback speaks of them, for their teacher or parent; without it, to the learner.
 */
export function skillTreeSubjects(api: MasteryIntelligence, outcomes: TopicOutcomes = {}, learner?: string): TreeSubject[] {
  const ordered = [...api.subject_matrix].sort((a, b) => leadRank(a.subject_name) - leadRank(b.subject_name));
  return ordered.flatMap((s) => {
    const topics = api.topics.filter((t) => t.subject_key === s.subject_key);
    if (s.total_skills === 0 || topics.length < 2) return [];
    const skills = api.skills.filter((k) => k.subject_key === s.subject_key);
    const all = topics.map((t) => counts(t, outcomes));
    const done = all.reduce((n, c) => n + c.done, 0);
    const total = all.reduce((n, c) => n + c.total, 0);
    const feedback = feedbackOf(api, s.subject_name, topics, outcomes, done, total, learner);
    const next = feedback.recommendations.map((r) => r.pick.topic ?? r.pick.id);
    return [
      {
        key: s.subject_key,
        name: s.subject_name,
        short: s.subject_name,
        done,
        total,
        tree: treeOf(drawnOf(topics, next), skills, outcomes),
        feedback,
      },
    ];
  });
}

/** The design's bar colours by subject; other subjects take the design's blue. */
const SUBJECT_COLOR: Readonly<Record<string, string>> = {
  English: Maple.successText,
  'Social Studies': Palette.orange500b,
  Geography: Palette.orange500b,
  History: Palette.orange500b,
  'Exam Skills': Maple.error,
  'Life Skills': Maple.warning,
};

/** The kinds of learning time the activity chart stacks, in the design's order and colours. */
export const ACTIVITY_CATEGORIES = [
  { label: 'Video Lessons', color: Maple.blue },
  { label: 'Practice Questions', color: Maple.blue },
  { label: 'Assignments', color: Maple.successText },
  { label: 'Live Classes', color: Palette.orange500b },
  { label: 'Reading', color: Maple.warning },
] as const;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const NO_TIME = DAYS.map(() => ACTIVITY_CATEGORIES.map(() => 0));
const MINUTES_PER_HOUR = 60;

/** Monday 0 … Sunday 6, for a local date. */
const weekday = (d: Date) => (d.getDay() + 6) % 7;
const localDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const hours = (d: ActivityDay) =>
  [d.video_minutes, d.practice_minutes, d.assignment_minutes, d.live_minutes, d.reading_minutes].map((m) => m / MINUTES_PER_HOUR);
const addRows = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v + b[i]);

/** The chart's bars: this week's hours Monday to Sunday, and this month's average hours for each weekday so far. */
export function activityChart(days: readonly ActivityDay[], now: Date): { week: number[][]; month: number[][] } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekday(today));
  const week = DAYS.map(() => ACTIVITY_CATEGORIES.map(() => 0));
  const monthSum = DAYS.map(() => ACTIVITY_CATEGORIES.map(() => 0));
  for (const d of days) {
    const date = localDate(d.date);
    if (date > today) continue;
    if (date >= monday) week[weekday(date)] = addRows(week[weekday(date)], hours(d));
    if (date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear()) {
      monthSum[weekday(date)] = addRows(monthSum[weekday(date)], hours(d));
    }
  }
  // How many of each weekday this month has had so far, today included.
  const seen = DAYS.map(() => 0);
  for (let n = 1; n <= today.getDate(); n += 1) seen[weekday(new Date(today.getFullYear(), today.getMonth(), n))] += 1;
  const month = monthSum.map((row, i) => row.map((v) => (seen[i] ? v / seen[i] : 0)));
  return { week, month };
}

const sameMonth = (iso: string, now: Date) => schoolDay(iso).slice(0, 7) === schoolDay(now).slice(0, 7);

/** Points the share of skills mastered rose this month: skills mastered on this month's evidence over all skills. */
function monthGain(api: MasteryIntelligence, now: Date): number {
  const total = api.subject_matrix.reduce((n, s) => n + s.total_skills, 0);
  const fresh = api.skills.filter((k) => k.status === 'mastered' && k.latest_evidence_date && sameMonth(k.latest_evidence_date, now)).length;
  return total === 0 ? 0 : Math.round((fresh / total) * 100);
}

/** Everything the Skill Tree workspace draws, from the mastery API and the learner's curriculum. */
export function skillTreeProgress(
  api: MasteryIntelligence,
  opts: { curriculum: string | null; now: Date; activity?: readonly ActivityDay[]; outcomes?: TopicOutcomes; learner?: string },
): Progress {
  const chart = opts.activity ? activityChart(opts.activity, opts.now) : { week: NO_TIME, month: NO_TIME };
  const subjects = skillTreeSubjects(api, opts.outcomes, opts.learner).map((s) => ({ ...s, color: SUBJECT_COLOR[s.name] ?? Maple.blue, icon: subjectArt(s.name) }));
  return {
    learner: opts.learner ?? '',
    termMastered: subjects.reduce((n, s) => n + s.done, 0),
    monthGain: monthGain(api, opts.now),
    curricula: opts.curriculum ? [opts.curriculum] : [],
    subjects,
    activity: { categories: ACTIVITY_CATEGORIES, days: DAYS, ...chart },
    goals: [],
    achievements: [],
    history: [],
    trophy: iconArt('trophy', 'amber'),
    milestoneIcon: iconArt('flag', 'blue'),
  };
}
