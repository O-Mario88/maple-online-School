/** The Study Squads page's calls to the Go API. A write that is refused rejects with the server's own words. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ApiDetail, ApiInvitation, ApiJoinRequest, ApiProgress, ApiRoster, ApiStudy } from './squads-live';

type Schemas = components['schemas'];
type SettingsBody = Schemas['ClassSquadSettings'];

export const SQUADS_KEY = ['teacher', 'study-squads'] as const;
/** Learners write while the page is open: what waits for the teacher is read again this often. */
const FRESH_MS = 30_000;

interface Answer<T> {
  readonly data?: T;
  readonly error?: unknown;
}
async function read<T>(call: Promise<Answer<T>>, fallback: string): Promise<T> {
  const { data, error } = await call;
  if (error || data === undefined) {
    const why = error as { detail?: string; code?: string } | undefined;
    throw Object.assign(new Error(why?.detail ?? fallback), { code: why?.code });
  }
  return data;
}

const LIST = { queryKey: [...SQUADS_KEY, 'list'], queryFn: () => read(api.GET('/api/v1/class-squads/'), 'Could not load your study squads.') };
const CASES = { queryKey: [...SQUADS_KEY, 'cases'], queryFn: async () => (await read(api.GET('/api/v1/class-squads/cases/'), 'Could not load the moderation queue.')).cases };
const TASKS = { queryKey: [...SQUADS_KEY, 'tasks'], queryFn: async () => (await read(api.GET('/api/v1/class-squads/tasks/'), 'Could not load the squads’ group work.')).tasks };
const SESSIONS = { queryKey: [...SQUADS_KEY, 'sessions'], queryFn: async () => (await read(api.GET('/api/v1/class-squads/sessions/'), 'Could not load the planned sessions.')).sessions };
const LOG = { queryKey: [...SQUADS_KEY, 'log'], queryFn: async () => (await read(api.GET('/api/v1/class-squads/log/'), 'Could not load the activity log.')).events };

const FROM_CLASS = { queryKey: [...SQUADS_KEY, 'from-class'], queryFn: async () => (await read(api.GET('/api/v1/class-squads/from-class/'), 'Could not load the live classes with squads ready.')).classes };

export const useClassOffers = () => useQuery({ ...FROM_CLASS, refetchInterval: FRESH_MS });
export const useSquadList = () => useQuery({ ...LIST, refetchInterval: FRESH_MS });
export const useSquadCases = () => useQuery({ ...CASES, refetchInterval: FRESH_MS });
export const useSquadTasks = () => useQuery(TASKS);
export const useSquadSessions = () => useQuery({ ...SESSIONS, refetchInterval: FRESH_MS });
export const useSquadLog = () => useQuery(LOG);

/** What a class's squads are made from. Only the class's own teacher may read it. */
export const rosterQuery = (classId: number) => ({
  queryKey: [...SQUADS_KEY, 'roster', classId],
  queryFn: (): Promise<ApiRoster> => read(api.GET('/api/v1/class-squads/roster/', { params: { query: { class: classId } } }), 'Could not load the class’s learners.'),
});
export const useSquadRoster = (classId: number | null) => useQuery({ ...rosterQuery(classId ?? 0), enabled: classId !== null });

export interface ApiRoom {
  readonly detail: ApiDetail;
  readonly study: ApiStudy;
  readonly progress: readonly ApiProgress[];
  readonly invited: readonly ApiInvitation[];
  readonly asking: readonly ApiJoinRequest[];
}

/** Only the class's own teacher reads who was asked in, and who asks to join: a school leader looking at the squad is told there is nothing. */
const notTheirs = (e: { code?: string }): readonly never[] => {
  if (e.code === 'not_found') return [];
  throw e;
};

/** One squad's workspace: its members and discussion, what it studies from, and work each learner did. */
export const roomQuery = (squad: number) => ({
  queryKey: [...SQUADS_KEY, 'room', squad],
  queryFn: async (): Promise<ApiRoom> => {
    const at = { params: { path: { squad } } };
    const [detail, study, progress, invited, asking] = await Promise.all([
      read(api.GET('/api/v1/class-squads/{squad}/', at), 'Could not load the squad.'),
      read(api.GET('/api/v1/class-squads/{squad}/resources/', at), 'Could not load what the squad studies from.'),
      read(api.GET('/api/v1/class-squads/{squad}/progress/', at), 'Could not load the squad’s progress.'),
      read(api.GET('/api/v1/class-squads/{squad}/invitations/', at), 'Could not load who is invited.').then((r) => r.invitations, notTheirs),
      read(api.GET('/api/v1/class-squads/{squad}/requests/', at), 'Could not load who asks to join.').then((r) => r.requests, notTheirs),
    ]);
    return { detail, study, progress: progress.learners, invited, asking };
  },
});
export const useSquadRoom = (squad: number | null) => useQuery({ ...roomQuery(squad ?? 0), enabled: squad !== null, refetchInterval: FRESH_MS, placeholderData: squad === null ? undefined : keepPreviousData });

const NOT_SAVED = 'Not saved. Check your connection and try again.';
const one = (squad: number) => ({ path: { squad } });
const member = (squad: number, learner: number) => ({ path: { squad, learner } });
const said = (squad: number, message: number) => ({ path: { squad, message } });

export type ChatTo = Schemas['ClassSquadChat'];
export type RoleTo = Schemas['ClassSquadRole'];

/** Everything the teacher can do, one call each. */
export const squadWrites = {
  openCall: (squad: number, session: number) => read(api.POST('/api/v1/class-squads/{squad}/sessions/{session}/join/', { params: { path: { squad, session } } }), 'Could not open the session. Try again.'),
  planSession: (squad: number, body: Schemas['ClassSquadSessionPlan']) => read(api.POST('/api/v1/class-squads/{squad}/sessions/', { params: one(squad), body }), NOT_SAVED),
  moveSession: (squad: number, session: number, body: Schemas['ClassSquadSessionTimes']) => read(api.POST('/api/v1/class-squads/{squad}/sessions/{session}/move/', { params: { path: { squad, session } }, body }), NOT_SAVED),
  cancelSession: (squad: number, session: number) => read(api.POST('/api/v1/class-squads/{squad}/sessions/{session}/cancel/', { params: { path: { squad, session } } }), NOT_SAVED),
  closeSession: (squad: number, session: number, body: { summary: string; unresolved: string; next_action: string }) => read(api.POST('/api/v1/class-squads/{squad}/sessions/{session}/close/', { params: { path: { squad, session } }, body }), NOT_SAVED),
  create: (body: SettingsBody & { class_id: number; topic_id: number; outcome_ids: number[]; learner_ids: number[] }) => read(api.POST('/api/v1/class-squads/', { body }), NOT_SAVED),
  suggest: (body: { class_id: number; method: 'random' | 'mixed' | 'gaps' | 'project' | 'revision' | 'recommended'; topic_id: number; max_members: number }) => read(api.POST('/api/v1/class-squads/groups/suggest/', { body }), 'Could not suggest squads. Try again.'),
  makeGroups: (body: { class_id: number; max_members: number; groups: { name: string; topic_id: number; learner_ids: number[] }[] }) => read(api.POST('/api/v1/class-squads/groups/', { body }), NOT_SAVED),
  openFromClass: (session: number, body: { topic_id?: number; groups: number[][] }) => read(api.POST('/api/v1/class-squads/from-class/{session}/', { params: { path: { session } }, body }), NOT_SAVED),
  moderate: (squad: number) => read(api.POST('/api/v1/class-squads/{squad}/moderate/', { params: one(squad) }), NOT_SAVED),
  setChat: (squad: number, chat: ChatTo, reason: string) => read(api.POST('/api/v1/class-squads/{squad}/chat/', { params: one(squad), body: { chat, reason } }), NOT_SAVED),
  decide: (item: number, decision: 'keep' | 'remove' | 'escalate', note: string) => read(api.POST('/api/v1/class-squads/cases/{case}/decide/', { params: { path: { case: item } }, body: { decision, note } }), NOT_SAVED),
  remind: (squad: number, activity: number, learner: number) => read(api.POST('/api/v1/class-squads/{squad}/tasks/{activity}/remind/', { params: { path: { squad, activity } }, body: { learner_id: learner } }), 'The reminder was not sent. Try again.'),
  post: (squad: number, text: string) => read(api.POST('/api/v1/class-squads/{squad}/messages/', { params: one(squad), body: { text } }), 'Your message was not sent. Try again.'),
  pin: (squad: number, message: number, pinned: boolean) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/pin/', { params: said(squad, message), body: { pinned } }), NOT_SAVED),
  verify: (squad: number, message: number, verified: boolean) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/verify/', { params: said(squad, message), body: { verified } }), NOT_SAVED),
  correct: (squad: number, message: number, text: string) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/correct/', { params: said(squad, message), body: { text } }), NOT_SAVED),
  remove: (squad: number, message: number, reason: string) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/remove/', { params: said(squad, message), body: { reason } }), NOT_SAVED),
  escalate: (squad: number, message: number, note: string) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/escalate/', { params: said(squad, message), body: { note } }), NOT_SAVED),
  restore: (squad: number, message: number) => read(api.POST('/api/v1/class-squads/{squad}/messages/{message}/restore/', { params: said(squad, message) }), NOT_SAVED),
  mute: (squad: number, learner: number, days: 0 | 1 | 3 | 7) => read(api.POST('/api/v1/class-squads/{squad}/members/{learner}/mute/', { params: member(squad, learner), body: { days } }), NOT_SAVED),
  setRole: (squad: number, learner: number, role: RoleTo) => read(api.POST('/api/v1/class-squads/{squad}/members/{learner}/role/', { params: member(squad, learner), body: { role } }), NOT_SAVED),
  add: (squad: number, learners: number[]) => read(api.POST('/api/v1/class-squads/{squad}/members/', { params: one(squad), body: { learner_ids: learners } }), NOT_SAVED),
  invite: (squad: number, body: { learner_ids: number[]; purpose: string; alternative: string; respond_by: string }) => read(api.POST('/api/v1/class-squads/{squad}/invitations/', { params: one(squad), body }), NOT_SAVED),
  answer: (squad: number, request: number, answer: 'add' | 'not_now', word: string) => read(api.POST('/api/v1/class-squads/{squad}/requests/{request}/answer/', { params: { path: { squad, request } }, body: { answer, word } }), NOT_SAVED),
  drop: (squad: number, learner: number, reason: string) => read(api.POST('/api/v1/class-squads/{squad}/members/{learner}/remove/', { params: member(squad, learner), body: { reason } }), NOT_SAVED),
  move: (squad: number, learner: number, to: number) => read(api.POST('/api/v1/class-squads/{squad}/members/{learner}/move/', { params: member(squad, learner), body: { to } }), NOT_SAVED),
  give: (squad: number, ref: string) => read(api.POST('/api/v1/class-squads/{squad}/resources/', { params: one(squad), body: { ref } }), NOT_SAVED),
  take: (squad: number, ref: string) => read(api.POST('/api/v1/class-squads/{squad}/resources/remove/', { params: one(squad), body: { ref } }), NOT_SAVED),
  save: (squad: number, body: SettingsBody) => read(api.PUT('/api/v1/class-squads/{squad}/settings/', { params: one(squad), body }), NOT_SAVED),
  end: (squad: number, reason: string) => read(api.POST('/api/v1/class-squads/{squad}/end/', { params: one(squad), body: { reason } }), NOT_SAVED),
};
