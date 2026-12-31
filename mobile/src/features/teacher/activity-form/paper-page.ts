/**
 * A past paper as the activity form sets it: which paper, how it is taken, and when it is open. The rest of the form
 * (tasks, guidance, criteria) is the paper's own, so the form asks for none of it.
 */
import { duration } from '@/features/learner/exam/past-papers';
import { dayLabel, type Moment, momentIso, momentOf } from '@/features/teacher/squads/squad-sessions';
import type { components } from '@/lib/api/schema';
import { PAPER_LABEL_NAMES } from '@/lib/curriculum/alignment';
import { designClock, schoolDay } from '@/lib/format/dates';

import type { Check, Choice, Draft, FormProblem } from './form-page';

export type ApiPaper = components['schemas']['ActivityFormChoices']['papers'][number];
export type StoredPaper = components['schemas']['Assessment'];

/** What the teacher chose of the paper. */
export interface PaperChoice {
  /** The paper, by id; '' for none yet. */
  readonly paper: string;
  /** Taken once in the paper's own minutes; otherwise whenever the learner likes until it closes. */
  readonly timed: boolean;
  readonly opens: Moment;
  readonly closes: Moment;
}

/** The paper's part of the form: what is chosen, and the papers of the class to choose from. */
export interface PaperPart {
  readonly choice: PaperChoice;
  readonly papers: readonly ApiPaper[];
  /** False while the class's papers are being read. */
  readonly read: boolean;
  readonly change: (patch: Partial<PaperChoice>) => void;
  /** The teacher's classes, for uploading a paper; none in the sample. */
  readonly classes?: readonly components['schemas']['ActivityFormClass'][];
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const USUAL_OPENS = '09:00';
const USUAL_CLOSES = '13:00';

const at = (m: Moment): number => Date.parse(momentIso(m));
const daysOn = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** A paper usually opens the next morning, and closes at one. */
export function emptyPaper(now: Date): PaperChoice {
  const day = daysOn(schoolDay(now), 1);
  return { paper: '', timed: true, opens: { day, time: USUAL_OPENS }, closes: { day, time: USUAL_CLOSES } };
}

export const paperOf = (part: Pick<PaperPart, 'choice' | 'papers'>): ApiPaper | undefined => part.papers.find((p) => String(p.id) === part.choice.paper);

export const paperChoices = (papers: readonly ApiPaper[]): readonly Choice[] => papers.map((p) => ({ key: String(p.id), label: `${p.name} · ${PAPER_LABEL_NAMES[p.label]}` }));

export type Way = 'timed' | 'untimed';
export const waysToTake = (paper: ApiPaper | undefined): readonly { readonly key: Way; readonly label: string }[] => [
  { key: 'timed', label: paper ? `Timed mock, ${duration(paper.minutes)}` : 'Timed mock' },
  { key: 'untimed', label: 'At any time until it closes' },
];

/** "Sat, 2 Jan, 9:00 AM to 1:00 PM", and the second day too where it closes on another. */
export function openWords(opens: Moment, closes: Moment): string {
  const until = `${closes.day === opens.day ? '' : `${dayLabel(closes.day)}, `}${designClock(momentIso(closes))}`;
  return `${dayLabel(opens.day)}, ${designClock(momentIso(opens))} to ${until}`;
}

/** The choice after a change. Moving the day it opens moves the day it closes with it. */
export function movedPaper(was: PaperChoice, patch: Partial<PaperChoice>): PaperChoice {
  const next = { ...was, ...patch };
  if (!patch.opens || patch.closes || patch.opens.day === was.opens.day) return next;
  const days = Math.round((Date.parse(patch.opens.day) - Date.parse(was.opens.day)) / DAY_MS);
  return { ...next, closes: { ...was.closes, day: daysOn(was.closes.day, days) } };
}

/** What is wrong with when it is open; '' when nothing is. */
export function openProblem({ choice, papers }: Pick<PaperPart, 'choice' | 'papers'>, now: Date): string {
  const minutes = choice.timed ? (paperOf({ choice, papers })?.minutes ?? 0) : 0;
  if (at(choice.closes) <= at(choice.opens)) return 'The paper closes after it opens.';
  if (at(choice.closes) <= now.getTime()) return 'Choose a closing time that is still to come.';
  if (at(choice.closes) - at(choice.opens) < minutes * MINUTE_MS) return `The paper takes ${duration(minutes)}. Keep it open for at least that long.`;
  return '';
}

type Part = Pick<PaperPart, 'choice' | 'papers'>;

export function paperProblems(d: Draft, part: Part, now: Date = new Date()): readonly FormProblem[] {
  const open = openProblem(part, now);
  return [...(d.title.trim() ? [] : ['Give the paper a title.']), ...(d.classId && d.subject ? [] : ['Choose the class and subject.']), ...(paperOf(part) ? [] : ['Choose the past paper.']), ...(open ? [open] : [])].map((says) => ({ tab: 'details', says }));
}

const several = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "15 questions, 5 of them written". */
export const questionsSay = (p: ApiPaper): string => `${several(p.questions, 'question')}${p.written > 0 ? `, ${p.written} of them written` : ''}`;

export function paperChecks(d: Draft, part: Part, now: Date = new Date()): readonly Check[] {
  const paper = paperOf(part);
  const open = openProblem(part, now);
  const check = (name: string, wrong: string, done: string): Check => ({ name, tab: 'details', state: wrong ? 'todo' : 'done', says: wrong || done });
  return [
    check('Title', d.title.trim() ? '' : 'Give the paper a title.', d.title.trim()),
    check('Class', d.classId && d.subject ? '' : 'Choose the class and subject.', 'Everyone in the class'),
    check('Past paper', paper ? '' : 'Choose the past paper.', paper ? `${paper.name} · ${several(paper.marks, 'mark')}` : ''),
    check('Open from and until', open, openWords(part.choice.opens, part.choice.closes)),
    check('Marking', '', paper && paper.written > 0 ? `Maple marks the multiple choice. You mark ${several(paper.written, 'written answer')} for each learner.` : 'Maple marks every answer.'),
  ];
}

/** What the teacher is told once it is set. */
export function paperSetSays({ opens }: PaperChoice, now: Date = new Date()): string {
  return at(opens) > now.getTime() ? `Published. Learners can start it on ${dayLabel(opens.day)} at ${designClock(momentIso(opens))}.` : 'Published. Learners can start it now.';
}

/** The class ids work is kept with. */
export interface SetFor {
  readonly class_ids: readonly number[];
  readonly school_class_ids: readonly number[];
}

const idList = (raw: unknown): readonly number[] => (Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number') : []);

export const setFor = (work: StoredPaper): SetFor => ({ class_ids: idList(work.builder_config?.class_ids), school_class_ids: idList(work.builder_config?.school_class_ids) });

/** A stored paper as the form chose it. */
export function choiceOf(work: StoredPaper, now: Date): PaperChoice {
  const usual = emptyPaper(now);
  if (!work.paper) return usual;
  return {
    paper: String(work.paper.id),
    timed: work.paper.timed,
    opens: work.paper.opens_at ? momentOf(work.paper.opens_at) : usual.opens,
    closes: work.due_at ? momentOf(work.due_at) : usual.closes,
  };
}

/** What a save sends. A draft whose closing time has gone by keeps no time: the server refuses one that has passed. */
export function paperBody(title: string, choice: PaperChoice, to: SetFor, publish: boolean, now: Date): components['schemas']['NewAssessment'] {
  const gone = at(choice.closes) <= now.getTime();
  return {
    title: title.trim(),
    // The server words the instructions, and says how it counts, from the paper and how it is taken.
    instructions: '',
    type: choice.timed ? 'test' : 'assignment',
    is_published: publish,
    ...(publish || !gone ? { due_at: momentIso(choice.closes) } : {}),
    paper: { id: Number(choice.paper), timed: choice.timed, opens_at: momentIso(choice.opens) },
    builder_config: { format: 'past_paper', class_ids: [...to.class_ids], school_class_ids: [...to.school_class_ids] },
  };
}
