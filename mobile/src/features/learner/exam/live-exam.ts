/**
 * A practice paper from the API (GET /api/v1/learner/practice-papers/{id}/) as the exam simulator's exam:
 * named and laid out as the API names it (under its curriculum and class, with all its sections), with the
 * teacher's walkthroughs where they were filmed. A sitting the learner left part-way is picked up where they
 * left it; otherwise a sitting starts fresh on question 1 with the paper's full time.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';

import type { Exam, Question } from './useExam';

type ApiPaper = components['schemas']['PracticePaper'];
type ApiQuestion = ApiPaper['questions'][number];

const served = (base: string, url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);

const count = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;
const marksEach = (n: number) => `${n} ${n === 1 ? 'mark' : 'marks'} each`;

function questionFrom(q: ApiQuestion, base: string): Question {
  return {
    n: q.n,
    text: q.text,
    figure: served(base, q.figure_url),
    figureLabel: q.figure_label,
    options: q.options,
    answer: q.answer,
    steps: q.steps,
    scheme: q.scheme,
    topic: q.topic,
    domain: q.domain,
    summary: q.summary,
    ...(q.walkthrough ? { walkthrough: q.walkthrough } : {}),
  };
}

/** The exam from the API's paper; its figures are served from base. */
export function examFromPaper(p: ApiPaper, base: string): Exam {
  const video = served(base, p.video_url);
  return {
    id: String(p.id),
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
    start: p.resume
      ? { current: p.resume.current, answers: Object.fromEntries(Object.entries(p.resume.answers).map(([n, o]) => [Number(n), o])), flagged: p.resume.flagged }
      : { current: 1, answers: {}, flagged: [] },
  };
}

/** Which paper /learn/paper opens: the one its address names, else the newest; null when there are none. */
export function paperToOpen(param: string | string[] | undefined, papers: readonly { id: number }[]): number | null {
  const raw = Array.isArray(param) ? param[0] : param;
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : 0;
  if (id > 0) return id;
  return papers[0]?.id ?? null;
}
