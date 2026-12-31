/**
 * A timed mock's answers on their way to Maple. Each goes as it is chosen; one that can't be sent stays on the device
 * and is tried again until it arrives, so a lost connection or a closed page loses none. Until then the page says
 * where the answer is, and never that Maple has it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Answer, Answers } from '@/lib/exam';
import type { DeviceCopy } from '@/lib/work/device-copy';

import type { Exam } from './useExam';

/** The answers the device holds, with when the mock they belong to ends, so a later mock never takes them. */
export interface KeptAnswers {
  readonly endsAt: number;
  readonly answers: Answers;
}

export const RETRY_MS = 5000;
/** Words go once the learner has stopped typing for this long. */
const TYPING_MS = 1000;
/** How far apart two readings of one mock's end may be: the time the page took to load. */
const SAME_MOCK_MS = 60_000;

/** What the device kept, or null where it is not a mock's answers. */
export function keptAnswersFrom(kept: unknown): KeptAnswers | null {
  const { endsAt, answers } = (kept ?? {}) as Partial<KeptAnswers>;
  return typeof endsAt === 'number' && typeof answers === 'object' && answers !== null ? { endsAt, answers } : null;
}

/** The kept answers of this very mock to questions it has; none of an earlier one's. */
export function answersOnDevice(kept: KeptAnswers | null, exam: Exam, endsAt: number): Answers {
  if (!kept || Math.abs(kept.endsAt - endsAt) > SAME_MOCK_MS) return {};
  const fits = (n: number, answer: Answer) =>
    exam.questions.some((q) => q.n === n && (q.kind === 'written' ? typeof answer === 'string' : Number.isInteger(answer) && Number(answer) >= 0 && Number(answer) < q.options.length));
  return Object.fromEntries(Object.entries(kept.answers).filter(([n, answer]) => fits(Number(n), answer)));
}

const without = (answers: Answers, n: number): Answers => Object.fromEntries(Object.entries(answers).filter(([k]) => Number(k) !== n));

interface Sitting {
  readonly found: Answers;
  readonly endsAt: number;
  readonly done: boolean;
  readonly send?: (n: number, answer: Answer) => Promise<unknown>;
  readonly copy?: DeviceCopy<KeptAnswers>;
}

export function useMockAnswers({ found, endsAt, done, send, copy }: Sitting) {
  const [unsent, setUnsent] = useState<Answers>(found);
  const [failed, setFailed] = useState(false);
  const [onDevice, setOnDevice] = useState(false);
  // One request at a time, so the last option chosen is the one Maple keeps.
  const busy = useRef(false);
  const typedAt = useRef(0);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [, setTurn] = useState(0);

  useEffect(() => {
    const first = Object.entries(unsent)[0];
    if (!send || done || busy.current || !first) return;
    const [n, option] = [Number(first[0]), first[1]];
    // The page draws again every second of the clock, so what was just typed goes on a later turn.
    if (typeof option === 'string' && Date.now() - typedAt.current < TYPING_MS) return;
    const next = () => {
      busy.current = false;
      setTurn((t) => t + 1);
    };
    busy.current = true;
    send(n, option).then(
      () => {
        setUnsent((u) => (u[n] === option ? without(u, n) : u));
        setFailed(false);
        next();
      },
      () => {
        setFailed(true);
        // The device may be full: the page says so rather than that it has them.
        setOnDevice(Boolean(copy?.read()));
        again.current = setTimeout(next, RETRY_MS);
      },
    );
  });
  useEffect(() => () => clearTimeout(again.current), []);

  useEffect(() => {
    if (Object.keys(unsent).length === 0) copy?.drop();
    else copy?.keep({ endsAt, answers: unsent });
  }, [unsent, endsAt, copy]);

  return {
    /** The answers only this device has, once one could not be sent. */
    waiting: failed ? unsent : NONE,
    onDevice,
    choose: useCallback((n: number, answer: Answer) => {
      if (typeof answer === 'string') typedAt.current = Date.now();
      setUnsent((u) => ({ ...u, [n]: answer }));
    }, []),
    /** The paper is handed in: nothing is left to send. */
    settle: useCallback(() => setUnsent(NONE), []),
  };
}

const NONE: Answers = {};
