/**
 * The content development queue (docs/curriculum-cbc.md, 7b): the words, tones and checks for Maple's gaps and the
 * tasks that fill them. A task follows the library item that answers it through Maple's academic review; nothing here
 * publishes anything.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import type { Placement } from '@/lib/library/review';

import { KIND_LABELS } from './coverage';

export type ContentQueue = components['schemas']['ContentQueue'];
export type ContentQueueSubject = ContentQueue['subjects'][number];
export type ContentGap = components['schemas']['ContentGap'];
export type ContentTask = components['schemas']['ContentTask'];
export type ContentTaskKind = components['schemas']['ContentTaskKind'];
export type TaskBook = components['schemas']['TaskBook'];
export type ContentTaskStage = components['schemas']['ContentTaskStage'];
export type ContentTaskInput = components['schemas']['ContentTaskInput'];
export type ContentTaskItem = components['schemas']['ContentTaskItem'];
export type ContentTeacher = components['schemas']['ContentTeacherList']['results'][number];

export const MIN_BRIEF = 10;
export const MAX_BRIEF = 1000;
export const MIN_CLOSING_REASON = 3;
export const MAX_CLOSING_REASON = 500;

export const STAGE_LABELS: Record<ContentTaskStage, string> = {
  assigned: 'Assigned',
  in_review: 'In review',
  changes_requested: 'Changes requested',
  published: 'Published',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

/** What each stage means for whoever reads the task. */
export const STAGE_HINTS: Record<ContentTaskStage, string> = {
  assigned: 'Nothing answers the task yet.',
  in_review: 'The item waits for Maple’s academic review before learners see it.',
  changes_requested: 'Maple’s reviewer returned the item; it is revised and submitted again from Your Submissions.',
  published: 'Approved and published for every Maple learner.',
  declined: 'The teacher declined the task.',
  cancelled: 'Maple cancelled the task.',
};

export function stageTone(stage: ContentTaskStage): BadgeTone {
  switch (stage) {
    case 'published':
      return 'good';
    case 'in_review':
      return 'info';
    case 'changes_requested':
      return 'warning';
    case 'assigned':
      return 'accent';
    default:
      return 'neutral';
  }
}

/** Whether a task still holds its gap: open and not yet published. */
export function isOpen(stage: ContentTaskStage): boolean {
  return stage === 'assigned' || stage === 'in_review' || stage === 'changes_requested';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A YYYY-MM-DD date in words: "Due 20 Dec 2026". */
export function dueLabel(due: string | null | undefined): string {
  if (!due) return 'No due date';
  const [y, m, d] = due.split('-').map(Number);
  return `Due ${d} ${MONTHS[m - 1] ?? ''} ${y}`;
}

const LEVEL_WORDS: Record<string, string> = {
  primary: 'Primary',
  lower_secondary: 'Lower Secondary',
  upper_secondary: 'Upper Secondary',
  a_level: 'A Level',
  adult: 'Adult',
};

/** The levels a teacher's application lists. */
export function levelsLabel(levels: readonly string[]): string {
  return levels.length ? levels.map((l) => LEVEL_WORDS[l] ?? l).join(', ') : 'Levels not given';
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * A subject's line in the queue: its gaps, how many a teacher is working on, and how many Maple writes itself. A subject
 * whose topics aren't recorded has nowhere to find a gap, which is not the same as none.
 */
export function subjectGapLine({ gaps, topics }: Pick<ContentQueueSubject, 'gaps' | 'topics'>): string {
  if (topics === 0) return 'No topics recorded yet';
  if (gaps.length === 0) return 'No gaps';
  const parts = [plural(gaps.length, 'gap')];
  const working = gaps.filter((g) => g.task).length;
  const maple = gaps.filter((g) => !g.assignable).length;
  if (working) parts.push(`${working} with a teacher`);
  if (maple) parts.push(`${maple} Maple writes`);
  return parts.join(' · ');
}

/** Who fills a kind no teacher is asked for: past-paper questions come from UNEB's papers, the rest Maple writes. */
export function whoFills(kind: ContentGap['kind']): string {
  return kind === 'paper_questions' ? 'added by Maple’s admins from UNEB past papers' : 'written by Maple’s admins';
}

/** What a gap leaves uncovered, and who is working on it (its stage shows beside it). */
export function gapDetail(gap: ContentGap): string {
  const parts = [gap.outcomes.length ? `Outcomes ${gap.outcomes.map((o) => o.code || '·').join(', ')} uncovered` : 'The whole topic'];
  if (!gap.assignable) parts.push(whoFills(gap.kind));
  if (gap.task) {
    parts.push(gap.task.assignee.name);
    if (gap.task.due_on) parts.push(dueLabel(gap.task.due_on));
  }
  return parts.join(' · ');
}

/** What a chapter task of each book is called. */
const BOOK_CHAPTER_LABELS: Record<Exclude<TaskBook, ''>, string> = {
  learners_book: 'Learner’s book chapter',
  teachers_guide: 'Teacher’s guide chapter',
};

/** A task's title: its kind, or the book it asks a chapter of, and its topic. */
export function taskTitle(task: Pick<ContentTask, 'kind' | 'topic'> & { book?: TaskBook }): string {
  return `${task.book ? BOOK_CHAPTER_LABELS[task.book] : KIND_LABELS[task.kind]} · ${task.topic.name}`;
}

/** A task's line for whoever assigned it. */
export function taskLine(task: ContentTask): string {
  return [`${task.class.name} ${task.subject.name}`, task.assignee.name, dueLabel(task.due_on)].join(' · ');
}

/** A task's line for its teacher. */
export function myTaskLine(task: ContentTask): string {
  return [`${task.class.name} ${task.subject.name}`, `from ${task.assigned_by_name || 'Maple'}`, dueLabel(task.due_on)].join(' · ');
}

/** Open tasks first, then closed ones, newest first within each. */
export function openTasksFirst(tasks: readonly ContentTask[]): ContentTask[] {
  return [...tasks].sort((a, b) => Number(isOpen(b.stage)) - Number(isOpen(a.stage)) || b.created_at.localeCompare(a.created_at));
}

interface TaskDraft {
  teacher: number | null;
  outcomes: readonly number[];
  brief: string;
  due: string;
  gapHasOutcomes: boolean;
  /** Today as YYYY-MM-DD. */
  today: string;
}

/** What stops a task being sent, in the API's terms; null when it can be. */
export function taskProblem(d: TaskDraft): string | null {
  const brief = d.brief.trim().length;
  const due = d.due.trim();
  if (d.teacher === null) return 'Choose a teacher.';
  if (d.gapHasOutcomes && d.outcomes.length === 0) return 'Choose the outcomes the teacher should cover.';
  if (brief < MIN_BRIEF || brief > MAX_BRIEF) return 'Say in 10 to 1,000 characters what the teacher should write.';
  if (!due) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due))) return 'Give the due date as YYYY-MM-DD.';
  return due < d.today ? 'The due date has gone by.' : null;
}

/** Why a task is declined or cancelled. */
export function reasonProblem(reason: string): string | null {
  const n = reason.trim().length;
  return n < MIN_CLOSING_REASON || n > MAX_CLOSING_REASON ? 'Say why in 3 to 500 characters.' : null;
}

/** The library types that answer each kind (they match the server's coverage kinds). */
const KIND_TYPES: Record<ContentTaskKind, readonly string[]> = {
  books: ['textbook', 'pdf', 'document'],
  notes: ['notes', 'revision', 'slides'],
  videos: ['video'],
  assignments: ['worksheet', 'assignment'],
  assessments: ['mock_exam'],
};

/** The library type that holds each book's chapters (they match the server's book types). */
const BOOK_TYPES: Record<Exclude<TaskBook, ''>, string> = { learners_book: 'textbook', teachers_guide: 'teacher_guide' };

/** The library type a task starts with: its book's own, or its kind's first. */
export function starterType(kind: ContentTaskKind, book: TaskBook = ''): string {
  return book ? BOOK_TYPES[book] : KIND_TYPES[kind][0];
}

/** Whether a library type answers a task: its book's own type for a chapter, else any of its kind's. */
export function fitsKind(kind: ContentTaskKind, contentType: string, book: TaskBook = ''): boolean {
  return book ? BOOK_TYPES[book] === contentType : KIND_TYPES[kind].includes(contentType);
}

/** Today as YYYY-MM-DD, in the device's day. */
export function todayISO(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Where what answers a task goes on the curriculum: the task's class, subject, topic and outcomes. */
export function taskPlacement(task: ContentTask): Placement {
  return {
    classLevel: task.class.id,
    subject: task.subject.id,
    topic: task.topic.id,
    outcomes: task.outcomes.map((o) => o.id),
    supplementary: false,
    supplementaryName: '',
  };
}
