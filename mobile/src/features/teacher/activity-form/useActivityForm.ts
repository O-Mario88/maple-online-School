/**
 * What the activity form remembers while the teacher works: the open tab, which tabs they have been through, the open
 * step, the drawer that is showing, and why the last action was refused. The draft itself lives in the source.
 */
import { useState } from 'react';

import { type Draft, type FormSource, type FormTab, type Guidance, type PartTwo, type FollowUp, type Settings, problemsOf, publishedSays, type StepKey, type Step, type Suggesting, type Suggestion, TABS } from './form-page';
import { paperProblems, paperSetSays } from './paper-page';

export type OpenDrawer = 'preview' | 'rules' | 'assistant' | null;

export interface AssistantState {
  readonly what: Suggesting;
  readonly waiting: boolean;
  readonly items: readonly Suggestion[];
  readonly problem: string | null;
}

export interface FormState {
  readonly source: FormSource;
  readonly draft: Draft;
  readonly change: (patch: Partial<Draft>) => void;
  readonly changeGuidance: (patch: Partial<Guidance>) => void;
  readonly changeStep: (step: StepKey, patch: Partial<Step>) => void;
  readonly changePartTwo: (patch: Partial<PartTwo>) => void;
  readonly changeSettings: (patch: Partial<Settings>) => void;
  readonly changeFollowUp: (patch: Partial<FollowUp>) => void;
  readonly tab: FormTab;
  readonly setTab: (tab: FormTab) => void;
  /** The tabs the teacher has been through that ask for nothing more. */
  readonly ticked: readonly FormTab[];
  readonly step: StepKey | null;
  readonly setStep: (step: StepKey | null) => void;
  readonly drawer: OpenDrawer;
  readonly setDrawer: (drawer: OpenDrawer) => void;
  readonly problem: string | null;
  /** What the last action did, once it is done. */
  readonly said: string | null;
  readonly publish: () => Promise<void>;
  readonly template: () => Promise<void>;
  readonly assistant: AssistantState | null;
  readonly ask: (what: Suggesting) => void;
  /** Take a suggestion off the list: used, or dismissed. */
  readonly settle: (id: string) => void;
}

const why = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'That did not go through. Check your connection and try again.');

export function useActivityForm(source: FormSource, startTab: FormTab): FormState {
  const { draft, change, actions } = source;
  const [tab, open] = useState<FormTab>(startTab);
  const [seen, setSeen] = useState<readonly FormTab[]>(() => (startTab === 'review' ? TABS.map((t) => t.key) : TABS.slice(0, TABS.findIndex((t) => t.key === startTab)).map((t) => t.key)));
  const [step, setStep] = useState<StepKey | null>('understand');
  const [drawer, setDrawer] = useState<OpenDrawer>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [assistant, setAssistant] = useState<AssistantState | null>(null);

  const run = async (act: () => Promise<void>, done: string) => {
    setProblem(null);
    setSaid(null);
    try {
      await act();
      setSaid(done);
    } catch (e) {
      setProblem(why(e));
    }
  };

  const { paper } = source;
  const blocked = (paper ? paperProblems(draft, paper) : problemsOf(draft)).map((p) => p.tab);
  return {
    source,
    draft,
    change,
    changeGuidance: (patch) => change({ guidance: { ...draft.guidance, ...patch } }),
    changeStep: (key, patch) => change({ guidance: { ...draft.guidance, steps: { ...draft.guidance.steps, [key]: { ...draft.guidance.steps[key], ...patch } } } }),
    changePartTwo: (patch) => change({ partTwo: { ...draft.partTwo, ...patch } }),
    changeSettings: (patch) => change({ settings: { ...draft.settings, ...patch } }),
    changeFollowUp: (patch) => change({ followUp: { ...draft.followUp, ...patch } }),
    tab,
    setTab: (next) => {
      setSeen((s) => (s.includes(tab) ? s : [...s, tab]));
      setProblem(null);
      setSaid(null);
      open(next);
    },
    ticked: seen.filter((t) => t !== tab && !blocked.includes(t)),
    step,
    setStep,
    drawer,
    setDrawer,
    problem,
    said,
    publish: () => run(actions.publish, paper ? paperSetSays(paper.choice) : publishedSays(draft.settings.opens)),
    template: () => run(actions.template, 'Saved as a template.'),
    assistant,
    ask: (what) => {
      const suggest = actions.suggest;
      if (!suggest) return;
      setAssistant({ what, waiting: true, items: [], problem: null });
      setDrawer('assistant');
      suggest(what).then(
        (items) => setAssistant({ what, waiting: false, items, problem: null }),
        (e: unknown) => setAssistant({ what, waiting: false, items: [], problem: why(e) }),
      );
    },
    settle: (id) => setAssistant((a) => (a ? { ...a, items: a.items.filter((s) => s.id !== id) } : a)),
  };
}
