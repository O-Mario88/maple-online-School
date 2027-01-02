/**
 * A learner's progress and portfolio (docs/curriculum-cbc.md, 7c; specification §36, §50–52): the words, tones and
 * addresses for the Progress page. Four measures are kept apart and never added together: curriculum coverage,
 * learning activities, practice and competency achievement. Levels are Maple's formative words, never a score.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import { dueLabel } from '@/lib/format/dates';

export type LearnerProgress = components['schemas']['LearnerProgress'];
export type SubjectProgress = components['schemas']['LearnerSubjectProgress'];
export type SubjectProgressPage = components['schemas']['LearnerSubjectProgressPage'];
export type TopicProgress = SubjectProgressPage['topics'][number];
export type OutcomeProgress = TopicProgress['learning_outcomes'][number];
export type Measures = components['schemas']['ProgressMeasures'];
export type ProgressToDo = LearnerProgress['to_do'][number];
export type ProgressFeedback = LearnerProgress['feedback'][number];
export type Recommendation = LearnerProgress['recommendations'][number];
export type GenericSkill = LearnerProgress['skills'][number];
export type SkillLevels = components['schemas']['ProgressLevels'];
export type LearnerPortfolio = components['schemas']['LearnerPortfolio'];
export type PortfolioEntry = LearnerPortfolio['entries'][number];

type Badge = { label: string; tone: BadgeTone };

const LEVELS: Readonly<Record<string, Badge>> = {
  '': { label: 'Not yet assessed', tone: 'neutral' },
  further_practice: { label: 'Further practice recommended', tone: 'warning' },
  developing: { label: 'Developing', tone: 'info' },
  demonstrating: { label: 'Demonstrating competency', tone: 'good' },
};

/** An outcome's level as a teacher last assessed it; "" reads Not yet assessed. */
export function outcomeLevel(level: string): Badge {
  return LEVELS[level] ?? LEVELS[''];
}

export const REASON_LABELS: Readonly<Record<Recommendation['reason'], string>> = {
  study_set: 'Your teacher set this',
  further_practice: 'Your teacher recommends further practice',
  developing: 'Developing: keep practising',
  practice_gap: 'Your practice shows a gap',
  marked_below: 'Your last assignment on this lost marks',
  practice_developing: 'Your practice is part of the way there',
  go_further: 'You have shown this well: try harder work',
  move_on: 'Your work so far is shown well: start this next',
};

export type MeasureKey = keyof Measures;

export interface MeasureLine {
  key: MeasureKey;
  title: string;
  /** What the measure counts, said once so it is never read as another. */
  about: string;
  value: string;
  detail: string;
  /** Between 0 and 1, or null with nothing to count. */
  ratio: number | null;
}

const NONE = 'None yet';

const joined = (parts: readonly [number, string][]): string =>
  parts
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(' · ');

const ratio = (done: number, of: number): number | null => (of > 0 ? done / of : null);

/** The four measures as the page shows them, in their fixed order. */
export function measureLines(m: Measures): MeasureLine[] {
  const assessed = m.outcomes.demonstrating + m.outcomes.developing + m.outcomes.further_practice;
  const practiced = joined([
    [m.practice.secure, 'secure'],
    [m.practice.developing, 'developing'],
    [m.practice.gap, m.practice.gap === 1 ? 'gap' : 'gaps'],
  ]);
  const levels = joined([
    [m.outcomes.demonstrating, 'demonstrating competency'],
    [m.outcomes.developing, 'developing'],
    [m.outcomes.further_practice, 'with further practice recommended'],
  ]);
  return [
    {
      key: 'coverage',
      title: 'Curriculum Coverage',
      about: 'Resources and lessons on your topics you opened or attended',
      value: m.coverage.of > 0 ? `${m.coverage.done} of ${m.coverage.of}` : NONE,
      detail: m.coverage.of > 0 ? 'Opened or attended' : 'No resources or lessons on these topics yet',
      ratio: ratio(m.coverage.done, m.coverage.of),
    },
    {
      key: 'activities',
      title: 'Learning Activities',
      about: 'Activities of Integration, projects and practicals you handed in',
      value: m.activities.of > 0 ? `${m.activities.done} of ${m.activities.of}` : NONE,
      detail: m.activities.of > 0 ? 'Handed in' : 'No activities set yet',
      ratio: ratio(m.activities.done, m.activities.of),
    },
    {
      key: 'practice',
      title: 'Practice',
      about: 'Exercises you tried, read by your best checked try',
      value: m.practice.of > 0 ? `${m.practice.tried} of ${m.practice.of} tried` : NONE,
      detail: m.practice.of === 0 ? 'No exercises on these topics yet' : practiced || (m.practice.tried > 0 ? 'Check your written answers to see how it reads' : 'Not tried yet'),
      ratio: ratio(m.practice.tried, m.practice.of),
    },
    {
      key: 'outcomes',
      title: 'Competency Achievement',
      about: 'Learning outcomes by the level your teacher last assessed',
      value: m.outcomes.of > 0 ? `${assessed} of ${m.outcomes.of} assessed` : NONE,
      detail: m.outcomes.of === 0 ? 'No verified outcomes yet' : levels || 'Not yet assessed by a teacher',
      ratio: ratio(m.outcomes.demonstrating, m.outcomes.of),
    },
  ];
}

const ZERO: Measures = {
  coverage: { done: 0, of: 0 },
  activities: { done: 0, of: 0 },
  practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 },
  outcomes: { of: 0, demonstrating: 0, developing: 0, further_practice: 0 },
};

const add = <T extends Record<string, number>>(a: T, b: T): T =>
  Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])) as T;

const NONE_DUE = { of: 0, assessed: 0, demonstrating: 0, transfer_verified: 0 };

/** Two subjects' outcomes: the year's and those due by now are added apart. */
const addOutcomes = ({ due: a = NONE_DUE, ...year }: Measures['outcomes'], { due: b = NONE_DUE, ...more }: Measures['outcomes']): Measures['outcomes'] => ({
  ...add(year, more),
  due: add(a, b),
});

/** The measures across subjects: each added only to itself. */
export function sumMeasures(rows: readonly Measures[]): Measures {
  return rows.reduce<Measures>(
    (t, m) => ({
      coverage: add(t.coverage, m.coverage),
      activities: add(t.activities, m.activities),
      practice: add(t.practice, m.practice),
      outcomes: addOutcomes(t.outcomes, m.outcomes),
    }),
    ZERO,
  );
}

type SubjectHref = { pathname: '/learn/subjects/[key]'; params: { key: string } & Record<string, string> };

const WORK_TABS: Readonly<Record<string, { tab: string; param: string }>> = {
  integration: { tab: 'activities', param: 'activity' },
  practical: { tab: 'practicals', param: 'practical' },
  project: { tab: 'projects', param: 'project' },
  exercise: { tab: 'exercises', param: 'exercise' },
};

/** Where a piece of work opens: its subject, on its tab, with it open. */
export function workHref(kind: string, subjectKey: string, id: number): SubjectHref {
  const where = WORK_TABS[kind] ?? WORK_TABS.integration;
  return { pathname: '/learn/subjects/[key]', params: { key: subjectKey, tab: where.tab, [where.param]: String(id) } };
}

/** Where the work behind an outcome's level opens. An assignment has its own page, outside the subject. */
export function evidenceHref(kind: string, subjectKey: string, id: number) {
  if (kind === 'assignment') return { pathname: '/learn/assignments/[id]/feedback' as const, params: { id: String(id) } };
  return workHref(kind === 'activity_of_integration' ? 'integration' : kind, subjectKey, id);
}

/** A topic's workspace in its subject. */
export function topicHref(subjectKey: string, topic: number): SubjectHref {
  return { pathname: '/learn/subjects/[key]', params: { key: subjectKey, tab: 'topics', topic: String(topic) } };
}

export const KIND_LABELS: Readonly<Record<string, string>> = {
  integration: 'Activity of Integration',
  activity_of_integration: 'Activity of Integration',
  project: 'Project',
  practical: 'Practical',
  exercise: 'Exercise',
  assignment: 'Assignment',
};

export const KIND_ICONS = { integration: 'bulb', project: 'target', practical: 'flask', exercise: 'edit' } as const;

const ATTEMPT_BADGES: Readonly<Record<string, Badge>> = {
  in_progress: { label: 'In progress', tone: 'info' },
  submitted: { label: 'Handed in', tone: 'accent' },
  returned: { label: 'Returned for improvement', tone: 'warning' },
  assessed: { label: 'Assessed', tone: 'good' },
};

const READING_BADGES: Readonly<Record<string, Badge>> = {
  check: { label: 'Check your answers', tone: 'info' },
  secure: { label: 'Secure', tone: 'good' },
  developing: { label: 'Developing', tone: 'info' },
  gap: { label: 'Gap', tone: 'warning' },
};

/** Where a portfolio entry stands: an activity by its attempt, an exercise by its reading. */
export function entryBadge(e: Pick<PortfolioEntry, 'kind' | 'status'>): Badge {
  const table = e.kind === 'exercise' ? READING_BADGES : ATTEMPT_BADGES;
  return table[e.status] ?? { label: 'In progress', tone: 'info' };
}

/** How many of an assessment's criteria reached each level: evidence for a skill, never a score. */
export function skillLevelsLine(l: SkillLevels): string {
  const criteria = (n: number) => `${n} ${n === 1 ? 'criterion' : 'criteria'}`;
  const parts: string[] = [];
  if (l.demonstrating > 0) parts.push(`${criteria(l.demonstrating)} demonstrating competency`);
  if (l.developing > 0) parts.push(parts.length ? `${l.developing} developing` : `${criteria(l.developing)} developing`);
  if (l.further_practice > 0) parts.push(parts.length ? `${l.further_practice} with further practice recommended` : `${criteria(l.further_practice)} with further practice recommended`);
  return parts.join(' · ');
}

const TO_DO_STATES: Readonly<Record<ProgressToDo['state'], string>> = {
  returned: 'Returned for improvement',
  in_progress: 'In progress',
  not_started: 'Not started',
};

/** "Not started · Due Thu 10 Dec". */
export function toDoLine(t: Pick<ProgressToDo, 'state' | 'due_at'>, now: Date = new Date()): string {
  return [TO_DO_STATES[t.state], dueLabel(t.due_at, now)].filter(Boolean).join(' · ');
}

export const STAGE_LABELS: Readonly<Record<string, string>> = {
  assessment: 'Assessment',
  proposal: 'Proposal',
  milestone: 'Milestone',
  final: 'Final report',
};
