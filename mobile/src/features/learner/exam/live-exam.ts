/**
 * A practice paper from the API (GET /api/v1/learner/practice-papers/{id}/) as the exam simulator's exam:
 * named and laid out as the API names it (under its curriculum and class, with all its sections), with the
 * teacher's walkthroughs where they were filmed. A sitting the learner left part-way is picked up where they
 * left it; otherwise a sitting starts fresh on question 1 with the paper's full time. The server keeps each
 * question's solution until the learner answers it, so those questions start locked.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';

import { dayMonthYear, designClock, schoolDay, shortDate } from '@/lib/format/dates';

import { attemptWhen, withdrawnWords } from './past-papers';
import type { Exam, Question, Solution } from './useExam';

type ApiPaper = components['schemas']['PracticePaper'];
type ApiQuestion = ApiPaper['questions'][number];
type ApiSat = components['schemas']['PracticeSat'];
type ApiSolution = components['schemas']['PracticeSolution'];

const served = (base: string, url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);

const count = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;
/** 0 where the section's questions are worth different marks. */
const marksEach = (n: number) => (n === 0 ? 'marks by question' : `${n} ${n === 1 ? 'mark' : 'marks'} each`);

/** "Sat 2 Jan, 1:00 PM", or "16 Jan 2027" where only the day is known. */
export const opensWords = (on: string): string => (on.includes('T') ? `${shortDate(on)}, ${designClock(on)}` : dayMonthYear(on));

/** When a set paper's solutions open: as it closes, or on a later day another teacher's setting of it waits for. */
export function solutionsOpen(set: ApiPaper['set']): string | null {
  const closes = set?.assignment?.closes_at;
  const day = set?.solutions_open_on ?? null;
  return closes && (!day || schoolDay(closes) >= day) ? closes : day;
}

/** Stands in for a solution the server keeps until the question is answered: no option is right, nothing is shown. */
const LOCKED: Solution = { answer: -1, summary: '', steps: [], scheme: { award: '', answer: '', notes: [] } };

/** A solution from the API, as the exam simulator's question carries it. */
export function solutionFrom(s: ApiSolution): Solution {
  return { answer: s.answer, summary: s.summary, steps: s.steps, scheme: s.scheme, guide: s.guide, ...(s.walkthrough ? { walkthrough: s.walkthrough } : {}) };
}

function questionFrom(q: ApiQuestion, base: string): Question {
  return {
    n: q.n,
    text: q.text,
    figure: served(base, q.figure_url),
    figureLabel: q.figure_label,
    kind: q.kind,
    marks: q.marks,
    options: q.options,
    topic: q.topic,
    domain: q.domain,
    ...(q.solution ? solutionFrom(q.solution) : LOCKED),
  };
}

/** What a timed mock says under its title, in place of the paper's line. */
const MOCK_SUB = 'Timed mock. Your marks and the solutions open when you submit.';

/** When the marks come: at once, or once a teacher has marked what is written. */
const marksWhen = (exam: Exam): string =>
  exam.teacherMarks && exam.questions.some((q) => q.kind === 'written') ? 'Your result comes once your teacher has marked it' : 'Your marks open when you submit';

/** The exam as a timed mock with this many seconds left; opensOn is the day its solutions open, where that is not on submitting. */
export function asMock(exam: Exam, secondsLeft: number, opensOn?: string | null): Exam {
  const sub = opensOn ? `${exam.untimed ? 'Set by your teacher.' : 'Timed mock.'} ${marksWhen(exam)}, and the solutions ${opensOn.includes('T') ? 'at' : 'on'} ${opensWords(opensOn)}.` : MOCK_SUB;
  return { ...exam, mode: 'mock', opensOn, sub: exam.sample ? `Sample paper. ${sub}` : sub, secondsLeft };
}

/** The exam from the API's paper; its figures are served from base. */
export function examFromPaper(p: ApiPaper, base: string): Exam {
  const video = served(base, p.video_url);
  const exam: Exam = {
    id: String(p.id),
    ...(p.label === 'sample' ? { sample: true } : {}),
    ...(p.label === 'official_uneb' ? { official: true } : {}),
    ...(p.set?.assignment ? { teacherMarks: true, untimed: !p.set.assignment.timed } : {}),
    ...(p.set ? { once: true } : {}),
    crumbs: p.crumbs,
    phoneCrumbs: p.phone_crumbs,
    title: p.heading,
    phoneTitle: p.phone_heading,
    sub: p.sub,
    secondsLeft: p.resume?.seconds_left ?? p.minutes * 60,
    sections: p.sections.map((s) => ({ key: s.key, title: s.title, sub: `${count(s.questions)} • ${marksEach(s.marks)}` })),
    ...(p.teacher ? { teacher: p.teacher } : {}),
    ...(video ? { video } : {}),
    questions: p.questions.map((q) => questionFrom(q, base)),
    locked: p.questions.filter((q) => !q.solution).map((q) => q.n),
    start: p.resume
      ? { current: p.resume.current, answers: { ...p.resume.answers, ...p.resume.written }, flagged: p.resume.flagged }
      : { current: 1, answers: {}, flagged: [] },
  };
  return p.resume?.mode === 'mock' ? asMock(exam, exam.secondsLeft, solutionsOpen(p.set)) : exam;
}

/** A sitting opened again: the learner's own answers, with whatever marks and solutions are open to them. */
export function examFromSitting({ paper, attempt, answers, written, solutions_open_on }: ApiSat, base: string): Exam {
  const exam = examFromPaper({ ...paper, resume: null, set: null }, base);
  const graded = attempt.written === 0 && paper.questions.some((q) => q.kind === 'written');
  const on = attemptWhen(attempt.at);
  const got = attempt.score === null || attempt.to_mark ? '' : `${attempt.score} of ${attempt.out_of}${attempt.written > 0 ? ' multiple choice' : ' marks'}`;
  const finished = `Finished${on ? ` ${on}` : ''}.`;
  const lost = attempt.answered > 0 && Object.keys(answers).length + Object.keys(written).length === 0 ? 'Which answers you chose was not kept.' : '';
  const gave = graded && got ? `Your teacher gave you ${got}.` : '';
  return {
    ...exam,
    mode: attempt.mode,
    sub: attempt.withdrawn ? withdrawnWords(attempt) : [finished, gave, lost].filter(Boolean).join(' '),
    secondsLeft: 0,
    teacherMarks: attempt.to_mark || graded,
    start: { current: 1, answers: { ...answers, ...written }, flagged: [] },
    finished: {
      says: gave,
      label: attempt.completed ? (got ? `Submitted • ${got}` : 'Submitted') : 'Not submitted',
      held: solutions_open_on && attempt.correct !== null ? { correct: attempt.correct, opensOn: solutions_open_on } : null,
    },
  };
}

/** The exam opened on the question its address names, with what the learner had done; unchanged where it has none such. */
export function openedAt(exam: Exam, param: string | string[] | undefined): Exam {
  const n = typeof param === 'string' ? Number(param) : NaN;
  return exam.questions[n - 1]?.n === n ? { ...exam, start: { ...exam.start, current: n } } : exam;
}

/** Which paper /learn/paper opens: the one its address names, else the newest; null when there are none. */
export function paperToOpen(param: string | string[] | undefined, papers: readonly { id: number }[]): number | null {
  const raw = Array.isArray(param) ? param[0] : param;
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : 0;
  if (id > 0) return id;
  return papers[0]?.id ?? null;
}
