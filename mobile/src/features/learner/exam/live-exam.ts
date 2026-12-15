/**
 * A practice paper from the API (GET /api/v1/learner/practice-papers/{id}/) as the exam simulator's exam:
 * named and laid out the way the design names its sample paper. Maple keeps no teacher walkthroughs, so the
 * exam has no walkthrough or teacher. Attempts go to the learner's practice record, but a new sitting starts
 * fresh on question 1.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';

import type { Exam, Question } from './useExam';

type ApiPaper = components['schemas']['PracticePaper'];
type ApiQuestion = ApiPaper['questions'][number];

const served = (base: string, url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);

const count = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;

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
  };
}

/** The exam from the API's paper; its figures are served from base. */
export function examFromPaper(p: ApiPaper, base: string): Exam {
  return {
    id: String(p.id),
    crumbs: ['Past Papers', `${p.exam} ${p.subject_name}`, `${p.year} ${p.paper}`, p.section],
    phoneCrumbs: ['Past Papers', `${p.exam} ${p.subject_short} ${p.year}`],
    title: p.title,
    phoneTitle: p.short_title,
    sub: p.sub,
    secondsLeft: p.minutes * 60,
    sections: [{ key: p.section, title: p.section, sub: `${count(p.questions.length)} • 1 mark each` }],
    questions: p.questions.map((q) => questionFrom(q, base)),
    start: { current: 1, answers: {}, flagged: [] },
  };
}

/** Which paper /learn/paper opens: the one its address names, else the newest; null when there are none. */
export function paperToOpen(param: string | string[] | undefined, papers: readonly { id: number }[]): number | null {
  const raw = Array.isArray(param) ? param[0] : param;
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : 0;
  if (id > 0) return id;
  return papers[0]?.id ?? null;
}
