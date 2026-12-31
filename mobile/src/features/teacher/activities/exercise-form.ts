/**
 * The teacher's exercise (docs/curriculum-cbc.md phase 5d, spec §26) as Create Assignment edits it, what it sends
 * (POST/PUT /api/v1/activities/exercises/), and what is missing before it can be saved or published, in the API's
 * own words. An exercise practises one topic and one learning outcome at a difficulty with up to 20 questions; Maple
 * marks the questions with one right answer and the learner checks a written answer against the model answer.
 */
import type { components } from '@/lib/api/schema';

import { wholeNumber } from './project-form';

export type ExerciseInput = components['schemas']['ExerciseInput'];
export type StaffExercise = components['schemas']['Exercise'];
export type ExerciseRow = components['schemas']['ExerciseRow'];
export type QuestionType = components['schemas']['ExerciseQuestionType'];
export type Difficulty = components['schemas']['ExerciseDifficulty'];
export type QuestionStyle = components['schemas']['ExerciseQuestionStyle'];
export type ExercisePlaces = components['schemas']['ExercisePlaces'];
type QuestionInput = components['schemas']['ExerciseQuestionInput'];

export const MAX_QUESTIONS = 20;
export const MAX_OPTIONS = 6;
export const MAX_PAIRS = 8;
export const MAX_ACCEPTED = 10;
const MAX_MARKS = 10;
const MAX_ITEM = 200;

export const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = { foundation: 'Foundation', standard: 'Standard', advanced: 'Advanced' };
export const DIFFICULTIES = Object.keys(DIFFICULTY_LABELS) as Difficulty[];

export const QUESTION_LABELS: Readonly<Record<QuestionType, string>> = {
  multiple_choice: 'Multiple choice',
  short_answer: 'Short answer',
  calculation: 'Calculation',
  matching: 'Matching',
  structured: 'Structured',
  written_explanation: 'Written explanation',
  problem_solving: 'Problem solving',
  data_interpretation: 'Data interpretation',
  practical_observation: 'Practical observation',
};
export const QUESTION_TYPES = Object.keys(QUESTION_LABELS) as QuestionType[];

/** Both kinds are kept side by side: a foundation question practises the skill; an applied one is Maple's competency-based kind. */
export const STYLE_LABELS: Readonly<Record<QuestionStyle, string>> = { foundation: 'Foundation', applied: 'Applied' };
export const STYLES = Object.keys(STYLE_LABELS) as QuestionStyle[];
export const STYLE_HINTS: Readonly<Record<QuestionStyle, string>> = {
  foundation: 'Knowledge and skills, such as a calculation on its own.',
  applied: 'Maple’s competency-based question: a real-life situation in which learners calculate, interpret and apply.',
};

const AUTO_MARKED: readonly QuestionType[] = ['multiple_choice', 'short_answer', 'calculation', 'matching'];
/** Whether Maple marks the question; a written one is compared with its model answer by the learner. */
export const isAutoMarked = (type: QuestionType): boolean => AUTO_MARKED.includes(type);

export interface PairForm {
  left: string;
  right: string;
}

export interface QuestionForm {
  type: QuestionType;
  style: QuestionStyle;
  prompt: string;
  /** The data, table, passage or real-life situation the question works from. */
  stimulus: string;
  options: string[];
  /** The right option, counted from 0. */
  answer: number | null;
  pairs: PairForm[];
  accepted: string[];
  number: string;
  tolerance: string;
  unit: string;
  modelAnswer: string;
  explanation: string;
  marks: string;
  /** The outcome it practises where that isn't the exercise's own; kept as saved until the form offers it. */
  outcomeId: number | null;
}

/** Whether an exercise follows a lesson or is at the end of its sub-topic. */
export type ExerciseSpot = 'lesson' | 'topic';

export interface ExerciseForm {
  spot: ExerciseSpot;
  /** The lesson it follows, when that is its spot. */
  lesson: number | null;
  title: string;
  instructions: string;
  classLevel: number | null;
  subject: number | null;
  topic: number | null;
  outcome: number | null;
  difficulty: Difficulty;
  questions: QuestionForm[];
}

export function emptyQuestion(type: QuestionType): QuestionForm {
  return {
    type,
    style: 'foundation',
    prompt: '',
    stimulus: '',
    options: type === 'multiple_choice' ? ['', ''] : [],
    answer: null,
    pairs: type === 'matching' ? [{ left: '', right: '' }, { left: '', right: '' }] : [],
    accepted: type === 'short_answer' ? [''] : [],
    number: '',
    tolerance: '',
    unit: '',
    modelAnswer: '',
    explanation: '',
    marks: '',
    outcomeId: null,
  };
}

/** A question changed to another type keeps its wording, marks and explanation. */
export function retyped(q: QuestionForm, type: QuestionType): QuestionForm {
  return { ...emptyQuestion(type), style: q.style, prompt: q.prompt, stimulus: q.stimulus, marks: q.marks, explanation: q.explanation, outcomeId: q.outcomeId, modelAnswer: isAutoMarked(type) ? '' : q.modelAnswer };
}

/** Questions whose own outcomes went with the topic they belonged to. */
export function untied(questions: QuestionForm[]): QuestionForm[] {
  return questions.map((q) => ({ ...q, outcomeId: null }));
}

export function emptyExerciseForm(): ExerciseForm {
  return { spot: 'topic', lesson: null, title: '', instructions: '', classLevel: null, subject: null, topic: null, outcome: null, difficulty: 'standard', questions: [emptyQuestion('multiple_choice')] };
}

const shown = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n));

export function exerciseFromSaved(e: StaffExercise): ExerciseForm {
  return {
    spot: e.lesson_id === null ? 'topic' : 'lesson',
    lesson: e.lesson_id,
    title: e.title,
    instructions: e.instructions,
    classLevel: e.class_level_id,
    subject: e.subject_id,
    topic: e.topic_id,
    outcome: e.outcome_id ?? null,
    difficulty: e.difficulty,
    questions: e.questions.map((q) => ({
      ...emptyQuestion(q.type),
      style: q.style,
      prompt: q.prompt,
      stimulus: q.stimulus,
      ...(q.type === 'multiple_choice' ? { options: [...q.options], answer: q.answer ?? null } : {}),
      ...(q.type === 'matching' ? { pairs: q.pairs.map((p) => ({ ...p })) } : {}),
      ...(q.type === 'short_answer' ? { accepted: [...q.accepted] } : {}),
      ...(q.type === 'calculation' ? { number: shown(q.number), tolerance: q.tolerance ? String(q.tolerance) : '', unit: q.unit } : {}),
      modelAnswer: q.model_answer,
      outcomeId: q.outcome_id,
      explanation: q.explanation,
      marks: String(q.marks),
    })),
  };
}

const filled = (items: readonly string[]): string[] => items.map((s) => s.trim()).filter(Boolean);
const filledPairs = (pairs: readonly PairForm[]): PairForm[] =>
  pairs.map((p) => ({ left: p.left.trim(), right: p.right.trim() })).filter((p) => p.left !== '' || p.right !== '');

function decimal(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : Number.NaN;
}

const distinct = (items: readonly string[]): boolean => new Set(items).size === items.length;

/** What is wrong with one question, in the API's words, or null. */
function questionProblem(q: QuestionForm): string | null {
  const marks = wholeNumber(q.marks, 1, MAX_MARKS);
  if (!q.prompt.trim()) return 'write the question, in up to 2000 characters.';
  if (Number.isNaN(marks)) return `give it between 1 and ${MAX_MARKS} marks.`;
  if (q.style === 'applied' && !q.stimulus.trim()) return 'describe the real-life situation an applied question works from.';
  switch (q.type) {
    case 'multiple_choice': {
      const options = filled(q.options);
      if (options.length < 2 || options.length > MAX_OPTIONS) return `give between 2 and ${MAX_OPTIONS} options.`;
      if (options.some((o) => o.length > MAX_ITEM)) return `fill in every option, in up to ${MAX_ITEM} characters.`;
      if (!distinct(options)) return 'make each option different.';
      const right = q.answer === null ? '' : q.options[q.answer]?.trim();
      return right ? null : 'choose which option is right.';
    }
    case 'short_answer': {
      const accepted = filled(q.accepted);
      if (accepted.length === 0 || accepted.length > MAX_ACCEPTED) return `give between 1 and ${MAX_ACCEPTED} answers it accepts.`;
      return distinct(accepted) ? null : 'make each accepted answer different.';
    }
    case 'calculation': {
      const n = decimal(q.number);
      if (n === null || Number.isNaN(n)) return 'give the answer as a number.';
      const t = decimal(q.tolerance);
      return t !== null && (Number.isNaN(t) || t < 0) ? 'give how far from the answer still counts, as zero or more.' : null;
    }
    case 'matching': {
      const pairs = filledPairs(q.pairs);
      if (pairs.length < 2 || pairs.length > MAX_PAIRS) return `give between 2 and ${MAX_PAIRS} pairs to match.`;
      if (pairs.some((p) => !p.left)) return `fill in every item on the left, in up to ${MAX_ITEM} characters.`;
      if (pairs.some((p) => !p.right)) return `fill in every item on the right, in up to ${MAX_ITEM} characters.`;
      if (!distinct(pairs.map((p) => p.left))) return 'make each item on the left different.';
      return distinct(pairs.map((p) => p.right)) ? null : 'make each item on the right different.';
    }
  }
  if (!q.modelAnswer.trim()) return 'write the model answer learners compare theirs with.';
  if (q.type === 'data_interpretation' && !q.stimulus.trim()) return 'add the data learners interpret.';
  return null;
}

/** What stops the exercise being saved, or published when publish is set. */
export function exerciseProblems(f: ExerciseForm, publish: boolean): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push('Give the exercise a title of up to 200 characters.');
  if (f.classLevel === null || f.subject === null) out.push('Choose the class and subject the exercise is for.');
  else {
    if (f.spot === 'lesson' && f.lesson === null) out.push('Choose the lesson the exercise follows.');
    if (f.topic === null) out.push('Choose the topic the exercise practises.');
  }
  if (publish && f.outcome === null) out.push('Choose the learning outcome the exercise practises before you publish it.');
  if (publish && f.questions.length === 0) out.push('Add a question before you publish the exercise.');
  f.questions.forEach((q, i) => {
    const problem = questionProblem(q);
    if (problem) out.push(`Question ${i + 1}: ${problem}`);
  });
  return out;
}

function toQuestionInput(q: QuestionForm): QuestionInput {
  const options = q.type === 'multiple_choice' ? q.options.map((o) => o.trim()) : [];
  // Blank options are dropped, so the right one is counted among those kept.
  const answer = q.type === 'multiple_choice' && q.answer !== null ? options.slice(0, q.answer).filter(Boolean).length : null;
  return {
    type: q.type,
    style: q.style,
    prompt: q.prompt.trim(),
    stimulus: q.stimulus.trim(),
    options: options.filter(Boolean),
    answer,
    pairs: q.type === 'matching' ? filledPairs(q.pairs) : [],
    accepted: q.type === 'short_answer' ? filled(q.accepted) : [],
    number: q.type === 'calculation' ? decimal(q.number) : null,
    tolerance: q.type === 'calculation' ? (decimal(q.tolerance) ?? 0) : 0,
    unit: q.type === 'calculation' ? q.unit.trim() : '',
    outcome_id: q.outcomeId,
    model_answer: isAutoMarked(q.type) ? '' : q.modelAnswer.trim(),
    explanation: q.explanation.trim(),
    marks: wholeNumber(q.marks, 1, MAX_MARKS) ?? 1,
  };
}

export function toExerciseInput(f: ExerciseForm, publish: boolean, school: number | null): ExerciseInput {
  return {
    title: f.title.trim(),
    instructions: f.instructions.trim(),
    class_level_id: f.classLevel ?? 0,
    subject_id: f.subject ?? 0,
    topic_id: f.topic ?? 0,
    outcome_id: f.outcome,
    difficulty: f.difficulty,
    school_id: school,
    lesson_id: f.spot === 'lesson' ? f.lesson : null,
    questions: f.questions.map(toQuestionInput),
    publish,
  };
}

/** The lessons of the chosen school, or all of the teacher's while they have only one. */
const lessonsFor = (places: ExercisePlaces, school: number | null) => places.lessons.filter((l) => school === null || l.school_id === school);

/** "3 of 5 lessons and 10 of 14 sub-topics have an exercise." */
export function placesLine(places: ExercisePlaces, school: number | null): string {
  const lessons = lessonsFor(places, school);
  const have = (list: readonly { exercises: number }[]) => list.filter((p) => p.exercises > 0).length;
  const share = (list: readonly { exercises: number }[], one: string) => `${have(list)} of ${list.length} ${one}${list.length === 1 ? '' : 's'}`;
  return `${lessons.length > 0 ? `${share(lessons, 'lesson')} and ` : ''}${share(places.topics, 'sub-topic')} have an exercise.`;
}

const NONE_YET = 'no exercise yet';

/** The lessons to choose from, each saying whether it has its video and whether it has an exercise. */
export function lessonChoices(places: ExercisePlaces, school: number | null, saved: { id: number; title: string } | null): { key: string; label: string }[] {
  const lessons = lessonsFor(places, school);
  const rows = lessons.map((l) => ({ key: String(l.id), label: [l.title, l.class_title, ...(l.recorded ? [] : ['no video yet']), ...(l.exercises > 0 ? [] : [NONE_YET])].join(' · ') }));
  return saved && !lessons.some((l) => l.id === saved.id) ? [{ key: String(saved.id), label: saved.title }, ...rows] : rows;
}

/** The exercise after the lesson chosen; it practises the lesson's sub-topic, where the lesson names one. */
export function placedLesson(f: ExerciseForm, places: ExercisePlaces, id: number): Partial<ExerciseForm> {
  const topic = places.lessons.find((l) => l.id === id)?.topic_id ?? f.topic;
  return { lesson: id, ...(topic === f.topic ? {} : { topic, outcome: null, questions: untied(f.questions) }) };
}

/** A sub-topic as its button names it, saying when it has no exercise at its end. */
export function topicChoice(topic: { id: number; name: string }, places: ExercisePlaces | undefined, spot: ExerciseSpot): string {
  const at = spot === 'topic' ? places?.topics.find((t) => t.id === topic.id) : undefined;
  return at?.exercises === 0 ? `${topic.name} · ${NONE_YET}` : topic.name;
}

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** How learners use an exercise, for its row in Marking. */
export function exerciseUsage(row: ExerciseRow): string {
  const parts = [counted(row.questions, 'question', 'questions')];
  if (row.attempts === 0) return [...parts, 'Not tried yet'].join(' · ');
  parts.push(`${counted(row.learners, 'learner', 'learners')}, ${counted(row.attempts, 'try', 'tries')}`);
  if (row.average === null) parts.push('Written answers still to check');
  else parts.push(`Average ${row.average}%`);
  if (row.gaps > 0) parts.push(`${row.gaps} with a gap`);
  return parts.join(' · ');
}

/** How many foundation and applied questions the exercise has, and the kind to add when one is missing; null with none. */
export function questionBalance(questions: readonly Pick<QuestionForm, 'style'>[]): { line: string; advice: string | null } | null {
  if (questions.length === 0) return null;
  const applied = questions.filter((q) => q.style === 'applied').length;
  const foundation = questions.length - applied;
  const advice =
    applied === 0
      ? 'Add an applied question so learners use the topic in a real-life situation.'
      : foundation === 0
        ? 'Add a foundation question so learners practise the skill on its own first.'
        : null;
  return { line: `${foundation} foundation · ${applied} applied`, advice };
}
