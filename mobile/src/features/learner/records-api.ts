import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { iconArt, type Picture } from '@/components/picture';
import type { Page } from '@/features/learner/projects/useProjects';
import { pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import type { Asking } from '@/mock/squad-room';
import { useAskToJoin, useLeaveSquad } from '@/features/learner/squad/invitations';
import type { DayMark, Notices, Room, SquadLive } from '@/features/learner/squad/useSquad';
import { API_URL, session } from '@/lib/api/client';
import { setReminder } from '@/lib/classes-hub/queries';

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await session.fetch(new Request(`${API_URL}${path}`, { ...init, headers }));
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string; message?: string };
      if (err?.detail) msg = err.detail;
      else if (err?.message) msg = err.message;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

function pic(path: string | null | undefined): Picture {
  if (!path) return '' as unknown as Picture;
  if (path.startsWith('http://') || path.startsWith('https://')) return { uri: path };
  const clean = path.startsWith('/') ? path : `/${path}`;
  return { uri: `${API_URL}${clean}` };
}

const learnerAsset = (file: string): Picture => pic(`/api/v1/site/assets/learner/${file}`);

// ---- 1. Learning Passport ----------------------------------------------------

export interface ApiLearnerPassport {
  learner: string;
  id: string;
  records: { term: string; school: string; class: string; average: number; verified: boolean }[];
  certificates: { title: string; issuer: string; date: string; credential: string }[];
  self_study: { title: string; hours: number; completed: boolean }[];
}

export function useLearnerPassport() {
  return useQuery<ApiLearnerPassport>({
    queryKey: ['learner', 'passport'],
    queryFn: () => apiJson<ApiLearnerPassport>('/api/v1/learner/passport/'),
  });
}

// ---- 2. Maple Shorts ---------------------------------------------------------

export interface ApiLearnerShort {
  id: string;
  title: string;
  subject: string;
  teacher: string;
  seconds: number;
  likes: number;
  liked: boolean;
  saved: boolean;
  board: string;
  video_url: string | null;
  locked: boolean;
}

export function useLearnerShorts() {
  return useQuery<{ shorts: ApiLearnerShort[] }>({
    queryKey: ['learner', 'shorts'],
    queryFn: () => apiJson<{ shorts: ApiLearnerShort[] }>('/api/v1/learner/shorts/'),
  });
}

export function useSaveLearnerShort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) =>
      apiJson<{ id: number; short_ref: string; saved: boolean }>(
        `/api/v1/learner/shorts/${encodeURIComponent(slug)}/save/`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'shorts'] });
    },
  });
}

/** Likes a Short or takes the like back. It shows at once, and goes back to what it was when it couldn't be kept. */
export function useLikeLearnerShort() {
  const qc = useQueryClient();
  const key = ['learner', 'shorts'];
  const show = (slug: string, change: (x: ApiLearnerShort) => ApiLearnerShort) =>
    qc.setQueryData<{ shorts: ApiLearnerShort[] }>(key, (was) => was && { ...was, shorts: was.shorts.map((x) => (x.id === slug ? change(x) : x)) });
  return useMutation({
    mutationFn: ({ slug, liked }: { slug: string; liked: boolean }) =>
      apiJson<{ likes: number; liked: boolean }>(`/api/v1/learner/shorts/${encodeURIComponent(slug)}/like/`, { method: 'PUT', body: JSON.stringify({ liked }) }),
    onMutate: async ({ slug, liked }) => {
      await qc.cancelQueries({ queryKey: key });
      show(slug, (x) => (x.liked === liked ? x : { ...x, liked, likes: x.likes + (liked ? 1 : -1) }));
    },
    onSuccess: (now, { slug }) => show(slug, (x) => ({ ...x, ...now })),
    onError: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

// ---- 3. Learner Projects -----------------------------------------------------

interface ApiProjectRaw {
  id: string;
  title: string;
  subject: string;
  status: string;
  date: string;
  progress: number;
  team?: string;
  milestones_done?: number;
  milestones_total?: number;
  thumb: string;
  hero: string;
  card: string;
  description: string;
  objectives: { knowledge: string; skills: string; values: string };
  skills: string[];
  tasks: { id: number; title: string; state: 'done' | 'doing' | 'todo' }[];
  instructions: string[];
  race?: { relevance: number; accuracy: number; coherence: number; excellence: number };
  competency?: { kusva: number[]; skills: number[]; profile: number[] };
  feedback?: { teacher: string; date: string; text: string };
}

export interface ApiLearnerProjectsResponse {
  learner_name: string;
  projects: ApiProjectRaw[];
  subjects: string[];
  attachments: { title: string; meta: string; icon: string }[];
  discussion: { who: string; text: string; when: string }[];
}

export function adaptProjectsPage(raw: ApiLearnerProjectsResponse): Page {
  return {
    projects: raw.projects.map((p) => ({
      ...p,
      level: '',
      status: p.status as Page['projects'][number]['status'],
      skills: p.skills as Page['projects'][number]['skills'],
      thumb: pic(p.thumb) as unknown as number,
      hero: pic(p.hero) as unknown as number,
    })),
    subjects: raw.subjects,
    pageIcon: learnerAsset('proj-page.png') as unknown as number,
    statIcons: {
      total: learnerAsset('proj-stat-1.png') as unknown as number,
      completed: learnerAsset('proj-stat-2.png') as unknown as number,
      in_progress: learnerAsset('proj-stat-3.png') as unknown as number,
      upcoming: learnerAsset('proj-stat-4.png') as unknown as number,
      attention: learnerAsset('proj-stat-5.png') as unknown as number,
    },
    raceIcons: {
      relevance: learnerAsset('proj-race-r.png') as unknown as number,
      accuracy: learnerAsset('proj-race-a.png') as unknown as number,
      coherence: learnerAsset('proj-race-c.png') as unknown as number,
      excellence: learnerAsset('proj-race-e.png') as unknown as number,
    },
    compIcons: Array.from({ length: 12 }, (_, i) => learnerAsset(`proj-comp-${i + 1}.png`) as unknown as number),
    sectionIcons: {
      kusva: learnerAsset('proj-sec-kusva.png') as unknown as number,
      skills: learnerAsset('proj-sec-skills.png') as unknown as number,
      profile: learnerAsset('proj-sec-profile.png') as unknown as number,
    },
    subjectIcon: learnerAsset('proj-subject.png') as unknown as number,
    teacherPhoto: learnerAsset('proj-teacher.png') as unknown as number,
    attachments: raw.attachments.map((a) => ({
      title: a.title,
      meta: a.meta,
      icon: pic(a.icon) as unknown as number,
    })),
    discussion: raw.discussion,
  };
}

export function useLearnerProjects() {
  return useQuery<ApiLearnerProjectsResponse>({
    queryKey: ['learner', 'project-board'],
    queryFn: () => apiJson<ApiLearnerProjectsResponse>('/api/v1/learner/project-board/'),
  });
}

/** Alias used by the Assignments Hub to display photo-backed Project work cards from Postgres. */
export const useLearnerProjectBoard = useLearnerProjects;

/** Resolve a learner asset path (e.g. /api/v1/site/assets/learner/...) to an Image source. */
export function learnerAssetSource(path: string | null | undefined): Picture {
  return pic(path);
}

export function useProposeLearnerProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; subject: string }) =>
      apiJson<{ id: string; title: string; subject: string; status: string }>('/api/v1/learner/project-board/', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['learner', 'project-board'] });
    },
  });
}

// ---- 4. Study Squads ---------------------------------------------------------

export interface ApiLearnerSquadsResponse {
  me: string;
  avatar: string;
  people: Record<string, { name: string; face: string | null }>;
  squads: {
    id: string;
    name: string;
    level: string;
    subject: string;
    icon: string;
    code: string;
    moderator: string;
    tagline: string;
    members: string[];
    goal: { label: string; done: number; target: number; daysLeft: number; mine: number };
    streak: { days: number; week: DayMark[] };
    scores: Record<string, { week: number; month: number }>;
    /** Mates who switched the squad leaderboard off: no points, not on the board. */
    offBoard?: string[];
    activity: { questions: number; sessions: number; resources: number; messages: number };
    chat: { id: string; who: string; time: string; sent?: string; text: string; image?: string; voice?: number; reactions: Record<string, number>; reacted?: string[] }[];
    sessions: { id: string; when: string; title: string; going: string[]; count: number; live: boolean; icon: string; call?: boolean; reminder?: string; reminded?: boolean; way?: string; question?: string; message?: string }[];
    resources: { id: string; title: string; meta: string; by: string; kind: 'pdf' | 'video' | 'link' | 'sheet' }[];
    tasks: { db_id?: number; id: string; title: string; who: string; due: string; done: boolean; link?: string }[];
    /** How many the squad holds, whether it takes files, its class's subject workspace and the learner's notices. */
    max?: number;
    files?: boolean;
    subject_key?: string;
    notices?: Notices;
    can_leave?: boolean;
    rejoin_by?: string;
    from_class?: { title: string; at: string; question: string; lesson_id: number | null } | null;
  }[];
  /** The squads of the classes the learner is in, their own among them: each one's size, never who is in it. */
  discover?: { id: string; name: string; level: string; subject: string; icon: string; members: number; max: number; mine: boolean; asking: Asking }[];
}

const SESSION_FACES = 4;

export function adaptSquadRoom(raw: ApiLearnerSquadsResponse): { room: Room; avatar: Picture } {
  const people: Room['people'] = {};
  for (const [k, p] of Object.entries(raw.people ?? {})) {
    people[k] = { name: p.name, face: p.face ? (pic(p.face) as unknown as number) : null };
  }
  const room: Room = {
    me: raw.me,
    people,
    squads: (raw.squads ?? []).map((sq) => ({
      ...sq,
      // A squad its teacher made has no picture of its own.
      icon: (sq.icon ? pic(sq.icon) : iconArt('people', 'blue')) as unknown as number,
      chat: sq.chat.map((c) => ({
        ...c,
        image: c.image ? (pic(c.image) as unknown as number) : undefined,
      })),
      sessions: sq.sessions.map((s) => ({
        ...s,
        // The design draws the first few faces; the count beside them is everyone who is going.
        going: s.going.slice(0, SESSION_FACES),
        icon: iconArt('calendar', 'blue') as unknown as number,
      })),
    })),
    discover: (raw.discover ?? []).map((d) => ({ ...d, icon: (d.icon ? pic(d.icon) : iconArt('people', 'blue')) as unknown as number })),
    // Interface icons are vectors, the ones the design's table (mock/icon-art.ts) names for its crops.
    headerIcon: learnerAsset('sq-squads.png') as unknown as number,
    icons: {
      target: iconArt('target', 'blue') as unknown as number,
      flame: iconArt('bolt', 'amber') as unknown as number,
      trophy: iconArt('trophy', 'amber') as unknown as number,
      chat: iconArt('chat', 'blue') as unknown as number,
      medal: iconArt('award', 'amber') as unknown as number,
      crown: iconArt('crown', 'amber') as unknown as number,
      calendar: iconArt('calendar', 'blue') as unknown as number,
      resources: iconArt('folder', 'blue') as unknown as number,
      hero: learnerAsset('sq-hero.jpg') as unknown as number,
    },
    resourceIcons: {
      pdf: iconArt('doc', 'red') as unknown as number,
      video: iconArt('video', 'teal') as unknown as number,
      link: iconArt('link', 'blue') as unknown as number,
      sheet: iconArt('grid', 'green') as unknown as number,
    },
    activityIcons: {
      questions: iconArt('help', 'blue') as unknown as number,
      sessions: iconArt('video', 'teal') as unknown as number,
      resources: iconArt('folder', 'amber') as unknown as number,
      messages: iconArt('chat', 'green') as unknown as number,
    },
  };
  return { room, avatar: pic(raw.avatar) };
}

export function useLearnerSquads() {
  return useQuery<ApiLearnerSquadsResponse>({
    queryKey: ['learner', 'squads'],
    queryFn: () => apiJson<ApiLearnerSquadsResponse>('/api/v1/learner/squads/'),
  });
}

type ApiSquad = ApiLearnerSquadsResponse['squads'][number];
type ApiSquadMessage = ApiSquad['chat'][number];

/** What a report from the squad's menu says: the menu has no box to write in. */
const MENU_REPORT = "Reported from the squad's menu, with no message chosen.";

/** The files the squad takes: a photograph of working, or a PDF. */
const WORKING_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

/**
 * The squad page's calls to the API: messages and files, reactions, tasks, reports, a session's call, reminders and
 * notices. A sent message joins the squad's chat as the server stored it; a refusal rejects with the server's reason.
 */
export function useSquadLive(slug: string, tasks: readonly { id: string; db_id?: number }[]): SquadLive {
  const qc = useQueryClient();
  // The same words sent again after a lost answer carry the same name, so the squad reads them once.
  const [unanswered] = useState(() => new Map<string, string>());
  const leave = useLeaveSquad();
  const ask = useAskToJoin();
  return useMemo<SquadLive>(() => {
    const base = `/api/v1/learner/squads/${encodeURIComponent(slug)}`;
    const change = (to: (q: ApiSquad) => ApiSquad) =>
      qc.setQueryData<ApiLearnerSquadsResponse>(['learner', 'squads'], (old) => (old ? { ...old, squads: old.squads.map((q) => (q.id === slug ? to(q) : q)) } : old));
    const keyOf = (text: string) => {
      const key = unanswered.get(text) ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      unanswered.set(text, key);
      return key;
    };
    return {
      send: async (text, answers) => {
        const { held, ...stored } = await apiJson<Omit<ApiSquadMessage, 'reactions'> & { held?: boolean }>(`${base}/messages/`, { method: 'POST', body: JSON.stringify({ body: text, client_key: keyOf(text), reply_to: answers }) });
        unanswered.delete(text);
        if (held) return { held: true };
        change((q) => ({ ...q, chat: [...q.chat.filter((m) => m.id !== stored.id), { ...stored, reactions: {} }] }));
        return { held: false };
      },
      sendFile: async (text, answers) => {
        const [file] = await pickFiles(false, WORKING_TYPES);
        if (!file) return false;
        await postFile(`${base}/messages/`, { message: JSON.stringify({ body: text, client_key: keyOf(text), reply_to: answers }) }, file);
        unanswered.delete(text);
        return true;
      },
      react: async (message, emoji, on) => {
        const now = await apiJson<Pick<ApiSquadMessage, 'reactions' | 'reacted'>>(`${base}/messages/${message}/reactions/`, { method: 'PUT', body: JSON.stringify({ emoji, on }) });
        change((q) => ({ ...q, chat: q.chat.map((m) => (m.id === message ? { ...m, ...now } : m)) }));
      },
      setNotice: async (notice, on) => {
        const notices = await apiJson<Notices>(`${base}/notices/`, { method: 'PUT', body: JSON.stringify({ [notice]: on }) });
        change((q) => ({ ...q, notices }));
      },
      leave: () => leave(slug),
      ask,
      setTask: async (id, done) => {
        const record = tasks.find((t) => t.id === id)?.db_id;
        if (!record) throw new Error('This task cannot be ticked yet.');
        await apiJson<{ id: number; done: boolean }>(`${base}/tasks/${record}/`, { method: 'PATCH', body: JSON.stringify({ done }) });
      },
      report: async () => {
        const out = await apiJson<{ id: number; notified: boolean }>(`${base}/reports/`, { method: 'POST', body: JSON.stringify({ reason: MENU_REPORT }) });
        return { notified: out.notified };
      },
      join: async (session) => {
        const { link } = await apiJson<{ link: string }>(`${base}/sessions/${session}/join/`, { method: 'POST' });
        await Linking.openURL(link);
        await qc.invalidateQueries({ queryKey: ['learner', 'squads'] });
      },
      remind: async (item, on) => {
        await setReminder({ item, on });
        await Promise.all([['learner', 'squads'], ['reminders']].map((queryKey) => qc.invalidateQueries({ queryKey })));
      },
    };
  }, [qc, slug, tasks, unanswered, leave, ask]);
}
