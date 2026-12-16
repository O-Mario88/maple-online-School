/**
 * A topic's learning journey (the topic workspace's seven steps): read, watch, practise, apply, investigate, assess and
 * review, each counted from what is really on the topic and what the learner has done, and each opening the first
 * thing still to do. A step with nothing on the topic yet opens nothing and says so; nothing is invented to fill it.
 * The progress bar is 7c's learning activities measure for the topic, never a sum of the measures.
 */
import type { IconName } from '@/lib/icons';
import type { TopicProgress } from '@/lib/curriculum/progress';

import type { TopicPage } from './topic-workspace';

export type JourneyTarget =
  | { kind: 'resource'; id: string }
  | { kind: 'lesson' | 'exercise' | 'activity' | 'practical' | 'project'; id: number }
  | { kind: 'question'; index: number }
  | { kind: 'progress' };

export interface JourneyStep {
  key: 'read' | 'watch' | 'practise' | 'explore' | 'investigate' | 'assess' | 'review';
  number: number;
  title: string;
  detail: string;
  action: string;
  icon: IconName;
  /** What the learner has done, or why there is nothing yet. */
  status: string;
  complete: boolean;
  target: JourneyTarget | null;
}

type Progress = ReadonlyMap<string, number>;

interface Item {
  done: boolean;
  target: JourneyTarget;
}

const FINISHED = 100;
const HANDED_IN: ReadonlySet<string> = new Set(['submitted', 'returned', 'assessed']);
const WITH_FEEDBACK: ReadonlySet<string> = new Set(['returned', 'assessed']);
const PROJECT_HANDED_IN: ReadonlySet<string> = new Set(['final_submitted', 'completed']);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A counted step: how many are done, and the first still to do (or the first, when all are done). */
function counted(items: readonly Item[], verb: string, empty: string): Pick<JourneyStep, 'status' | 'complete' | 'target'> {
  if (items.length === 0) return { status: empty, complete: false, target: null };
  const done = items.filter((i) => i.done).length;
  const next = items.find((i) => !i.done) ?? items[0];
  return { status: `${done} of ${items.length} ${verb}`, complete: done === items.length, target: next.target };
}

const finished = (progress: Progress, id: string) => (progress.get(id) ?? 0) >= FINISHED;

function assessStep(page: TopicPage, measures: TopicProgress | undefined): Pick<JourneyStep, 'status' | 'complete' | 'target'> {
  const of = measures?.outcomes.of ?? page.outcomes.length;
  const assessed = measures ? measures.outcomes.demonstrating + measures.outcomes.developing + measures.outcomes.further_practice : 0;
  const parts = [measures && of > 0 ? `${assessed} of ${of} outcomes assessed` : '', page.questions.length > 0 ? plural(page.questions.length, 'past paper question') : ''].filter(Boolean);
  const target: JourneyTarget | null = page.questions.length > 0 ? { kind: 'question', index: 0 } : measures && of > 0 ? { kind: 'progress' } : null;
  return { status: parts.length > 0 ? parts.join(' · ') : 'Nothing to assess on this topic yet', complete: of > 0 && assessed === of, target };
}

function reviewStep(page: TopicPage, measures: TopicProgress | undefined): Pick<JourneyStep, 'status' | 'complete' | 'target'> {
  const feedback = [...page.activities, ...page.practicals].filter((a) => WITH_FEEDBACK.has(a.attempt_status)).length;
  const further = measures?.outcomes.further_practice ?? 0;
  if (feedback === 0 && further === 0) return { status: 'Feedback appears here once a teacher assesses your work', complete: false, target: null };
  const parts = [feedback > 0 ? plural(feedback, 'piece of work with feedback', 'pieces of work with feedback') : '', further > 0 ? plural(further, 'outcome to practise further', 'outcomes to practise further') : ''];
  return { status: parts.filter(Boolean).join(' · '), complete: further === 0, target: { kind: 'progress' } };
}

/** The seven steps of the topic's learning journey, from what is on it and what the learner has done. */
export function learningJourney(page: TopicPage, progress: Progress, measures: TopicProgress | undefined): JourneyStep[] {
  // The topic's chapter of Maple's learner's book (N6d) is read first, whether or not the topic also lists it.
  const chapter = page.chapter ? [page.chapter.id] : [];
  const others = page.resources.filter((r) => r.content_type !== 'video' && !chapter.includes(r.id)).map((r) => r.id);
  const reading = [...chapter, ...others].map((id): Item => ({ done: finished(progress, id), target: { kind: 'resource', id } }));
  const watching: Item[] = [
    ...page.lessons.map((l): Item => ({ done: l.done, target: { kind: 'lesson', id: l.id } })),
    ...page.resources.filter((r) => r.content_type === 'video').map((r): Item => ({ done: finished(progress, r.id), target: { kind: 'resource', id: r.id } })),
  ];
  const practice = page.exercises.map((e): Item => ({ done: e.attempts > 0, target: { kind: 'exercise', id: e.id } }));
  const applying = page.activities.map((a): Item => ({ done: HANDED_IN.has(a.attempt_status), target: { kind: 'activity', id: a.id } }));
  const investigating: Item[] = [
    ...page.practicals.map((a): Item => ({ done: HANDED_IN.has(a.attempt_status), target: { kind: 'practical', id: a.id } })),
    ...page.projects.map((p): Item => ({ done: PROJECT_HANDED_IN.has(p.team_status), target: { kind: 'project', id: p.id } })),
  ];
  return [
    { key: 'read', number: 1, title: 'Understand the concepts', detail: 'Digital textbook and class notes', action: 'Read', icon: 'book', ...counted(reading, 'read', 'Nothing to read on this topic yet') },
    { key: 'watch', number: 2, title: 'Learn through examples', detail: 'Recorded lessons and demonstrations', action: 'Watch', icon: 'play', ...counted(watching, 'watched', 'No recorded lessons on this topic yet') },
    { key: 'practise', number: 3, title: 'Build your understanding', detail: 'Guided exercises and practice', action: 'Practise', icon: 'edit', ...counted(practice, 'tried', 'No exercises on this topic yet') },
    { key: 'explore', number: 4, title: 'Apply your knowledge', detail: 'Real-life scenarios in Activities of Integration', action: 'Explore', icon: 'bulb', ...counted(applying, 'handed in', 'No Activity of Integration on this topic yet') },
    { key: 'investigate', number: 5, title: 'Investigate and create', detail: 'Practical work and project work', action: 'Start', icon: 'flask', ...counted(investigating, 'handed in', 'No practical or project on this topic yet') },
    { key: 'assess', number: 6, title: 'Demonstrate your learning', detail: 'Competency-based assessment of the topic’s outcomes', action: 'Assess', icon: 'target', ...assessStep(page, measures) },
    { key: 'review', number: 7, title: 'Review and improve', detail: 'Teacher feedback and recommended revision', action: 'Review', icon: 'chat', ...reviewStep(page, measures) },
  ];
}

/** The topic's planned learning activities handed in, as a share; null when the topic has none planned. */
export function journeyProgress(measures: TopicProgress | undefined): { share: number; line: string } | null {
  if (!measures || measures.activities.of === 0) return null;
  const share = measures.activities.done / measures.activities.of;
  return { share, line: `${Math.round(share * 100)}% of planned learning activities completed` };
}
