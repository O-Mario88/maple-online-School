/**
 * What the Study Squads page remembers while the teacher works: the open tab, what each list is narrowed to, the case,
 * task and event that are open, a decision being written, and the drawer that is showing. An action the server refuses
 * says why in `problem` and rejects, so nothing closes or clears.
 */
import { useMemo, useState } from 'react';

import type { RoomTab } from './squad-room';
import { type CaseFilter, type CaseView, type ChatFilter, type Decision, findCases, findEvents, findSquads, findTasks, type GroupTask, LOG_PAGE, type LogEvent, type LogQuery, type ModerationCase, type PageTab, type Squad, type SquadsActions, type SquadsView, type TaskFilter } from './squads-page';

export type OpenDrawer =
  | { readonly kind: 'create' }
  | { readonly kind: 'group' }
  | { readonly kind: 'invite' }
  | { readonly kind: 'fromClass'; readonly session: string }
  | { readonly kind: 'setup' | 'chat'; readonly squad: string }
  | { readonly kind: 'thread' | 'decide'; readonly case: string }
  | { readonly kind: 'submission'; readonly task: string }
  | { readonly kind: 'planSession'; readonly plan: string | null }
  | { readonly kind: 'moveSession' | 'cancelSession' | 'closeSession'; readonly session: string }
  | null;

interface DecisionDraft {
  readonly decision: Decision | null;
  readonly note: string;
}
const NO_DECISION: DecisionDraft = { decision: null, note: '' };

const FIRST_LOG: LogQuery = { words: '', squad: 'all', group: 'all', span: '7', newestFirst: true };

export interface SquadsPageState {
  readonly view: SquadsView;
  readonly actions: SquadsActions;
  readonly problem: string | null;
  readonly tab: PageTab;
  readonly setTab: (tab: PageTab) => void;
  readonly drawer: OpenDrawer;
  readonly setDrawer: (drawer: OpenDrawer) => void;
  readonly squads: { readonly words: string; readonly setWords: (words: string) => void; readonly chat: ChatFilter; readonly setChat: (chat: ChatFilter) => void; readonly shown: readonly Squad[] };
  readonly cases: {
    readonly words: string;
    readonly setWords: (words: string) => void;
    readonly show: CaseView;
    readonly setShow: (show: CaseView) => void;
    readonly kind: CaseFilter;
    readonly setKind: (kind: CaseFilter) => void;
    readonly shown: readonly ModerationCase[];
    readonly open: ModerationCase | null;
    readonly pick: (id: string) => void;
    readonly draft: DecisionDraft;
    readonly setDraft: (draft: Partial<DecisionDraft>) => void;
  };
  readonly tasks: { readonly words: string; readonly setWords: (words: string) => void; readonly status: TaskFilter; readonly setStatus: (status: TaskFilter) => void; readonly shown: readonly GroupTask[]; readonly open: GroupTask | null; readonly pick: (id: string) => void };
  readonly log: { readonly query: LogQuery; readonly narrow: (to: Partial<LogQuery>) => void; readonly found: readonly LogEvent[]; readonly shown: readonly LogEvent[]; readonly page: number; readonly pages: number; readonly setPage: (page: number) => void; readonly open: LogEvent | null; readonly pick: (id: string | null) => void };
  /** Open one case, whichever tab the teacher is on. */
  readonly openCase: (id: string) => void;
  readonly openTask: (id: string) => void;
  readonly roomTab: RoomTab;
  readonly setRoomTab: (tab: RoomTab) => void;
  /** Open one squad's workspace on a tab. */
  readonly openSquad: (id: string, tab?: RoomTab) => void;
  readonly leaveSquad: () => void;
}

/** The actions, each telling the page why it was refused before it rejects. */
function told(actions: SquadsActions, tell: (why: string | null) => void): SquadsActions {
  const wrap =
    <A extends readonly unknown[], R>(act: (...args: A) => Promise<R>) =>
    async (...args: A) => {
      tell(null);
      try {
        return await act(...args);
      } catch (e) {
        tell(e instanceof Error && e.message ? e.message : 'Not saved. Check your connection and try again.');
        throw e;
      }
    };
  return {
    pickClass: actions.pickClass,
    pickSubject: actions.pickSubject,
    create: wrap(actions.create),
    suggest: wrap(actions.suggest),
    makeGroups: wrap(actions.makeGroups),
    openFromClass: wrap(actions.openFromClass),
    moderate: wrap(actions.moderate),
    setChat: wrap(actions.setChat),
    decide: wrap(actions.decide),
    remind: wrap(actions.remind),
    planSession: wrap(actions.planSession),
    moveSession: wrap(actions.moveSession),
    cancelSession: wrap(actions.cancelSession),
    closeSession: wrap(actions.closeSession),
    startSession: wrap(actions.startSession),
    endSession: wrap(actions.endSession),
    acknowledge: wrap(actions.acknowledge),
    say: wrap(actions.say),
    attach: actions.attach ? wrap(actions.attach) : null,
    openRoom: wrap(actions.openRoom),
    room: {
      post: wrap(actions.room.post),
      pin: wrap(actions.room.pin),
      verify: wrap(actions.room.verify),
      correct: wrap(actions.room.correct),
      remove: wrap(actions.room.remove),
      escalate: wrap(actions.room.escalate),
      restore: wrap(actions.room.restore),
      mute: wrap(actions.room.mute),
      setRole: wrap(actions.room.setRole),
      add: wrap(actions.room.add),
      invite: wrap(actions.room.invite),
      letIn: wrap(actions.room.letIn),
      notNow: wrap(actions.room.notNow),
      drop: wrap(actions.room.drop),
      transfer: wrap(actions.room.transfer),
      giveResource: wrap(actions.room.giveResource),
      takeResource: wrap(actions.room.takeResource),
      save: wrap(actions.room.save),
      end: wrap(actions.room.end),
    },
    exportLog: wrap(actions.exportLog),
  };
}

export function useSquadsPage(view: SquadsView, given: SquadsActions, startTab: PageTab = 'squads', startRoomTab: RoomTab = 'overview', plan: string | null = null): SquadsPageState {
  const [tab, setTab] = useState<PageTab>(startTab);
  const [drawer, openDrawer] = useState<OpenDrawer>(plan === null ? null : { kind: 'planSession', plan });
  const [problem, setProblem] = useState<string | null>(null);
  const [squadWords, setSquadWords] = useState('');
  const [chat, setChat] = useState<ChatFilter>('all');
  const [caseWords, setCaseWords] = useState('');
  const [show, setShow] = useState<CaseView>('waiting');
  const [kind, setKind] = useState<CaseFilter>('all');
  const [caseId, setCaseId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<string, DecisionDraft>>>({});
  const [taskWords, setTaskWords] = useState('');
  const [status, setStatus] = useState<TaskFilter>('all');
  const [taskId, setTaskId] = useState<string | null>(null);
  const [query, setQuery] = useState<LogQuery>(FIRST_LOG);
  const [page, setPage] = useState(1);
  const [eventId, setEventId] = useState<string | null>(null);
  const [roomTab, setRoomTab] = useState<RoomTab>(startRoomTab);

  const actions = useMemo(() => told(given, setProblem), [given]);
  const setDrawer = (next: OpenDrawer) => {
    setProblem(null);
    openDrawer(next);
  };
  const leaveSquad = () => void actions.openRoom(null).catch(() => undefined);
  const cases = findCases(view.cases, view.squads, show, kind, caseWords);
  const openCase = cases.find((c) => c.id === caseId) ?? cases[0] ?? null;
  const tasks = findTasks(view.tasks, view.squads, status, taskWords);
  const found = useMemo(() => findEvents(view.log, view.squads, query, view.today), [view.log, view.squads, view.today, query]);
  const pages = Math.max(1, Math.ceil(found.length / LOG_PAGE));
  const at = Math.min(page, pages);

  return {
    view,
    actions,
    problem,
    tab,
    setTab: (next) => {
      setProblem(null);
      setTab(next);
    },
    drawer,
    setDrawer,
    squads: { words: squadWords, setWords: setSquadWords, chat, setChat, shown: findSquads(view.squads, squadWords, chat) },
    cases: {
      words: caseWords,
      setWords: setCaseWords,
      show,
      setShow,
      kind,
      setKind,
      shown: cases,
      open: openCase,
      pick: setCaseId,
      draft: (openCase && drafts[openCase.id]) ?? NO_DECISION,
      setDraft: (to) => {
        if (openCase) setDrafts((d) => ({ ...d, [openCase.id]: { ...(d[openCase.id] ?? NO_DECISION), ...to } }));
      },
    },
    tasks: { words: taskWords, setWords: setTaskWords, status, setStatus, shown: tasks, open: tasks.find((t) => t.id === taskId) ?? tasks[0] ?? null, pick: setTaskId },
    log: {
      query,
      narrow: (to) => {
        setQuery((q) => ({ ...q, ...to }));
        setPage(1);
      },
      found,
      shown: found.slice((at - 1) * LOG_PAGE, at * LOG_PAGE),
      page: at,
      pages,
      setPage,
      open: view.log.find((e) => e.id === eventId) ?? null,
      pick: setEventId,
    },
    openCase: (id) => {
      const asked = view.cases.find((c) => c.id === id);
      setDrawer(null);
      leaveSquad();
      setShow(asked?.decided ? 'resolved' : 'waiting');
      setKind('all');
      setCaseWords('');
      setCaseId(id);
      setTab('moderation');
    },
    openTask: (id) => {
      setDrawer(null);
      leaveSquad();
      setStatus('all');
      setTaskWords('');
      setTaskId(id);
      setTab('work');
    },
    roomTab,
    setRoomTab: (next) => {
      setProblem(null);
      setRoomTab(next);
    },
    openSquad: (id, next = 'overview') => {
      setDrawer(null);
      setRoomTab(next);
      void actions.openRoom(id).catch(() => undefined);
    },
    leaveSquad,
  };
}
