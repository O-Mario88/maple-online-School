/**
 * A teacher's review of the answers to one of their School Network questions (Q&A with Learners): the
 * question as the learners saw it, how much of the class has answered, how many answers mention each of
 * the teacher's key concepts, and every answer with the teacher's private feedback and Helpful mark. Only
 * the asking teacher gets it (the API decides); learners never see one another's answers through it.
 */
import type { Picture } from '@/components/picture';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';

import { agoLabel } from './from-api';

export type ApiQuestionReview = components['schemas']['NetQuestionReview'];

/** A voice note or file the teacher sent with their feedback, opened by a link that expires. */
export interface FeedbackFile {
  kind: 'voice' | 'file';
  /** The upload's id, sent back when the teacher edits the feedback and keeps it. */
  media: string;
  name: string;
  url: string;
  contentType: string;
  durationMs: number | null;
}

export interface AnswerReview {
  id: string;
  name: string;
  /** ISO time it came in, for sorting. */
  at: string;
  ago: string;
  body: string;
  helpful: boolean;
  /** The feedback the learner sees; empty until the teacher sends some. */
  feedback: string;
  /** Whether the teacher has sent feedback, in words, a voice note or files. */
  sent: boolean;
  files: readonly FeedbackFile[];
  /** Feedback the teacher has started and not sent. */
  draft: string;
}

export interface ReviewProgress {
  /** Learners the question went to, or null when there is no class to count against. */
  audience: number | null;
  answered: number;
  reviewed: number;
  needsFeedback: number;
  notAnswered: number | null;
  remindedAt: string | null;
}

export interface ConceptCount {
  concept: string;
  count: number;
  answerIds: readonly string[];
}

export interface QuestionReview {
  id: string;
  /** "S3 Science". */
  chip: string;
  open: boolean;
  title: string;
  prompt: string;
  /** ISO time it closes, or null when open-ended. */
  due: string | null;
  /** Only the teacher sees the answers; each learner sees only their own feedback. */
  private: boolean;
  picture: Picture | null;
  keyConcepts: readonly string[];
  progress: ReviewProgress;
  insights: readonly ConceptCount[];
  answers: readonly AnswerReview[];
}

export type AnswerTab = 'all' | 'needs' | 'reviewed' | 'helpful';
export type AnswerSort = 'newest' | 'oldest';
export type AvatarTone = 'blue' | 'purple' | 'green' | 'amber';

export const reviewHref = (id: string) => `/network/questions/${id}`;

export function reviewFromApi(r: ApiQuestionReview, apiBase: string, now: Date = new Date()): QuestionReview {
  const q = r.question;
  const p = r.progress;
  return {
    id: String(q.id),
    chip: [q.level_name, q.subject].filter(Boolean).join(' '),
    open: q.status === 'open',
    title: q.title || q.body,
    prompt: q.title ? q.body : '',
    due: q.due_at,
    private: q.answers_visible === 'teacher_only',
    picture: q.picture_url ? { uri: apiLink(q.picture_url, apiBase) } : null,
    keyConcepts: q.key_concepts,
    progress: { audience: p.audience, answered: p.answered, reviewed: p.reviewed, needsFeedback: p.needs_feedback, notAnswered: p.not_answered, remindedAt: p.reminded_at },
    insights: r.insights.map((i) => ({ concept: i.concept, count: i.count, answerIds: i.answers.map(String) })),
    answers: r.answers.map((a) => ({
      id: String(a.id),
      name: a.learner_name,
      at: a.created_at,
      ago: agoLabel(a.created_at, now),
      body: a.body,
      helpful: a.helpful,
      feedback: a.feedback,
      sent: a.feedback_at != null,
      files: a.feedback_files.map((f) => ({
        kind: f.kind,
        media: f.media,
        name: f.name,
        url: apiLink(f.url, apiBase),
        contentType: f.content_type,
        durationMs: f.duration_ms,
      })),
      draft: a.feedback_draft,
    })),
  };
}

/** "Grace N." → "GN". */
export function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}]/gu, '').charAt(0))
    .filter(Boolean);
  return letters.length ? letters.slice(0, 2).join('').toUpperCase() : '?';
}

const TONE_RANGES: readonly [string, AvatarTone][] = [
  ['F', 'blue'],
  ['L', 'purple'],
  ['S', 'green'],
  ['Z', 'amber'],
];

/** A learner's avatar colour, by the first letter of their name, so it never changes between visits. */
export function avatarTone(name: string): AvatarTone {
  const first = initials(name).charAt(0);
  return TONE_RANGES.find(([last]) => first <= last)?.[1] ?? 'blue';
}

/** The share of the class that has answered, or null when there's no class to count against. */
export function percentAnswered(p: ReviewProgress): number | null {
  if (p.audience == null) return null;
  return p.audience === 0 ? 0 : Math.round((p.answered / p.audience) * 100);
}

const reviewed = (a: AnswerReview) => a.sent;

const IN_TAB: Readonly<Record<AnswerTab, (a: AnswerReview) => boolean>> = {
  all: () => true,
  needs: (a) => !reviewed(a),
  reviewed,
  helpful: (a) => a.helpful,
};

export function answerCounts(answers: readonly AnswerReview[]): Record<AnswerTab, number> {
  return {
    all: answers.length,
    needs: answers.filter(IN_TAB.needs).length,
    reviewed: answers.filter(IN_TAB.reviewed).length,
    helpful: answers.filter(IN_TAB.helpful).length,
  };
}

const fold = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The answers a tab shows, matching the search in a learner's name or their answer, newest or oldest first. */
export function filterAnswers(answers: readonly AnswerReview[], tab: AnswerTab, query: string, sort: AnswerSort): AnswerReview[] {
  const q = fold(query);
  const sign = sort === 'newest' ? -1 : 1;
  return answers
    .filter(IN_TAB[tab])
    .filter((a) => !q || fold(a.name).includes(q) || fold(a.body).includes(q))
    .sort((a, b) => sign * (Date.parse(a.at) - Date.parse(b.at)));
}

/** Whether an answer mentions a key concept, as the API counts it (case and spacing ignored). */
export const mentions = (body: string, concept: string) => fold(body).includes(fold(concept));

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Ready-made feedback: praise, a question about a key concept the answer left out, and a nudge for an example. */
export function quickReplies(a: AnswerReview, concepts: readonly string[]): string[] {
  const who = firstName(a.name);
  const missing = concepts.find((c) => !mentions(a.body, c));
  return [
    `Well explained, ${who}.`,
    ...(missing ? [`Good explanation, ${who}. What role does ${missing.toLowerCase()} play?`] : []),
    `Good start, ${who}. Can you add an example?`,
  ];
}

/** A voice note's length, "0:12", or what it is when the recording didn't say. */
export function voiceLength(ms: number | null): string {
  if (ms == null) return 'Voice note';
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
