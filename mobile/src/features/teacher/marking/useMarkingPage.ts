/**
 * What the marking workspace remembers while the teacher works: which part of the queue is shown, which tab and
 * marking tool are chosen, which drawer is open, and the marks and feedback typed for each learner, so moving to
 * another submission and back loses nothing.
 */
import { useMemo, useState } from 'react';

import { filterQueue, type FollowUpInput, type Level, type LineTool, type MarkingActions, type MarkingView, pageOf, pagesOf, QUEUE_PAGE, type QueueFilter, type QueueRow } from './marking-page';

export type WorkTab = 'submission' | 'part2' | 'evidence' | 'history';

export const WORK_TABS: readonly { readonly key: WorkTab; readonly label: string }[] = [
  { key: 'submission', label: 'Submission' },
  { key: 'part2', label: 'Part 2' },
  { key: 'evidence', label: 'Evidence' },
  { key: 'history', label: 'History' },
];

export function tabOf(raw: string | string[] | undefined): WorkTab {
  return WORK_TABS.find((t) => t.key === raw)?.key ?? 'submission';
}

export type OpenDrawer =
  | { readonly kind: 'guide' | 'correct' | 'independence' }
  /** `resources` are the ones to open with ticked, from the AI recommendation card. */
  | { readonly kind: 'schedule'; readonly resources?: readonly string[] }
  | { readonly kind: 'cancel' | 'reschedule'; readonly followUp: string }
  | null;

/** The marks and feedback a teacher has typed for one learner and not yet saved. */
export interface MarkingDraft {
  readonly marks: readonly string[];
  /** The level chosen on each criterion, in the criteria's order; null until the teacher chooses. */
  readonly levels: readonly (Level | null)[];
  readonly feedback: string;
  /** The suggestion was set aside: its column is hidden and the marks are the teacher's own. */
  readonly rejected: boolean;
  /** The suggested marks were put in the boxes, so setting the suggestion aside takes them out again. */
  readonly accepted?: boolean;
}

export interface MarkingPageState {
  readonly view: MarkingView;
  /** The page's actions. One that is refused says why in `problem` and rejects, so nothing closes or clears. */
  readonly actions: MarkingActions;
  /** Why the last action was refused, in the server's words; null once another is tried. */
  readonly problem: string | null;
  readonly filter: QueueFilter;
  readonly setFilter: (filter: QueueFilter) => void;
  readonly search: string;
  readonly setSearch: (text: string) => void;
  readonly found: readonly QueueRow[];
  readonly shown: readonly QueueRow[];
  readonly page: number;
  readonly pages: number;
  readonly setPage: (page: number) => void;
  readonly tab: WorkTab;
  readonly setTab: (tab: WorkTab) => void;
  readonly tool: LineTool;
  readonly setTool: (tool: LineTool) => void;
  readonly drawer: OpenDrawer;
  readonly setDrawer: (drawer: OpenDrawer) => void;
  /** The learner before and after the open one in what the queue shows; null at either end. */
  readonly before: string | null;
  readonly after: string | null;
  readonly draft: MarkingDraft;
  readonly setDraft: (draft: MarkingDraft) => void;
  /** A follow-up plan saved as a draft for the open learner; null where there is none. */
  readonly plan: FollowUpInput | null;
  readonly setPlan: (plan: FollowUpInput | null) => void;
}

const messageOf = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'That did not go through. Check your connection and try again.');

/** Each action keeps its failure to show and still rejects, so the control that ran it stays as it was. */
function guarded(actions: MarkingActions, setProblem: (problem: string | null) => void): MarkingActions {
  const run = <A extends unknown[], R>(action: (...args: A) => R) => async (...args: A): Promise<Awaited<R>> => {
    setProblem(null);
    try {
      return await action(...args);
    } catch (e) {
      setProblem(messageOf(e));
      throw e;
    }
  };
  const { draftFeedback, decide, saveDraft } = actions;
  return {
    ...actions,
    // Another learner's work is opened without the last learner's refusal over it.
    open: (learner) => {
      setProblem(null);
      actions.open(learner);
    },
    highlight: run(actions.highlight),
    mark: run(actions.mark),
    comment: run(actions.comment),
    assess: run(actions.assess),
    correct: run(actions.correct),
    schedule: run(actions.schedule),
    saveDraft: saveDraft ? run(saveDraft) : null,
    reschedule: run(actions.reschedule),
    cancel: run(actions.cancel),
    draftFeedback: draftFeedback ? run(draftFeedback) : null,
    decide: decide ? run(decide) : null,
  };
}

const empty = (criteria: number): MarkingDraft => ({ marks: Array.from({ length: criteria }, () => ''), levels: Array.from({ length: criteria }, () => null), feedback: '', rejected: false });

export function useMarkingPage(view: MarkingView, actions: MarkingActions, startTab: WorkTab = 'submission'): MarkingPageState {
  const [filter, setFilterRaw] = useState<QueueFilter>('all');
  const [search, setSearchRaw] = useState('');
  // The page the teacher turned to. Until they turn one, the queue shows the page the open learner is on.
  const [wanted, setPage] = useState<number | null>(null);
  const [tab, setTab] = useState<WorkTab>(startTab);
  const [tool, setTool] = useState<LineTool>('highlight');
  const [drawer, setDrawer] = useState<OpenDrawer>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<string, MarkingDraft>>>({});
  const [plans, setPlans] = useState<Readonly<Record<string, FollowUpInput | null>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const safe = useMemo(() => guarded(actions, setProblem), [actions]);
  // Opening a learner lets the queue follow them, so stepping to the next learner turns the page with them.
  const opening = useMemo<MarkingActions>(
    () => ({
      ...safe,
      open: (learner) => {
        setPage(null);
        safe.open(learner);
      },
    }),
    [safe],
  );

  const found = useMemo(() => filterQueue(view.queue, filter, search), [view.queue, filter, search]);
  const pages = pagesOf(found);
  const openId = view.open?.row.id ?? null;
  const at = openId === null ? -1 : found.findIndex((r) => r.id === openId);
  const page = Math.min(Math.max(1, wanted ?? Math.floor(Math.max(0, at) / QUEUE_PAGE) + 1), pages);
  const criteria = view.open?.assessment?.criteria.length ?? view.guide.length;

  return {
    view,
    actions: opening,
    problem,
    filter,
    setFilter: (f) => {
      setFilterRaw(f);
      setPage(1);
    },
    search,
    setSearch: (text) => {
      setSearchRaw(text);
      setPage(1);
    },
    found,
    shown: pageOf(found, page),
    page,
    pages,
    setPage,
    tab,
    setTab,
    tool,
    setTool,
    drawer,
    setDrawer,
    before: at > 0 ? found[at - 1].id : null,
    after: at >= 0 && at < found.length - 1 ? found[at + 1].id : null,
    draft: (openId !== null ? drafts[openId] : undefined) ?? empty(criteria),
    setDraft: (draft) => {
      if (openId !== null) setDrafts((d) => ({ ...d, [openId]: draft }));
    },
    plan: (openId !== null ? plans[openId] : null) ?? null,
    setPlan: (plan) => {
      if (openId !== null) setPlans((p) => ({ ...p, [openId]: plan }));
    },
  };
}
