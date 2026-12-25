/**
 * The words a learner is writing, from the first letter until Maple has them. They are on the page, and a moment
 * after they stop typing on the device too, so a lost connection, a flat battery or a closed app loses none. When the
 * work is read again and another device has saved in between, the two are put together (work-merge.ts): the next save
 * names what was just read, so without this it would replace the other device's words unseen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { ActivityView, Answer, WorkDraft } from './activity-page';
import { mergeAnswers, mergeDraft } from './work-merge';

interface Work {
  readonly work: WorkDraft;
  readonly answers: readonly Answer[];
}

/** What the learner wrote that Maple does not have yet, beside what Maple held when they began writing it. */
export interface Unsent extends Work {
  readonly base: Work;
}

/** The device's own copy of unsent work. None in a preview. */
export interface DeviceCopy {
  readonly read: () => Unsent | null;
  /** Whether the device kept it; it may be full. */
  readonly keep: (work: Unsent) => boolean;
  readonly drop: () => void;
}

const KEEP_AFTER_MS = 300;

const isWork = (w: unknown): boolean => {
  const { work, answers } = (w ?? {}) as Partial<Work>;
  const { understand, plan, solve, reflect } = (work ?? {}) as Partial<WorkDraft>;
  return Boolean(understand && reflect) && Array.isArray(plan?.steps) && Array.isArray(plan?.strategies) && Array.isArray(solve?.answers) && Array.isArray(solve?.changes) && Array.isArray(solve?.checks) && Array.isArray(answers);
};

/** What the device kept, or null when it is not work this page can read (kept by an earlier version of the app). */
export function unsentFrom(kept: unknown): Unsent | null {
  return isWork(kept) && isWork((kept as Partial<Unsent>).base) ? (kept as Unsent) : null;
}

interface Held {
  /** What Maple holds as far as this page knows: what it last read, or what it last sent and Maple took. */
  readonly base: Work;
  /** The work as last read, so each reading is put together with the page once. */
  readonly seen: Work;
  /** What the page shows. */
  readonly now: Work;
  /** A save is on its way. What is read meanwhile waits until it is known whether Maple took it. */
  readonly sending: boolean;
  /** Counts the learner's changes, so a save knows whether they wrote more while it was on its way. */
  readonly edits: number;
  readonly unsaved: boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const readFrom = (view: ActivityView): Work => ({ work: view.draft, answers: view.partTwo?.answers ?? [] });

/** Only a part that can still be written keeps the learner's own words; one handed in shows what Maple holds. */
function together(view: ActivityView, base: Work, mine: Work): Work {
  const theirs = readFrom(view);
  return {
    work: view.editable ? mergeDraft(base.work, mine.work, theirs.work) : theirs.work,
    answers: view.partTwo && !view.partTwo.handedIn ? mergeAnswers(base.answers, mine.answers, theirs.answers) : theirs.answers,
  };
}

function opened(view: ActivityView, copy: DeviceCopy | undefined): Held {
  const base = readFrom(view);
  const found = copy?.read() ?? null;
  const now = found ? together(view, found.base, found) : base;
  return { base, seen: base, now, sending: false, edits: 0, unsaved: !same(now, base) };
}

export function useUnsentWork(view: ActivityView, copy: DeviceCopy | undefined) {
  const [held, setHeld] = useState<Held>(() => opened(view, copy));
  // Work found on the device when the page opened is there already.
  const [onDevice, setOnDevice] = useState(held.unsaved);

  // The work was read again: by this page's own save, or because it was time to.
  const theirs = readFrom(view);
  if (!held.sending && !same(theirs, held.seen)) {
    setHeld((h) => {
      const now = together(view, h.base, h.now);
      return { ...h, base: theirs, seen: theirs, now, unsaved: h.unsaved && !same(now, theirs) };
    });
  }

  const change = useCallback((next: (now: Work) => Work) => setHeld((h) => ({ ...h, now: next(h.now), edits: h.edits + 1, unsaved: true })), []);

  /** Sends this and shows it; what is written while it is on its way stays unsaved. */
  const send = async (work: Work, run: () => Promise<boolean>): Promise<boolean> => {
    const { edits } = held;
    setHeld((h) => ({ ...h, now: work, sending: true }));
    const went = await run();
    setHeld((h) => (went ? { ...h, sending: false, base: work, unsaved: h.edits !== edits } : { ...h, sending: false }));
    return went;
  };

  const { base, now, unsaved } = held;
  const latest = useRef<Unsent | null>(null);
  useEffect(() => {
    latest.current = unsaved ? { base, ...now } : null;
    if (!unsaved) {
      copy?.drop();
      return undefined;
    }
    const timer = setTimeout(() => {
      if (latest.current) setOnDevice(copy?.keep(latest.current) ?? false);
    }, KEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [base, now, unsaved, copy]);

  // Leaving the page or the app does not wait for the moment.
  useEffect(() => {
    const keepNow = () => {
      if (latest.current) copy?.keep(latest.current);
    };
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') keepNow();
    });
    return () => {
      leaving.remove();
      keepNow();
    };
  }, [copy]);

  return { now, unsaved, onDevice, change, send };
}
