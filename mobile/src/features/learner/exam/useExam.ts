import { useEffect, useMemo, useState } from 'react';

import type { Picture } from '@/components/picture';
import { type Answer, type Answers, type AnswerSheet, domainIdentifiers, isAnswered, tally } from '@/lib/exam';
import type { DeviceCopy } from '@/lib/work/device-copy';

import { answersOnDevice, type KeptAnswers, useMockAnswers } from './useMockAnswers';

/** One question: its options and the right one, or how what is written is marked, the worked steps, the official scheme and the topic it tests. */
export interface Question {
  n: number;
  text: string;
  figure?: Picture | null;
  /** What the figure shows, for screen readers. */
  figureLabel?: string;
  /** Written: answered in the learner's own words, with no options. Multiple choice when left out. */
  kind?: 'choice' | 'written';
  /** What it is worth; 1 when left out. */
  marks?: number;
  /** What earns each mark of a written question, once its solution is open. */
  guide?: readonly { says: string; marks: number }[];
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
  /** A timed mock keeps marks and solutions closed until it is submitted; otherwise the paper is practice. */
  mode?: 'practice' | 'mock';
  /** A paper written to show Maple, not an examining body's. */
  sample?: boolean;
  /** UNEB's own paper, recorded with its source and permission; only then is its scheme called official. */
  official?: boolean;
  /** The day a timed paper's solutions open, where that is later than submitting it. */
  opensOn?: string | null;
  /** The learner's teacher set it, and marks what is written. */
  teacherMarks?: boolean;
  /** It was set with no time limit of its own, only a closing time. */
  untimed?: boolean;
  /** It was set to be sat once. */
  once?: boolean;
  /** A sitting opened again: over, with what it got. */
  finished?: Finished;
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
  /** Questions whose solution the server still keeps: their answer, working, scheme and walkthrough are placeholders. */
  locked?: readonly number[];
}

/** What a question's solution adds once it is open: the right option, the working, the scheme and any walkthrough. */
export type Solution = Pick<Question, 'answer' | 'summary' | 'steps' | 'scheme' | 'walkthrough' | 'guide'>;

/** Marks one answer on the server: the answer it kept (the first, where it was answered before) and the solution, null in a mock. */
export type MarkAnswer = (n: number, answer: Answer) => Promise<{ answer: Answer; solution: Solution | null }>;

/** The marks of a paper whose solutions wait for a day: its teacher set it to be timed and it is not yet due. */
export interface HeldResult {
  correct: number;
  opensOn: string;
}

/** How a sitting opened again stands. */
export interface Finished {
  /** The line over the marks and answers: what the learner got, or that Maple withdrew the paper. */
  says: string;
  /** What the Submit button's place says. */
  label: string;
  held: HeldResult | null;
}

const TICK_MS = 1000;

/**
 * The simulator's live state: the countdown, the answer sheet, flags, the open question and submission.
 * A chosen option is only picked; Check Answer submits it to the sheet, where it is marked and final. The
 * worked solution and scheme open once the open question is checked, or once the paper is submitted. On a live
 * paper, `markAnswer` has the server mark each answer and send the solution it kept back until then.
 * In a timed mock a chosen option goes straight on the sheet and may be changed; nothing is marked until the end.
 * `copy` is where the device keeps a mock's answers that Maple does not have yet.
 */
export function useExam(exam: Exam, markAnswer?: MarkAnswer, copy?: DeviceCopy<KeptAnswers>) {
  // Both are the sitting's own: the paper read again after it is submitted no longer says it was a mock.
  const [mock] = useState(exam.mode === 'mock');
  const [teacherMarks] = useState(exam.teacherMarks === true);
  const [once] = useState(exam.once === true);
  const [untimed] = useState(exam.untimed === true);
  const [endsAt] = useState(() => Date.now() + exam.secondsLeft * TICK_MS);
  const [left, setLeft] = useState(exam.secondsLeft);
  const [current, setCurrent] = useState(exam.start.current);
  const [found] = useState(() => (mock ? answersOnDevice(copy?.read() ?? null, exam, endsAt) : {}));
  const [answers, setAnswers] = useState<Answers>({ ...exam.start.answers, ...found });
  const [late, setLate] = useState(0);
  const [picked, setPicked] = useState<Answers>({});
  const [flagged, setFlagged] = useState<readonly number[]>(exam.start.flagged);
  const [section, setSection] = useState(exam.sections[0].key);
  const [submitted, setSubmitted] = useState(exam.finished !== undefined);
  const [opened, setOpened] = useState<Readonly<Record<number, Solution>>>({});
  const [held, setHeld] = useState<HeldResult | null>(exam.finished?.held ?? null);
  const [marking, setMarking] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);
  const done = submitted || left <= 0;
  const questions = useMemo(() => exam.questions.map((x) => (opened[x.n] ? { ...x, ...opened[x.n] } : x)), [exam.questions, opened]);
  const isLocked = (n: number) => !opened[n] && (exam.locked ?? []).includes(n);
  const marked = !mock || (done && exam.questions.every((x) => !isLocked(x.n)));
  const { waiting, onDevice, choose: sendMockAnswer, settle } = useMockAnswers({ found, endsAt, done, send: mock ? markAnswer : undefined, copy: mock ? copy : undefined });

  useEffect(() => {
    if (done) return;
    const id = setInterval(() => setLeft((s) => Math.max(0, mock ? Math.ceil((endsAt - Date.now()) / TICK_MS) : s - 1)), TICK_MS);
    return () => clearInterval(id);
  }, [done, mock, endsAt]);

  const total = questions.length;
  const q = questions[current - 1];
  const sheet: AnswerSheet = { current, answers, flagged };
  const checked = !mock && isAnswered(answers[current]);
  const written = questions.filter((x) => x.kind === 'written').length;
  const keepMockAnswer = (n: number, answer: Answer) => {
    setAnswers((a) => ({ ...a, [n]: answer }));
    if (markAnswer) sendMockAnswer(n, answer);
  };
  return {
    /** Whether this is a timed mock. */
    mock,
    /** Whether the scheme is UNEB's own. */
    official: exam.official === true,
    /** The day the solutions open, where that is later than submitting. */
    opensOn: held?.opensOn ?? exam.opensOn ?? null,
    /** Whether marks may be shown: always in practice, and once a mock is submitted and its solutions have come. */
    marked,
    /** The marks given while the solutions still wait for their day; null otherwise. */
    held,
    /** How the sitting stands where it was opened again after it was over. */
    finished: exam.finished ?? null,
    left,
    done,
    q,
    /** Every question's number, in order. */
    questions: questions.map((x) => x.n),
    total,
    /** How many questions are answered in writing, and how many are multiple choice, which Maple marks. */
    written,
    choices: total - written,
    /** Whether the learner's teacher marks what is written; otherwise they compare it with the guide themselves. */
    teacherMarks,
    /** Whether it may be sat only once, and whether it has only a closing time. */
    once,
    untimed,
    sheet,
    section,
    setSection,
    /** What is picked or written on the open question and not yet checked. */
    picked: checked ? undefined : picked[current],
    /** Whether the open question's answer has been checked. */
    checked,
    /** Whether the open question's worked solution and scheme may be shown: checked or over, and sent by the server. */
    revealed: (mock ? marked : checked || done) && !isLocked(current),
    /** Whether the server is marking the open question's answer. */
    marking,
    /** Whether the server could not mark the last answer checked; it may be checked again. */
    markFailed,
    /** A mock's answers that could not be sent yet, and whether the device has them. */
    waiting,
    onDevice,
    /** How many answers reached Maple too late to be marked. */
    late,
    marks: tally(questions, answers),
    domains: domainIdentifiers(questions, answers),
    go: (n: number) => {
      setMarkFailed(false);
      setCurrent(Math.min(total, Math.max(1, n)));
    },
    choose: (option: Answer) => {
      if (mock) {
        if (!done) keepMockAnswer(current, option);
        return;
      }
      if (!done && !checked && !marking) setPicked((p) => ({ ...p, [current]: option }));
    },
    check: async () => {
      const n = current;
      const option = picked[n];
      if (done || checked || marking || !isAnswered(option)) return;
      if (!markAnswer) {
        setAnswers((a) => ({ ...a, [n]: option }));
        return;
      }
      setMarking(true);
      setMarkFailed(false);
      try {
        const { answer: kept, solution } = await markAnswer(n, option);
        if (!solution) throw new Error('The answer was not marked.');
        setOpened((o) => ({ ...o, [n]: solution }));
        setAnswers((a) => ({ ...a, [n]: kept }));
      } catch {
        setMarkFailed(true);
      } finally {
        setMarking(false);
      }
    },
    /** Opens the solutions the server sent, as it does for every question once the paper is submitted. */
    open: (solutions: readonly { n: number; solution: Solution }[]) =>
      setOpened((o) => ({ ...o, ...Object.fromEntries(solutions.map((x) => [x.n, x.solution])) })),
    hold: (result: HeldResult) => setHeld(result),
    /** The mock is handed in: the sheet becomes the one Maple marked. */
    handedIn: (kept: Answers) => {
      setLate(Object.entries(answers).filter(([n, answer]) => isAnswered(answer) && kept[Number(n)] !== answer).length);
      setAnswers(kept);
      settle();
    },
    toggleFlag: () => setFlagged((f) => (f.includes(current) ? f.filter((n) => n !== current) : [...f, current])),
    submit: () => setSubmitted(true),
  };
}

export type ExamState = ReturnType<typeof useExam>;
