/**
 * The library's recommendations (Edwin's audit, P2, 25 Dec 2026). Each answers three questions: why should I study
 * this, what will I do, and how will I know I have improved. Teachers' study tasks
 * (/api/v1/learner/study-recommendations/) come first in their ranked order, then the topics the learner's marked
 * work shows as weak (/api/v1/library/study-next/), with the library's books for them. It is plain matching, never
 * AI, and a learner is never shown a mark or an average here.
 */
import type { components } from '@/lib/api/schema';
import type { StudyTopic } from '@/lib/ops/queries';

type StudyPlan = components['schemas']['StudyPlan'];
type StudyItem = components['schemas']['StudyPlanItem'];

/** The most recommendations the library shows at once. */
const MAX_CARDS = 6;
/** The most books a weak topic lists. */
const MAX_STEPS = 3;
const WATCHED: readonly string[] = ['video', 'recording', 'live_session'];

export interface StudyCard {
  /** "rec-12" for a teacher's task, "weak-<subject>-<topic>" for a weak topic. */
  id: string;
  /** Who or what recommends it: "Recommended by Ms. Achieng", "Practise a weak topic". */
  label: string;
  title: string;
  /** Its subject, and the skill when a teacher named one. */
  context: string;
  why: string;
  steps: readonly string[];
  /** How the learner will know they have improved, when the teacher said. */
  check?: string;
  /** About how long it takes, when the teacher said. */
  minutes?: number;
  /** Where Start opens it inside Maple, when it is not a library book. */
  link?: string;
  /** The library book it opens, which the learner can also save for later. */
  bookId?: string;
  /** A teacher made it required. */
  required?: boolean;
}

const names = (list: readonly string[]) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

function fromTask(it: StudyItem, known: ReadonlySet<string>): StudyCard {
  const teachers = names(it.teachers.map((t) => t.name).filter(Boolean));
  const note = it.teachers.map((t) => t.note.trim()).find(Boolean);
  const book = it.resource.content_item;
  return {
    id: it.id,
    label: teachers ? `Recommended by ${teachers}` : 'Recommended by your teacher',
    title: it.resource.pages ? `${it.resource.title}, pages ${it.resource.pages}` : it.resource.title,
    context: it.skill ? `${it.subject} · ${it.skill}` : it.subject,
    // The teacher's own words first: the API's reason is written from the task's fields and repeats the check.
    why: note || it.why.trim() || it.goal,
    steps: it.steps,
    check: it.criterion || undefined,
    minutes: it.effort_minutes > 0 ? it.effort_minutes : undefined,
    link: it.resource.link || undefined,
    bookId: book && known.has(book) ? book : undefined,
    required: it.required,
  };
}

function fromWeakTopic(t: StudyTopic, covered: ReadonlySet<string>, known: ReadonlySet<string>): StudyCard | null {
  const items = t.items.filter((i) => !covered.has(i.id)).slice(0, MAX_STEPS);
  if (items.length === 0) return null;
  return {
    id: `weak-${t.subject}-${t.topic}`,
    label: 'Practise a weak topic',
    title: t.topic,
    context: t.subject,
    why: `Your recent marked work shows ${t.topic} needs more practice.`,
    steps: items.map((i) => `${WATCHED.includes(i.type) ? 'Watch' : 'Read'} ${i.title}`),
    bookId: items.find((i) => known.has(i.id))?.id,
  };
}

/** The recommendations to show, teachers' first; `known` holds the books the library has. */
export function studyCards(study: StudyPlan | undefined, weak: readonly StudyTopic[] | undefined, known: ReadonlySet<string>): StudyCard[] {
  const ranked = study ? [study.next_action, ...study.alternatives, ...study.week].filter((it): it is StudyItem => it != null) : [];
  const tasks = [...new Map(ranked.map((it) => [it.id, it])).values()];
  const covered = new Set(tasks.map((it) => it.resource.content_item).filter((id): id is string => Boolean(id)));
  const cards = [...tasks.map((it) => fromTask(it, known)), ...(weak ?? []).map((t) => fromWeakTopic(t, covered, known)).filter((c): c is StudyCard => c != null)];
  return cards.slice(0, MAX_CARDS);
}
