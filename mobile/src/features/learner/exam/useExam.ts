import { useEffect, useState } from 'react';

import type { Picture } from '@/components/picture';
import { type AnswerSheet, domainIdentifiers, tally } from '@/lib/exam';

/** One objective question: its options and the right one, the worked steps, the official scheme and the topic it tests. */
export interface Question {
  n: number;
  text: string;
  figure?: Picture | null;
  /** What the figure shows, for screen readers. */
  figureLabel?: string;
  options: readonly string[];
  answer: number;
  steps: readonly { label: string; math: string }[];
  scheme: { award: string; answer: string; notes: readonly string[] };
  topic: { title: string; meta: string };
  /** The NCDC learning domain the question assesses. */
  domain: 'knowledge' | 'skills';
  /** The answer in one line. */
  summary: string;
  /** The teacher's filmed walkthrough; left out where none was filmed. */
  walkthrough?: { seconds: number; caption: string; board: boolean };
}

/** A paper in the exam simulator: how it is named, its countdown, its sections and questions, and where the learner starts. */
export interface Exam {
  id: string;
  crumbs: readonly string[];
  phoneCrumbs: readonly string[];
  title: string;
  phoneTitle: string;
  sub: string;
  secondsLeft: number;
  sections: readonly { key: string; title: string; sub: string }[];
  /** Who filmed the walkthroughs, and the video's still; left out where there are none. */
  teacher?: string;
  video?: Picture;
  questions: readonly Question[];
  start: AnswerSheet;
}

const TICK_MS = 1000;

/** The simulator's live state: the countdown, the answer sheet, flags, the open question and submission. */
export function useExam(exam: Exam) {
  const [left, setLeft] = useState(exam.secondsLeft);
  const [current, setCurrent] = useState(exam.start.current);
  const [answers, setAnswers] = useState<Readonly<Record<number, number>>>(exam.start.answers);
  const [flagged, setFlagged] = useState<readonly number[]>(exam.start.flagged);
  const [section, setSection] = useState(exam.sections[0].key);
  const [submitted, setSubmitted] = useState(false);
  const done = submitted || left <= 0;

  useEffect(() => {
    if (done) return;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), TICK_MS);
    return () => clearInterval(id);
  }, [done]);

  const total = exam.questions.length;
  const q = exam.questions[current - 1];
  const sheet: AnswerSheet = { current, answers, flagged };
  return {
    left,
    done,
    q,
    total,
    sheet,
    section,
    setSection,
    marks: tally(exam.questions, answers),
    domains: domainIdentifiers(exam.questions, answers),
    go: (n: number) => setCurrent(Math.min(total, Math.max(1, n))),
    choose: (option: number) => {
      if (!done) setAnswers((a) => ({ ...a, [current]: option }));
    },
    toggleFlag: () => setFlagged((f) => (f.includes(current) ? f.filter((n) => n !== current) : [...f, current])),
    submit: () => setSubmitted(true),
  };
}

export type ExamState = ReturnType<typeof useExam>;
