/**
 * Saves a draft as the teacher types: a short wait after the last change, one save at a time, and always the newest
 * draft, so a slow save never overwrites a later one or makes a second activity. Words that failed to save are kept
 * and go with the next try.
 */
import type { SaveState } from './form-page';

export interface Saver<Job> {
  /** Save this once the teacher pauses. */
  readonly changed: (job: Job) => void;
  /** Save what is waiting now. */
  readonly flush: () => Promise<void>;
  /** Forget what is waiting: it can't be saved yet, or is saved another way. */
  readonly hold: () => void;
  /** Run a save of its own once any other is done; what was waiting goes with it. Rejects when it is refused. */
  readonly now: (send: () => Promise<void>) => Promise<void>;
}

export interface SaverOptions<Job> {
  readonly wait: number;
  readonly send: (job: Job) => Promise<void>;
  /** Told of each step, with the reason when a save fails. */
  readonly tell: (state: SaveState, why: string | null) => void;
}

const reason = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'Check your connection and try again.');

export function createSaver<Job>({ wait, send, tell }: SaverOptions<Job>): Saver<Job> {
  let waiting: { readonly job: Job } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The end of the last save, failed or not: the next one starts there. */
  let last: Promise<void> = Promise.resolve();

  const quiet = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const inTurn = (act: () => Promise<void>): Promise<void> => {
    const turn = last.then(act);
    last = turn.catch(() => undefined);
    return turn;
  };
  const saveWaiting = async () => {
    const next = waiting;
    if (!next) return;
    waiting = null;
    tell('saving', null);
    try {
      await send(next.job);
      if (!waiting) tell('saved', null);
    } catch (e) {
      waiting = waiting ?? next;
      tell('failed', reason(e));
    }
  };
  const flush = () => {
    quiet();
    return inTurn(saveWaiting);
  };

  return {
    changed: (job) => {
      waiting = { job };
      quiet();
      tell('changed', null);
      timer = setTimeout(() => void flush(), wait);
    },
    flush,
    hold: () => {
      waiting = null;
      quiet();
      tell('changed', null);
    },
    now: (act) => {
      quiet();
      return inTurn(async () => {
        const before = waiting;
        waiting = null;
        tell('saving', null);
        try {
          await act();
          if (!waiting) tell('saved', null);
        } catch (e) {
          waiting = waiting ?? before;
          tell('changed', null);
          throw e;
        }
      });
    },
  };
}
