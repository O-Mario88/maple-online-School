/**
 * What the activity page holds while the learner works: the tab, the step on screen, the answers being written, and
 * what the server said when something could not be kept. The answers are the page's and the device's until they are
 * saved (useUnsentWork); a save or a hand-in sends them and the page then shows what came back.
 */
import { useState } from 'react';

import { toast } from '@/lib/toast';
import type { DeviceCopy } from '@/lib/work/device-copy';

import { type ActivityActions, type ActivityView, type Answer, type PageTab, type StepKey, tabsOf, type TabInfo, type WorkDraft, type WorkFile } from './activity-page';
import { type Unsent, useUnsentWork } from './useUnsentWork';

export interface ActivityPageState {
  readonly view: ActivityView;
  readonly actions: ActivityActions;
  readonly tabs: readonly TabInfo[];
  readonly tab: PageTab;
  readonly setTab: (tab: PageTab) => void;
  readonly draft: WorkDraft;
  readonly change: (next: Partial<WorkDraft>) => void;
  /** The step on screen; the draft's own step is the furthest one reached. */
  readonly showing: StepKey;
  readonly show: (step: StepKey) => void;
  /** Keep the draft and move to a step, reaching it if it is further than before. */
  readonly moveTo: (step: StepKey) => Promise<void>;
  readonly save: () => Promise<void>;
  readonly handIn: () => Promise<void>;
  readonly answers: readonly Answer[];
  readonly answer: (index: number, next: Answer) => void;
  readonly savePartTwo: () => Promise<void>;
  readonly handInPartTwo: () => Promise<void>;
  /** Files on the work's boxes. A file that could not be added, opened or removed is said where the learner is. */
  readonly attach: ((where: string, from: 'file' | 'camera') => void) | null;
  readonly openFile: ((file: WorkFile) => void) | null;
  readonly removeFile: (id: number) => void;
  /** The box a file is being added to now. */
  readonly adding: string | null;
  /** What the server answered when the last action failed, in its own words. */
  readonly error: string | null;
  /** True once this page has saved something, so "Draft saved" is shown even before the next read. */
  readonly saved: boolean;
  /** True while something is written that Maple does not have. */
  readonly unsaved: boolean;
  /** True once this device has kept what Maple does not have. */
  readonly onDevice: boolean;
}

const messageOf = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'That did not go through. Check your connection and try again.');

/** The tab a learner lands on: the result once there is one, the second part while it is open, else the activity. */
export function landingTab(view: ActivityView): PageTab {
  const open = (key: PageTab) => tabsOf(view).some((t) => t.key === key && t.state === 'open');
  if (open('results')) return 'results';
  if (open('part2')) return 'part2';
  return 'activity';
}

export function useActivityPage(view: ActivityView, actions: ActivityActions, startTab?: PageTab, copy?: DeviceCopy<Unsent>): ActivityPageState {
  const tabs = tabsOf(view);
  const [tab, setTab] = useState<PageTab>(() => (startTab && tabs.some((t) => t.key === startTab) ? startTab : landingTab(view)));
  const { now, unsaved, onDevice, change, send } = useUnsentWork(view, copy);
  const { work: draft, answers } = now;
  const [showing, setShowing] = useState<StepKey>(view.draft.step);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);

  /** Run an action, keep its failure to show, and say whether it worked. */
  const attempt = async (run: () => Promise<void>): Promise<boolean> => {
    setError(null);
    try {
      await run();
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    }
  };

  const keep = async (next: WorkDraft) => {
    if (await send({ work: next, answers }, () => attempt(() => actions.save(next)))) setSaved(true);
  };

  const { attach, openFile } = actions;
  const addFile = async (where: string, from: 'file' | 'camera') => {
    if (adding) return;
    try {
      // Only once a file is chosen: a browser may never say its file window was closed without one.
      await attach?.(where, from, () => setAdding(where));
    } catch (e) {
      toast(messageOf(e));
    } finally {
      setAdding(null);
    }
  };
  /** Work goes in with every file the learner has added to it, so a hand-in waits for the one on its way. */
  const filesIn = () => {
    if (adding) setError('Your file is still being added. Submit once it is there.');
    return !adding;
  };

  const steps = view.steps.map((s) => s.key);
  const moveTo = async (step: StepKey) => {
    const further = steps.indexOf(step) > steps.indexOf(draft.step);
    const next = further ? { ...draft, step } : draft;
    setShowing(step);
    if (view.editable) await keep(next);
  };

  return {
    view,
    actions,
    tabs,
    tab,
    setTab: (next) => {
      setError(null);
      setTab(next);
    },
    draft,
    change: (next) => change((w) => ({ ...w, work: { ...w.work, ...next } })),
    showing,
    show: setShowing,
    moveTo,
    save: () => keep(draft),
    handIn: async () => {
      if (!filesIn()) return;
      const sent = await send(now, () => attempt(() => actions.handIn(draft)));
      // "Submit Part 1" leads on: the second part opens with the hand-in, so that is where the learner goes.
      if (sent && view.hasPartTwo && !view.partTwo?.handedIn) setTab('part2');
    },
    answers,
    answer: (index, next) => change((w) => ({ ...w, answers: view.partTwo?.questions.map((_, i) => (i === index ? next : (w.answers[i] ?? {}))) ?? w.answers })),
    savePartTwo: async () => {
      if (await send(now, () => attempt(() => actions.savePartTwo(answers)))) setSaved(true);
    },
    handInPartTwo: async () => {
      if (!filesIn()) return;
      await send(now, () => attempt(() => actions.handInPartTwo(answers)));
    },
    attach: attach ? (where, from) => void addFile(where, from) : null,
    openFile: openFile ? (file) => void openFile(file).catch((e: unknown) => toast(messageOf(e))) : null,
    removeFile: (id) => void actions.removeFile(id).catch((e: unknown) => toast(messageOf(e))),
    adding,
    error,
    saved,
    unsaved,
    onDevice,
  };
}
