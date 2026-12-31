/**
 * The questions a teacher puts in a lesson's video, as they are edited: each at a moment written "4:30", with what it
 * asks of the learner and the note they read after answering. The Go API holds the same rules
 * (internal/lessons/video_prompts.go); checking here says what is missing before anything is sent.
 */
import type { components } from '@/lib/api/schema';
import { clock } from '@/features/learner/lesson/lesson-data';

export type LessonVideoPrompts = components['schemas']['LessonVideoPrompts'];
export type LessonVideoPrompt = components['schemas']['LessonVideoPrompt'];
type Input = components['schemas']['LessonVideoPromptsInput'];
export type PromptKind = components['schemas']['VideoPromptKind'];

export const MAX_QUESTIONS = 6;
export const MAX_QUESTION = 300;
export const MAX_NOTE = 1000;

export const KIND_CHOICES: readonly { value: PromptKind; label: string }[] = [
  { value: 'predict', label: 'What comes next?' },
  { value: 'pause', label: 'Pause and think' },
  { value: 'compare', label: 'Compare answers' },
  { value: 'takeaway', label: 'Takeaway' },
];

export interface QuestionDraft {
  key: string;
  /** None is a new question. */
  id?: number;
  moment: string;
  kind: PromptKind;
  prompt: string;
  note: string;
  /** Learners have answered it, so its words and its moment stay. */
  held: boolean;
  caption: string;
  moved: boolean;
  left: number;
  replies: LessonVideoPrompt['replies'];
}

let made = 0;
export const newDraft = (): QuestionDraft => ({ key: `new-${(made += 1)}`, moment: '', kind: 'predict', prompt: '', note: '', held: false, caption: '', moved: false, left: 0, replies: [] });

export const draftsFrom = (prompts: readonly LessonVideoPrompt[]): QuestionDraft[] =>
  prompts.map((p) => ({ key: `kept-${p.id}`, id: p.id, moment: clock(p.at), kind: p.kind, prompt: p.prompt, note: p.note, held: p.replies.length > 0, caption: p.caption, moved: p.moved, left: p.left, replies: p.replies }));

/** The questions of an earlier recording as new ones in this one, for the teacher to check each moment. */
export const bringOver = (prompts: readonly LessonVideoPrompt[]): QuestionDraft[] =>
  prompts.map((p) => ({ ...newDraft(), moment: clock(p.at), kind: p.kind, prompt: p.prompt, note: p.note }));

/** "4:30" or "1:04:30" in seconds, or null when it isn't a moment. */
export function secondsOf(moment: string): number | null {
  const parts = /^(?:(\d{1,2}):(?=[0-5]\d:))?(\d{1,3}):([0-5]\d)$/.exec(moment.trim());
  if (!parts) return null;
  return Number(parts[1] ?? 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
}

/** Why these can't be saved yet, or null. A length of 0 is not known. */
export function problemWith(drafts: readonly QuestionDraft[], seconds: number): string | null {
  const at = drafts.map((d) => secondsOf(d.moment));
  if (drafts.some((d) => !d.prompt.trim())) return 'Write each question.';
  if (at.includes(null)) return 'Write each moment as minutes and seconds, such as 4:30.';
  if (seconds > 0 && at.some((a) => (a ?? 0) > seconds)) return `This video is ${clock(seconds)} long. Put each question inside it.`;
  if (new Set(at).size < at.length) return 'Two questions are at the same moment.';
  if (drafts.some((d) => d.kind === 'compare' && !d.note.trim())) return 'Write your own answer for learners to compare theirs with.';
  return null;
}

export function inputFrom(recording: number, drafts: readonly QuestionDraft[]): Input {
  return {
    recording,
    prompts: drafts.map((d) => ({ ...(d.id === undefined ? {} : { id: d.id }), at: secondsOf(d.moment) ?? 0, kind: d.kind, prompt: d.prompt.trim(), note: d.note.trim() })),
  };
}
