/**
 * The activity page on real data: a learner's activity as the Go API answers it
 * (GET /api/v1/learner/subjects/{key}/activities/{activity}/) in the shape the design draws, and what the page's
 * saves send back. Nothing here is sample data. The marked result and the follow-up are mapped in activity-live-results.ts,
 * and the squad's discussion in activity-live-discussion.ts.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { type ActivityAttemptInput, type ActivityDetail, type ActivityDiscussion, canChange, type LearnerActivity, type SecondPartInput } from '@/features/learner/subjects/activity';

import { discussionOf } from './activity-live-discussion';
import { type ApiFollowUp, followUpOf, resultsOf } from './activity-live-results';
import { activityPageHref, type ActivitySource, type ActivityView, type Answer, type Cell, emptyDraft, fileBoxes, FULL_SUPPORT, type PartTwo, partWords, promptLine, type Question, type SituationTable, STEP_KEYS, type Support, type WorkDraft, type WorkStep } from './activity-page';

type ApiWork = components['schemas']['ActivityWork'];
type ApiQuestion = components['schemas']['ActivityPartQuestion'];
type ApiDetail = components['schemas']['ActivitySecondPartDetail'];

/** What an Activity of Integration is called where the teacher set it as something else. */
export const FORMATS: Readonly<Record<Exclude<ActivityDetail['format'], ''>, string>> = {
  research: 'Research activity',
  case_study: 'Case study',
  book_report: 'Book report',
  video: 'Video-based activity',
  past_paper: 'Past-paper practice',
  group_assignment: 'Group assignment',
};
const KINDS: Readonly<Record<ActivityDetail['kind'], string>> = { integration: 'Activity of Integration', project: 'Project', practical: 'Practical' };
const STEP_LABELS: Readonly<Record<WorkStep['key'], string>> = { understand: 'Understand', plan: 'Plan', solve: 'Solve', reflect: 'Reflect' };
const LEVELS: Readonly<Record<string, string>> = { P: 'Primary', S: 'Senior' };


/** The page is for an Activity of Integration answered task by task; projects and practicals keep their own pages. */
export function pageFits(activity: Pick<ActivityDetail, 'kind' | 'tasks'>): boolean {
  return activity.kind === 'integration' && activity.tasks.length > 0;
}

/** Where an activity opens when it is drawn on the activity page, or null where it is done elsewhere. */
export function pageFor(key: string, activity: Pick<ActivityDetail, 'id' | 'kind' | 'tasks'>): string | null {
  return pageFits(activity) ? activityPageHref(key, activity.id) : null;
}

/** "S1" as the design writes it, "Senior 1"; a level named any other way is left as it is. */
function levelName(short: string): string {
  const match = /^([PS])(\d)$/.exec(short.trim());
  return match ? `${LEVELS[match[1]]} ${match[2]}` : short.trim();
}

const pictureAt = (base: string) => (path: string | null | undefined): Picture | null => (path ? { uri: `${base}${path}` } : null);

function cellOf(cell: components['schemas']['ActivitySituationCell']): Cell {
  return cell.amount === undefined || cell.amount === null ? { text: cell.text ?? '' } : { amount: cell.amount, currency: cell.currency ?? '' };
}

function tableOf(table: ActivityDetail['situation'], pic: (path: string) => Picture | null): SituationTable | null {
  if (!table) return null;
  return {
    title: table.title,
    columns: table.columns.map((c) => ({ label: c.label, picture: pic(c.picture) })),
    rows: table.rows.map((r) => ({ label: r.label, short: r.short, cells: r.cells.map(cellOf) })),
  };
}

/** The book a report is on, opening at the first page set, or the video to watch. One gone from the library keeps its name. */
function sourceOf({ reading, video }: Pick<ActivityDetail, 'reading' | 'video'>): ActivitySource | null {
  if (reading) {
    const at = reading.from_page === null ? '' : `?page=${reading.from_page}`;
    return { kind: 'book', part: partWords('book', reading.chapter, reading.from_page, reading.to_page), resource: { title: reading.title, href: reading.item ? `/learn/library/${reading.item.id}${at}` : '' } };
  }
  if (!video) return null;
  return { kind: 'video', part: partWords('video', '', video.from_minute, video.to_minute), resource: { title: video.title, href: video.item ? `/learn/library/${video.item.id}` : '' } };
}

/** The four steps with the teacher's prompt on each that is open while the learner works. */
function stepsOf(guidance: LearnerActivity['guidance']): WorkStep[] {
  return STEP_KEYS.map((key) => {
    const guided = guidance?.steps.find((s) => s.key === key && s.availability === 'always');
    return { key, label: STEP_LABELS[key], prompt: promptLine(key, guided?.prompts ?? []) };
  });
}

function supportOf(guidance: LearnerActivity['guidance']): Support {
  if (!guidance) return FULL_SUPPORT;
  return {
    exam: guidance.mode === 'exam',
    folded: guidance.mode === 'light',
    strategies: guidance.strategies,
    explainStrategy: guidance.explain_strategy,
    checks: guidance.checks,
    taskPrompts: guidance.task_prompts,
    required: guidance.steps.filter((s) => s.required).map((s) => s.key),
    files: fileBoxes((step) => guidance.steps.some((s) => s.key === step && s.photos)),
  };
}

/**
 * The stored work as the page's boxes. The server keeps no empty plan step and no answer past the last one written,
 * and the design always shows a first step and a box for every task.
 */
function draftFrom(work: ApiWork, tasks: number): WorkDraft {
  return {
    step: work.step,
    understand: { ...work.understand },
    plan: { strategies: [...work.plan.strategies], why: work.plan.why, steps: work.plan.steps.length ? [...work.plan.steps] : [''], prediction: work.plan.prediction },
    solve: {
      answers: Array.from({ length: Math.max(tasks, work.solve.answers.length) }, (_, i) => work.solve.answers[i] ?? ''),
      changes: work.solve.changes.map((c) => ({ notWorking: c.not_working, strategy: c.strategy, why: c.why })),
      checks: [...work.solve.checks],
    },
    reflect: { ...work.reflect },
  };
}

/** The draft the page opens on: the work in steps, or work begun as plain text carried into the first boxes. */
function draftOf(api: LearnerActivity): WorkDraft {
  const { attempt, activity } = api;
  const blank = emptyDraft(activity.tasks.length);
  if (!attempt) return blank;
  if (attempt.work) return draftFrom(attempt.work, activity.tasks.length);
  return {
    ...blank,
    understand: { ...blank.understand, task: attempt.understanding },
    plan: { ...blank.plan, why: attempt.plan },
    solve: { ...blank.solve, answers: blank.solve.answers.map((empty, i) => (i === 0 ? attempt.response : empty)) },
  };
}

function questionOf(q: ApiQuestion): Question {
  if (q.kind === 'figures') return { kind: 'figures', prompt: q.prompt, fields: q.fields.map((f) => ({ key: f.key, label: f.label })) };
  if (q.kind === 'choice') return { kind: 'choice', prompt: q.prompt, options: [...q.options], placeholder: q.placeholder };
  return { kind: 'text', prompt: q.prompt, placeholder: q.placeholder };
}

function partTwoOf(api: LearnerActivity, pic: (path: string) => Picture | null): PartTwo | null {
  const second = api.activity.second_part;
  if (!second) return null;
  const handedIn = api.attempt?.second_handed_in_at != null;
  const asked: ApiDetail | null = second.detail;
  if (!asked) {
    // Only a prompt: the prompt is the changed condition and the learner answers it in words.
    return {
      title: 'Part 2',
      intro: second.prompt,
      change: null,
      heading: 'Your response',
      questions: [{ kind: 'text', prompt: 'Work out what changes, then say what you would do now and why.', placeholder: 'Write your answer…' }],
      answers: [{ text: api.attempt?.second_response ?? '' }],
      handedIn,
      tableNote: '',
    };
  }
  return {
    title: asked.title,
    intro: asked.intro,
    change: asked.change ? { picture: pic(asked.change.picture), label: asked.change.label, currency: asked.change.currency, from: asked.change.from, to: asked.change.to, showPercent: asked.show_percent } : null,
    heading: asked.heading,
    questions: asked.questions.map(questionOf),
    answers: (api.attempt?.second_answers ?? []).map((a) => ({ text: a.text, figures: { ...a.figures }, choice: a.choice })),
    handedIn,
    tableNote: asked.table_note,
  };
}

export type { ApiFollowUp };

/**
 * The learner's activity as the page draws it; pictures are served from base. The follow-ups are the learner's in
 * this subject, and dates are written as of now. talk is the squad's discussion as last read, or null before it is.
 */
export function viewFromApi(key: string, api: LearnerActivity, base: string, followUps: readonly ApiFollowUp[] = [], now: Date = new Date(), talk: ActivityDiscussion | null = null): ActivityView {
  const { activity, attempt } = api;
  const pic = pictureAt(base);
  const status = attempt?.status ?? 'not_started';
  const followUp = followUpOf(key, api, followUps, now);
  return {
    ref: String(activity.id),
    subjectKey: key,
    subject: activity.subject_name,
    kind: activity.format ? FORMATS[activity.format] : KINDS[activity.kind],
    level: `${levelName(activity.class_name)} ${activity.subject_name}`.trim(),
    title: activity.title,
    topic: activity.topics[0]?.name ?? '',
    minutes: activity.minutes,
    marks: activity.total_marks,
    dueAt: activity.due_at,
    art: pic(activity.hero_picture),
    status,
    editable: canChange(activity, attempt),
    savedAt: attempt?.saved_at ?? null,
    situation: { text: activity.scenario, table: tableOf(activity.situation, pic), given: activity.supporting_info, output: activity.expected_output, materials: activity.materials, source: sourceOf(activity) },
    outcomes: activity.learning_goals.length ? [...activity.learning_goals] : activity.outcomes.map((o) => o.description),
    criteria: activity.rubric.criteria.map((c) => ({ name: c.name, marks: c.max_marks, look: c.descriptors.demonstrating || c.evidence })),
    steps: stepsOf(api.guidance),
    support: supportOf(api.guidance),
    tasks: activity.tasks,
    taskResources: activity.task_details.map((d) => (d.resource ? { title: d.resource.title, href: `/learn/library/${d.resource.id}` } : null)),
    draft: draftOf(api),
    files: (attempt?.files ?? []).map((f) => ({ id: f.id, where: f.place, name: f.name, path: f.path })),
    partOneIn: (attempt?.submissions ?? 0) >= 1,
    hasPartTwo: activity.has_second_part,
    partTwo: partTwoOf(api, pic),
    teacher: api.teacher ? { name: api.teacher.name, role: activity.subject_name, face: pic(api.teacher.photo) } : null,
    squad: api.squad ? { slug: api.squad.slug, name: api.squad.name, members: api.squad.members, faces: api.squad.faces.map(pic), optional: status === 'assessed' } : null,
    discussion: discussionOf(key, api, talk, base, now),
    results: resultsOf(api, followUp),
    followUp,
  };
}

/** Where Ask teacher goes: the teacher's public page, where a learner may write to them; nowhere without one. */
export function teacherHref(api: Pick<LearnerActivity, 'teacher'>): string {
  return api.teacher?.page ? `/@${api.teacher.page}` : '';
}

/**
 * What a save of the first part sends: the work in steps. The evidence and self-assessment the learner stored in
 * the earlier workspace are sent back as they are, because a save replaces both.
 */
export function attemptBody(api: Pick<LearnerActivity, 'attempt'>, draft: WorkDraft): ActivityAttemptInput {
  const work: ApiWork = {
    step: draft.step,
    understand: { ...draft.understand },
    plan: { strategies: [...draft.plan.strategies], why: draft.plan.why, steps: [...draft.plan.steps], prediction: draft.plan.prediction },
    solve: {
      answers: [...draft.solve.answers],
      changes: draft.solve.changes.map((c) => ({ not_working: c.notWorking, strategy: c.strategy, why: c.why })),
      checks: [...draft.solve.checks],
    },
    reflect: Object.fromEntries(Object.entries(draft.reflect).filter((entry): entry is [string, string] => typeof entry[1] === 'string')),
  };
  return { work, evidence: api.attempt?.evidence ?? {}, self_assessment: api.attempt?.self_assessment ?? {} };
}

/** What a save of the second part sends: an answer for each question it asks, or words where it is a prompt alone. */
export function secondPartBody(api: Pick<LearnerActivity, 'activity'>, answers: readonly Answer[]): SecondPartInput {
  const asked = api.activity.second_part?.detail;
  if (!asked) return { response: answers[0]?.text ?? '' };
  return { answers: asked.questions.map((_, i) => ({ text: answers[i]?.text ?? '', figures: { ...(answers[i]?.figures ?? {}) }, choice: answers[i]?.choice ?? '' })) };
}
