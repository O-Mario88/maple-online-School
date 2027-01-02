/**
 * Pure domain types, format templates, rubric generator, and payload builder
 * for the Teacher Assignment & Rubric Builder (/teach/assignments/new).
 */
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { type Guidance, guidanceOf, NO_STEPS, type StepsChoice } from './learning-steps';

export type AssessmentFormatKey =
  | 'homework'
  | 'quiz'
  | 'project'
  | 'essay'
  | 'presentation'
  | 'practical'
  | 'discussion'
  | 'viva';

export interface AssessmentFormatOption {
  readonly key: AssessmentFormatKey;
  readonly title: string;
  readonly subtitle: string;
  readonly icon: IconName;
  readonly tint: string;
  readonly bg: string;
}

export interface RubricRow {
  readonly id: string;
  readonly criteria: string;
  readonly description: string;
  readonly weight: number;
  readonly levels: 3 | 4 | 5;
  /** The learning outcome a mark on this line speaks for; without one the line only gives marks. */
  readonly outcome_id?: number;
}

export interface AssignmentAttachment {
  readonly name: string;
  readonly meta: string;
  /** The library item it is, or the web address of a link. */
  readonly item?: string;
  readonly url?: string;
}

/** Two files can share a title, so an attachment is told apart by what it opens. */
export const attachmentKey = (a: AssignmentAttachment): string => a.item ?? a.url ?? a.name;

/** A class the teacher can set work for. A space and a school class can share an id, so `kind` is part of which it is. */
export interface AssignableClass {
  readonly kind: 'space' | 'school_class';
  readonly id: number;
  readonly title: string;
  /** Its term, or a school class's level and school. */
  readonly detail: string;
  /** The learners work set for it reaches. */
  readonly learnerIds: readonly number[];
}

export const classKey = (c: AssignableClass): string => `${c.kind}-${c.id}`;

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const studentsLabel = (n: number): string => counted(n, 'student', 'students');
export const classesLabel = (n: number): string => counted(n, 'class', 'classes');

export const classLine = (c: AssignableClass): string => [c.detail, studentsLabel(c.learnerIds.length)].filter(Boolean).join(' • ');

/** How many learners the classes hold together: someone in two of them is one learner. */
export function learnersReached(classes: readonly AssignableClass[]): number {
  return new Set(classes.flatMap((c) => c.learnerIds)).size;
}

const STARTING_CLASSES = 2;

/** The classes ticked when the builder opens: the first two with someone in them. */
export function startingChoice(classes: readonly AssignableClass[]): AssignableClass[] {
  return classes.filter((c) => c.learnerIds.length > 0).slice(0, STARTING_CLASSES);
}

/** The classes work was set for, by the keys the form ticks them with. */
export const savedClassKeys = (config: Partial<AssignmentBuilderConfig>): Record<string, boolean> =>
  Object.fromEntries([...(config.class_ids ?? []).map((id) => `space-${id}`), ...(config.school_class_ids ?? []).map((id) => `school_class-${id}`)].map((key) => [key, true]));

/** Work a teacher opened to change, as it was saved. */
export interface SavedWork {
  readonly id: number;
  readonly standing: 'draft' | 'set' | 'withdrawn';
  readonly type: AssessmentType;
  readonly dueAt: string | null;
  readonly config: Partial<AssignmentBuilderConfig>;
  /** The answer the teacher would give; left out when they wrote none. */
  readonly modelAnswer?: string;
  /** The minutes a learner has once they start; null for no limit. */
  readonly timeLimit?: number | null;
  /** Whether learners' wording is compared for the teacher. */
  readonly originality?: boolean;
  /** Whether learners review each other's work once it is due. */
  readonly peerReview?: boolean;
}

/** The curriculum chosen, or the saved one word for word while the choice is still the same. */
export function curriculumToSend(chosen: CurriculumAlignmentRef | undefined, saved: CurriculumAlignmentRef | undefined, picked: { level: number | null; subject: number | null; topic: number | null; outcomes: readonly number[] }): CurriculumAlignmentRef | undefined {
  if (!saved) return chosen;
  const same =
    picked.level === saved.class_level_id &&
    picked.subject === saved.subject_id &&
    picked.topic === (saved.topic_id ?? null) &&
    picked.outcomes.length === saved.outcome_ids.length &&
    picked.outcomes.every((id) => saved.outcome_ids.includes(id));
  return same ? saved : chosen;
}

export const publishedLine = (title: string, learners: number, classes: number): string =>
  `Published “${title}” to ${studentsLabel(learners)} in ${classesLabel(classes)}.`;

export interface CurriculumAlignmentRef {
  readonly country: string;
  readonly class_level_id: number;
  readonly class_level_name: string;
  readonly subject_id: number;
  readonly subject_name: string;
  readonly topic_id: number | null;
  readonly topic_name: string | null;
  readonly outcome_ids: readonly number[];
  readonly outcome_count: number;
}

export interface RecentAssignmentItem {
  /** Set work its teacher took back. It can be set again. */
  readonly isWithdrawn?: boolean;
  /** A past paper, set on a form of its own. */
  readonly isPaper?: boolean;
  /** The kind of work the server has it as, and how it was built. */
  readonly type?: string;
  readonly config?: Partial<AssignmentBuilderConfig>;
  readonly modelAnswer?: string;
  readonly timeLimit?: number | null;
  /** Whether learners' wording is compared for the teacher. */
  readonly originality?: boolean;
  /** Whether learners review each other's work once it is due. */
  readonly peerReview?: boolean;
  readonly id: number;
  readonly title: string;
  readonly instructions: string;
  readonly maxScore: number;
  readonly isPublished: boolean;
  readonly dueAt: string | null;
  readonly format: AssessmentFormatKey;
  readonly requireViva: boolean;
  readonly rubricCount: number;
  readonly curriculum?: CurriculumAlignmentRef;
}

export interface AssignmentBuilderConfig {
  readonly format: AssessmentFormatKey;
  readonly require_viva: boolean;
  readonly allow_late: boolean;
  readonly allow_resubmit: boolean;
  /** The teacher's class spaces the work is set for. */
  readonly class_ids: readonly number[];
  /** The teacher's school classes the work is set for. */
  readonly school_class_ids: readonly number[];
  readonly attachments: readonly AssignmentAttachment[];
  readonly rubric: readonly RubricRow[];
  readonly curriculum?: CurriculumAlignmentRef;
  /** The learning steps; left out when the work asks for none. */
  readonly guidance?: Guidance;
}

export function curriculumAlignmentLabel(c?: CurriculumAlignmentRef | null): string | null {
  if (!c || !c.class_level_name || !c.subject_name) return null;
  const parts = [c.class_level_name, c.subject_name];
  if (c.topic_name) parts.push(c.topic_name);
  if (c.outcome_count > 0) parts.push(`${c.outcome_count} outcome${c.outcome_count === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

export type AssessmentType = 'assignment' | 'quiz' | 'test' | 'exam' | 'exercise';

export interface CreateAssignmentPayload {
  readonly title: string;
  readonly instructions: string;
  readonly type: AssessmentType;
  readonly max_score: string;
  readonly is_published: boolean;
  readonly due_at?: string;
  /** Apart from builder_config, which learners are sent with the work. */
  readonly model_answer?: string;
  readonly time_limit_minutes?: number;
  readonly originality_check?: boolean;
  readonly peer_review?: boolean;
  readonly builder_config: AssignmentBuilderConfig;
}

export const ASSESSMENT_FORMATS: readonly AssessmentFormatOption[] = [
  {
    key: 'homework',
    title: 'Homework',
    subtitle: 'Problem sets & written work',
    icon: 'home',
    tint: Maple.blue,
    bg: Maple.blueSelected,
  },
  {
    key: 'quiz',
    title: 'Quiz',
    subtitle: 'Short answer, MCQ & drills',
    icon: 'list',
    tint: Maple.successText,
    bg: Maple.successSoft,
  },
  {
    key: 'project',
    title: 'Project',
    subtitle: 'Research & creative tasks',
    icon: 'folder',
    tint: Maple.warningText,
    bg: Maple.warningSoft,
  },
  {
    key: 'essay',
    title: 'Essay',
    subtitle: 'Structured long-form writing',
    icon: 'edit',
    tint: Maple.navy,
    bg: Maple.blueSoft,
  },
  {
    key: 'presentation',
    title: 'Presentation',
    subtitle: 'Slides, video or live talk',
    icon: 'screen',
    tint: Maple.blueHover,
    bg: Maple.blueSelected,
  },
  {
    key: 'practical',
    title: 'Practical / Lab',
    subtitle: 'Hands-on work with evidence',
    icon: 'sparkle',
    tint: Maple.blue,
    bg: Maple.blueSoft,
  },
  {
    key: 'discussion',
    title: 'Discussion',
    subtitle: 'Prompted class responses',
    icon: 'chat',
    tint: Maple.warningText,
    bg: Maple.warningSoft,
  },
  {
    key: 'viva',
    title: 'Viva (Oral)',
    subtitle: 'Spoken reasoning assessment',
    icon: 'mic',
    tint: Maple.error,
    bg: Maple.errorSoft,
  },
];

export type DuePreset = 'tomorrow' | 'three_days' | 'one_week' | 'two_weeks' | 'none';
export type DueTimeChoice = '17:00' | '23:59';
/** `kept` is the time saved work already has. */
export type DueChoice = DuePreset | 'kept';

/** The due time saved work opens with: its own, unless it has passed and learners are yet to be given the work. */
export function dueOf(saved: Pick<SavedWork, 'dueAt' | 'standing'> | undefined, now = new Date()): DueChoice {
  if (!saved) return 'one_week';
  if (saved.dueAt === null) return 'none';
  return saved.standing === 'set' || Date.parse(saved.dueAt) > now.getTime() ? 'kept' : 'one_week';
}

export const DUE_PRESETS: readonly { key: DuePreset; label: string; days: number | null }[] = [
  { key: 'tomorrow', label: 'Tomorrow', days: 1 },
  { key: 'three_days', label: 'In 3 days', days: 3 },
  { key: 'one_week', label: 'In 1 week', days: 7 },
  { key: 'two_weeks', label: 'In 2 weeks', days: 14 },
  { key: 'none', label: 'No due date', days: null },
];

const TIME_LIMITS = [30, 45, 60] as const;

/** The limits offered, with the one saved work has when it is another. */
export function timeLimitOptions(saved: number | null): readonly { label: string; minutes: number | null }[] {
  const minutes = [...new Set([...TIME_LIMITS, ...(saved ? [saved] : [])])].sort((a, b) => a - b);
  return [{ label: 'No limit', minutes: null }, ...minutes.map((m) => ({ label: `${m} min`, minutes: m }))];
}

/** When learners read the model answer. */
export const modelAnswerNote = (dueAt: string | null): string => `Learners see it with their mark${dueAt ? ', once the due time has passed' : ''}.`;

/** What happens to work handed in after the due time; null when the work has none. */
export function lateWorkNote(allowed: boolean, dueAt: string | null): string | null {
  if (!dueAt) return null;
  return allowed ? 'Late work is still taken. You and the learner both see how late it was.' : 'Handing in closes at the due time.';
}

export function formatOptionByKey(key: string | undefined): AssessmentFormatOption {
  return ASSESSMENT_FORMATS.find((f) => f.key === key) ?? ASSESSMENT_FORMATS[0];
}

/** Maps the 8 teacher builder formats to the backend's valid assessment `type` enum. */
export function apiTypeForFormat(format: AssessmentFormatKey): 'assignment' | 'quiz' {
  return format === 'quiz' ? 'quiz' : 'assignment';
}

/** Generates a standards-aligned rubric summing to 100% for the chosen assessment format. */
export function generateRubricFor(format: AssessmentFormatKey, requireViva: boolean): RubricRow[] {
  const templates: Record<AssessmentFormatKey, Omit<RubricRow, 'id' | 'levels'>[]> = {
    homework: [
      { criteria: 'Correctness', description: 'Accurate solutions and final answers.', weight: 40 },
      { criteria: 'Working & Method', description: 'Clear, logical step-by-step working.', weight: 25 },
      { criteria: 'Communication', description: 'Proper notation and clear explanation.', weight: 20 },
      { criteria: 'Presentation', description: 'Neat, organized, easy to follow.', weight: 15 },
    ],
    quiz: [
      { criteria: 'Concept Recall', description: 'Accurately recalls key definitions and facts.', weight: 45 },
      { criteria: 'Application', description: 'Applies concepts to short problems.', weight: 35 },
      { criteria: 'Precision', description: 'Units, symbols, and concise answers.', weight: 20 },
    ],
    project: [
      { criteria: 'Research & Inquiry', description: 'Depth of evidence and topic understanding.', weight: 35 },
      { criteria: 'Problem Solving', description: 'Applies curriculum competencies creatively.', weight: 30 },
      { criteria: 'Execution & Craft', description: 'Quality and completeness of deliverables.', weight: 20 },
      { criteria: 'Reflection', description: 'Clear summary of findings and next steps.', weight: 15 },
    ],
    essay: [
      { criteria: 'Thesis & Argument', description: 'Clear central claim backed by reasoning.', weight: 35 },
      { criteria: 'Evidence & Examples', description: 'Accurate supporting facts and citations.', weight: 30 },
      { criteria: 'Structure & Flow', description: 'Coherent paragraphs and transitions.', weight: 20 },
      { criteria: 'Language Mechanics', description: 'Grammar, vocabulary, and clarity.', weight: 15 },
    ],
    presentation: [
      { criteria: 'Content Mastery', description: 'Accurate coverage of target outcomes.', weight: 35 },
      { criteria: 'Visual Clarity', description: 'Clean slides, diagrams, and pacing.', weight: 25 },
      { criteria: 'Delivery & Voice', description: 'Confident, audible, well-timed delivery.', weight: 25 },
      { criteria: 'Q&A Readiness', description: 'Thoughtful responses to follow-up prompts.', weight: 15 },
    ],
    practical: [
      { criteria: 'Procedure & Safety', description: 'Follows experimental steps accurately.', weight: 30 },
      { criteria: 'Data & Observations', description: 'Accurate measurements, tables, and graphs.', weight: 35 },
      { criteria: 'Analysis & Conclusion', description: 'Connects observations to theory.', weight: 25 },
      { criteria: 'Evidence Quality', description: 'Clear photos or lab notebook pages.', weight: 10 },
    ],
    discussion: [
      { criteria: 'Initial Contribution', description: 'Thoughtful response addressing the prompt.', weight: 45 },
      { criteria: 'Peer Engagement', description: 'Constructive replies building on classmates.', weight: 35 },
      { criteria: 'Respectful Tone', description: 'Clear, courteous academic language.', weight: 20 },
    ],
    viva: [
      { criteria: 'Conceptual Understanding', description: 'Explains the core idea in own words.', weight: 40 },
      { criteria: 'Step-by-Step Reasoning', description: 'Justifies method without reading verbatim.', weight: 35 },
      { criteria: 'Clarity & Confidence', description: 'Clear pacing within the oral window.', weight: 25 },
    ],
  };

  const base = templates[format].map((item, idx) => ({
    id: `r-${format}-${idx + 1}`,
    ...item,
    levels: 4 as const,
  }));

  if (!requireViva || format === 'viva') return base;

  // Carve 5% off the largest criterion so the 60-Second Viva criterion keeps total = 100%.
  const adjusted = base.map((row, idx) => (idx === 0 && row.weight >= 15 ? { ...row, weight: row.weight - 5 } : row));
  return [
    ...adjusted,
    {
      id: `r-${format}-viva`,
      criteria: '60-Second Viva (Oral)',
      description: 'Explains one selected question aloud in 60 seconds.',
      weight: 5,
      levels: 4,
    },
  ];
}

/** The marks a line carries out of the work's whole, and the weight that gives a line its marks. */
export const lineMarks = (weight: number, total: number): number => Math.round((total * weight) / 100);
export const weightOfMarks = (marks: number, total: number): number => Math.round((marks / total) * 10000) / 100;

/** The rubric with no line speaking for an outcome the work is no longer set on. */
export function withOutcomes(rows: readonly RubricRow[], chosen: readonly number[]): RubricRow[] {
  return rows.map((r) => (r.outcome_id !== undefined && !chosen.includes(r.outcome_id) ? { ...r, outcome_id: undefined } : r));
}

export function totalRubricWeight(rows: readonly RubricRow[]): number {
  return Math.round(rows.reduce((sum, r) => sum + r.weight, 0) * 100) / 100;
}

/** Scales criteria proportionally so weights sum cleanly to 100%. */
export function normalizeRubricWeights(rows: readonly RubricRow[]): RubricRow[] {
  if (rows.length === 0) return [];
  const total = totalRubricWeight(rows);
  if (total === 100) return [...rows];
  if (total <= 0) {
    const each = Math.floor(100 / rows.length);
    const rem = 100 - each * rows.length;
    return rows.map((r, i) => ({ ...r, weight: each + (i === 0 ? rem : 0) }));
  }
  const scaled = rows.map((r) => Math.max(5, Math.round((r.weight / total) * 20) * 5));
  const diff = 100 - scaled.reduce((a, b) => a + b, 0);
  if (diff !== 0) scaled[0] = Math.max(5, scaled[0] + diff);
  return rows.map((r, i) => ({ ...r, weight: scaled[i] }));
}

export function computeDueDate(preset: DuePreset, timeChoice: DueTimeChoice, now = new Date()): string | null {
  const entry = DUE_PRESETS.find((p) => p.key === preset);
  if (!entry || entry.days === null) return null;
  return dueInDays(entry.days, timeChoice, now);
}

/** A due date `days` from today at the clock time given as HH:MM, in the device's time zone. */
export function dueInDays(days: number, time: string, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  const [hh, mm] = time.split(':').map(Number);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}

export function formatDueSummary(iso: string | null): string {
  if (!iso) return 'Open-ended · No due date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Scheduled';
  const day = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

export function parseBuilderConfig(raw: unknown): Partial<AssignmentBuilderConfig> {
  if (!raw || typeof raw !== 'object') return {};
  return raw as Partial<AssignmentBuilderConfig>;
}

export function buildAssignmentPayload(input: {
  title: string;
  instructions: string;
  format: AssessmentFormatKey;
  maxScore: number;
  isPublished: boolean;
  dueAt: string | null;
  requireViva: boolean;
  allowLate: boolean;
  allowResubmit: boolean;
  classes: readonly AssignableClass[];
  attachments: readonly AssignmentAttachment[];
  rubric: readonly RubricRow[];
  curriculum?: CurriculumAlignmentRef;
  steps?: StepsChoice;
  /** The answer learners read with their mark; null when it is switched off. */
  modelAnswer?: string | null;
  timeLimit?: number | null;
  originality?: boolean;
  peerReview?: boolean;
  /** The kind saved work already is; left out, its format says. */
  type?: AssessmentType;
}): { payload?: CreateAssignmentPayload; error?: string } {
  const title = input.title.trim();
  const instructions = input.instructions.trim();
  if (!title) return { error: 'Enter an assignment title.' };
  if (!instructions) return { error: 'Add clear instructions for learners.' };
  if (!Number.isFinite(input.maxScore) || input.maxScore <= 0 || input.maxScore > 999) {
    return { error: 'Maximum score must be between 1 and 999.' };
  }
  const modelAnswer = input.modelAnswer?.trim();
  if (modelAnswer === '') return { error: 'Write the model answer, or switch off Show Model Answer.' };
  if (input.peerReview && input.isPublished && !input.dueAt) return { error: 'Peer review opens at the due time. Choose a due date, or switch off Peer Review.' };
  const weight = totalRubricWeight(input.rubric);
  if (input.rubric.length > 0 && weight !== 100) {
    return { error: `Rubric weights currently total ${weight}%. Normalize or adjust them to 100%.` };
  }
  if (input.isPublished && input.classes.length === 0) {
    return { error: 'Choose a class to publish to, or save this as a draft.' };
  }
  if (input.isPublished && learnersReached(input.classes) === 0) {
    return { error: 'Nobody has joined these classes yet. Share the join code, choose another class, or save this as a draft.' };
  }

  const guidance = guidanceOf(input.steps ?? NO_STEPS);
  return {
    payload: {
      title,
      instructions,
      type: input.type ?? apiTypeForFormat(input.format),
      max_score: String(Math.round(input.maxScore)),
      is_published: input.isPublished,
      ...(input.dueAt ? { due_at: input.dueAt } : {}),
      ...(modelAnswer ? { model_answer: modelAnswer } : {}),
      ...(input.timeLimit ? { time_limit_minutes: input.timeLimit } : {}),
      ...(input.originality ? { originality_check: true } : {}),
      ...(input.peerReview ? { peer_review: true } : {}),
      builder_config: {
        format: input.format,
        require_viva: input.requireViva,
        allow_late: input.allowLate,
        allow_resubmit: input.allowResubmit,
        class_ids: input.classes.filter((c) => c.kind === 'space').map((c) => c.id),
        school_class_ids: input.classes.filter((c) => c.kind === 'school_class').map((c) => c.id),
        attachments: [...input.attachments],
        rubric: [...input.rubric],
        ...(input.curriculum ? { curriculum: input.curriculum } : {}),
        ...(guidance ? { guidance } : {}),
      },
    },
  };
}
