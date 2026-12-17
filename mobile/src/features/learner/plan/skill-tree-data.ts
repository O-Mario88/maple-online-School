/**
 * The learner's Skill Tree on the mastery API (GET /api/v1/learner/mastery/), in the shape the designed tree draws
 * (lib/progress): for each subject with skills, its first topic is the root, the next ones (up to the design's four)
 * are the branches with their own skills as key skills, and the last is the capstone the branches lead to.
 */
import { iconArt } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { Progress } from '@/features/learner/progress/useProgress';
import { subjectArt } from '@/lib/library/hub-from-api';
import type { ActivityDay, MasteryIntelligence, SkillMasteryNode, TopicHeatmapCell } from '@/lib/mastery/mastery';
import type { Leaf, SkillTree, Topic } from '@/lib/progress';

/** The design's tree has room for four branches between its root and its capstone. */
const BRANCHES = 4;

/** A topic no one has assessed yet is in progress, not in need of review, so it reads as full accuracy. */
const UNASSESSED_ACCURACY = 100;

export interface TreeSubject {
  key: string;
  name: string;
  short: string;
  done: number;
  total: number;
  tree: SkillTree;
}

function leafOf(s: SkillMasteryNode): Leaf {
  return {
    id: s.skill_id,
    name: s.title,
    mastered: s.status === 'mastered',
    started: s.status !== 'not_yet_assessed',
    ...(s.display_mastery_pct == null ? {} : { accuracy: s.display_mastery_pct }),
  };
}

function branchOf(t: TopicHeatmapCell, root: string, skills: readonly SkillMasteryNode[]): Topic {
  return {
    id: t.topic_id,
    name: t.topic_name,
    done: t.mastered_skills,
    total: t.total_skills,
    accuracy: t.weighted_mastery_score ?? UNASSESSED_ACCURACY,
    prereq: [root],
    // A topic's one skill that only repeats its name adds nothing under it.
    leaves: skills.filter((s) => s.topic_id === t.topic_id && s.title !== t.topic_name).map(leafOf),
  };
}

function treeOf(topics: readonly TopicHeatmapCell[], skills: readonly SkillMasteryNode[]): SkillTree {
  const first = topics[0];
  const last = topics[topics.length - 1];
  const branches = topics
    .slice(1, -1)
    .slice(0, BRANCHES)
    .map((t) => branchOf(t, first.topic_id, skills));
  return {
    root: { id: first.topic_id, name: first.topic_name, done: first.mastered_skills, total: first.total_skills },
    topics: branches,
    capstone: {
      id: last.topic_id,
      name: last.topic_name,
      done: last.mastered_skills,
      total: last.total_skills,
      prereq: branches.length ? branches.map((b) => b.id) : [first.topic_id],
    },
  };
}

/** The subjects the design's tabs lead with; the rest follow in the API's order. */
const LEAD = ['Mathematics', 'English'];
const leadRank = (name: string) => (LEAD.includes(name) ? LEAD.indexOf(name) : LEAD.length);

/** The subjects the tree's tabs list, each with its tree; a subject needs two topics for a tree. */
export function skillTreeSubjects(api: MasteryIntelligence): TreeSubject[] {
  const ordered = [...api.subject_matrix].sort((a, b) => leadRank(a.subject_name) - leadRank(b.subject_name));
  return ordered.flatMap((s) => {
    const topics = api.topics.filter((t) => t.subject_key === s.subject_key);
    if (s.total_skills === 0 || topics.length < 2) return [];
    const skills = api.skills.filter((k) => k.subject_key === s.subject_key);
    return [{ key: s.subject_key, name: s.subject_name, short: s.subject_name, done: s.mastered_skills, total: s.total_skills, tree: treeOf(topics, skills) }];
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

const sameMonth = (iso: string, now: Date) => iso.slice(0, 7) === now.toISOString().slice(0, 7);

/** Points the share of skills mastered rose this month: skills mastered on this month's evidence over all skills. */
function monthGain(api: MasteryIntelligence, now: Date): number {
  const total = api.subject_matrix.reduce((n, s) => n + s.total_skills, 0);
  const fresh = api.skills.filter((k) => k.status === 'mastered' && k.latest_evidence_date && sameMonth(k.latest_evidence_date, now)).length;
  return total === 0 ? 0 : Math.round((fresh / total) * 100);
}

/** Everything the Skill Tree workspace draws, from the mastery API and the learner's curriculum. */
export function skillTreeProgress(
  api: MasteryIntelligence,
  opts: { curriculum: string | null; now: Date; activity?: readonly ActivityDay[] },
): Progress {
  const chart = opts.activity ? activityChart(opts.activity, opts.now) : { week: NO_TIME, month: NO_TIME };
  const subjects = skillTreeSubjects(api).map((s) => ({ ...s, color: SUBJECT_COLOR[s.name] ?? Maple.blue, icon: subjectArt(s.name) }));
  return {
    learner: '',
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
