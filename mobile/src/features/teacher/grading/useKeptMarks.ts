import { useEffect, useMemo, useRef } from 'react';

import type { KeptMark } from './grading-data';

/** How long after the teacher's last change an unfinished mark is kept. */
export const KEEP_AFTER_MS = 1_200;

export type KeepMark = (submissionId: number, mark: KeptMark) => Promise<void>;

interface Waiting {
  readonly id: number;
  readonly mark: KeptMark;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * Keeps the mark a teacher is working on, so it is there when they come back. One goes at a time, the newest last, and
 * leaving the page or the learner keeps what is waiting. `settle` is for saving the mark itself: nothing kept late may
 * follow it.
 */
export function useKeptMarks(save: KeepMark | undefined, onProblem: (e: unknown) => void) {
  const latest = useRef({ save, onProblem });
  useEffect(() => {
    latest.current = { save, onProblem };
  });
  const marks = useMemo(() => {
    const held: { waiting: Waiting | null; running: Promise<void> } = { waiting: null, running: Promise.resolve() };
    const drop = () => {
      if (held.waiting) clearTimeout(held.waiting.timer);
      held.waiting = null;
    };
    const send = () => {
      const next = held.waiting;
      drop();
      if (!next) return;
      held.running = held.running.then(() => latest.current.save?.(next.id, next.mark)).catch((e: unknown) => latest.current.onProblem(e));
    };
    return {
      keep: (id: number, mark: KeptMark) => {
        if (!latest.current.save) return;
        if (held.waiting && held.waiting.id !== id) send();
        drop();
        held.waiting = { id, mark, timer: setTimeout(send, KEEP_AFTER_MS) };
      },
      settle: (): Promise<void> => {
        drop();
        return held.running;
      },
      send,
    };
  }, []);
  useEffect(() => () => marks.send(), [marks]);
  return marks;
}
